import { afterEach, describe, expect, it, vi } from 'vitest'
import { createVpnBypassMonitor, type VpnBypassMonitorDependencies } from '../../src/main/services/proxies/vpnBypassMonitor'
import type { VpnBypassStatus } from '../../src/main/services/proxies/vpnBypassRoutes'

const needsUac = (fingerprint: string): VpnBypassStatus => ({
  state: 'needs-uac',
  message: 'Для прямого маршрута к VPS требуется подтверждение Windows',
  fingerprint,
  targets: [{ host: 'entry.example', address: '198.51.100.10' }],
  gateway: '192.168.1.1',
  interfaceName: 'Ethernet',
  checkedAtMs: 1
})

afterEach(() => vi.useRealTimers())

describe('vpnBypassMonitor', () => {
  it('suppresses cancelled UAC until the network fingerprint changes', async () => {
    vi.useFakeTimers()
    const inspect = vi.fn()
      .mockResolvedValueOnce(needsUac('wifi-1'))
      .mockResolvedValueOnce(needsUac('wifi-1'))
      .mockResolvedValueOnce(needsUac('wifi-2'))
    const configure = vi.fn().mockRejectedValue(new Error('UAC мог быть отменён пользователем'))
    const dependencies: VpnBypassMonitorDependencies = { inspect, configure }
    const monitor = createVpnBypassMonitor({
      appDataDir: 'C:\\TradeTools',
      configPath: 'C:\\TradeTools\\xray-runtime\\trade-chain.json',
      intervalMs: 15_000,
      onStatus: () => undefined,
      dependencies
    })

    await monitor.start()
    await vi.advanceTimersByTimeAsync(30_000)

    expect(configure).toHaveBeenCalledTimes(2)
    monitor.stop()
  })

  it('does not schedule a new check after stop', async () => {
    vi.useFakeTimers()
    const inspect = vi.fn().mockResolvedValue(needsUac('wifi-1'))
    const configure = vi.fn().mockRejectedValue(new Error('UAC мог быть отменён пользователем'))
    const monitor = createVpnBypassMonitor({
      appDataDir: 'C:\\TradeTools',
      configPath: 'C:\\TradeTools\\xray-runtime\\trade-chain.json',
      intervalMs: 15_000,
      onStatus: () => undefined,
      dependencies: { inspect, configure }
    })

    await monitor.start()
    monitor.stop()
    await vi.advanceTimersByTimeAsync(30_000)

    expect(inspect).toHaveBeenCalledTimes(1)
  })

  it('automatically rebinds local Xray to the active physical interface without UAC when VPN is active or switches network', async () => {
    vi.useFakeTimers()
    const statuses: VpnBypassStatus[] = []
    const inspect = vi.fn()
      .mockResolvedValueOnce({
        ...needsUac('vpn-unbound'),
        interfaceName: 'Ethernet',
        boundInterface: '',
        tunnelActive: true,
        hasPhysicalDefaultRoute: true,
        routesComplete: false
      })
      .mockResolvedValueOnce({
        ...needsUac('vpn-bound-ethernet'),
        state: 'protected',
        message: 'VPS идёт напрямую через интерфейс Ethernet (мимо VPN)',
        interfaceName: 'Ethernet',
        boundInterface: 'Ethernet',
        bypassMethod: 'interface',
        tunnelActive: true,
        hasPhysicalDefaultRoute: true,
        routesComplete: false
      })
      .mockResolvedValueOnce({
        ...needsUac('vpn-switched-wifi'),
        interfaceName: 'Wi-Fi',
        boundInterface: 'Ethernet',
        tunnelActive: true,
        hasPhysicalDefaultRoute: true,
        routesComplete: false
      })
      .mockResolvedValueOnce({
        ...needsUac('vpn-bound-wifi'),
        state: 'protected',
        message: 'VPS идёт напрямую через интерфейс Wi-Fi (мимо VPN)',
        interfaceName: 'Wi-Fi',
        boundInterface: 'Wi-Fi',
        bypassMethod: 'interface',
        tunnelActive: true,
        hasPhysicalDefaultRoute: true,
        routesComplete: false
      })
    const configure = vi.fn()
    const rebindLocalProxy = vi.fn().mockResolvedValue(undefined)
    const monitor = createVpnBypassMonitor({
      appDataDir: 'C:\\TradeTools',
      configPath: 'C:\\TradeTools\\xray-runtime\\trade-chain.json',
      intervalMs: 10_000,
      onStatus: (status) => statuses.push(status),
      dependencies: { inspect, configure, rebindLocalProxy }
    })

    await monitor.start()
    expect(rebindLocalProxy).toHaveBeenCalledWith({ interfaceName: 'Ethernet', forceRestart: true })
    expect(configure).not.toHaveBeenCalled()
    expect(monitor.getStatus().state).toBe('protected')

    await vi.advanceTimersByTimeAsync(10_000)
    expect(rebindLocalProxy).toHaveBeenCalledWith({ interfaceName: 'Wi-Fi', forceRestart: true })
    expect(configure).not.toHaveBeenCalled()
    expect(monitor.getStatus()).toMatchObject({ state: 'protected', interfaceName: 'Wi-Fi', boundInterface: 'Wi-Fi' })
    expect(statuses.at(-1)?.state).toBe('protected')
    monitor.stop()
  })

  it('keeps the periodic timer running when the initial boot inspection throws', async () => {
    vi.useFakeTimers()
    const inspect = vi.fn()
      .mockRejectedValueOnce(new Error('powershell.exe timeout'))
      .mockResolvedValueOnce({
        ...needsUac('boot-ok'),
        state: 'not-required',
        message: 'VPN/TUN не обнаружен; локальный proxy закреплён за Ethernet',
        interfaceName: 'Ethernet',
        boundInterface: 'Ethernet',
        tunnelActive: false,
        hasPhysicalDefaultRoute: true
      })
    const configure = vi.fn()
    const monitor = createVpnBypassMonitor({
      appDataDir: 'C:\\TradeTools',
      configPath: 'C:\\TradeTools\\xray-runtime\\trade-chain.json',
      intervalMs: 10_000,
      onStatus: () => undefined,
      dependencies: { inspect, configure }
    })

    await monitor.start()
    expect(monitor.getStatus()).toMatchObject({ state: 'attention', message: 'powershell.exe timeout' })

    await vi.advanceTimersByTimeAsync(10_000)
    expect(inspect).toHaveBeenCalledTimes(2)
    expect(monitor.getStatus().state).toBe('not-required')
    monitor.stop()
  })

  it('rebinds and force-overwrites conflicting routes when manual refresh is triggered from attention state', async () => {
    const attentionForeign: VpnBypassStatus = {
      ...needsUac('foreign-route'),
      state: 'attention',
      message: 'Уже есть /32 маршрут через 10.0.0.1, IF 42. Не перезаписываю чужой маршрут автоматически.',
      interfaceName: 'Ethernet',
      boundInterface: 'Ethernet',
      tunnelActive: true,
      hasPhysicalDefaultRoute: true,
      routesComplete: false
    }
    const protectedBoth: VpnBypassStatus = {
      ...needsUac('protected-both'),
      state: 'protected',
      message: 'VPS идёт напрямую через Ethernet (интерфейс и /32 маршрут)',
      interfaceName: 'Ethernet',
      boundInterface: 'Ethernet',
      bypassMethod: 'both',
      tunnelActive: true,
      hasPhysicalDefaultRoute: true,
      routesComplete: true
    }
    const inspect = vi.fn()
      .mockResolvedValueOnce(attentionForeign)
      .mockResolvedValueOnce(attentionForeign)
      .mockResolvedValueOnce(attentionForeign)
      .mockResolvedValueOnce(protectedBoth)
    const configure = vi.fn().mockResolvedValue({
      ok: true,
      platform: 'win32',
      supported: true,
      gateway: '192.168.1.1',
      interfaceName: 'Ethernet',
      interfaceIndex: 5,
      routes: [],
      message: 'ok',
      checkedAtMs: 2
    })
    const rebindLocalProxy = vi.fn().mockResolvedValue(undefined)
    const monitor = createVpnBypassMonitor({
      appDataDir: 'C:\\TradeTools',
      configPath: 'C:\\TradeTools\\xray-runtime\\trade-chain.json',
      intervalMs: 10_000,
      onStatus: () => undefined,
      dependencies: { inspect, configure, rebindLocalProxy }
    })

    await monitor.start()
    expect(configure).not.toHaveBeenCalled()

    const updated = await monitor.refresh({ force: true })
    expect(rebindLocalProxy).toHaveBeenCalledTimes(2)
    expect(configure).toHaveBeenCalledWith({
      appDataDir: 'C:\\TradeTools',
      configPath: 'C:\\TradeTools\\xray-runtime\\trade-chain.json',
      forceOverwrite: true
    })
    expect(updated.state).toBe('protected')
    monitor.stop()
  })

  it('runs a forced manual refresh even when a periodic check is already in flight and keeps interface protection if UAC is cancelled', async () => {
    let releasePeriodicInspect!: (status: VpnBypassStatus) => void
    const protectedInterface: VpnBypassStatus = {
      ...needsUac('iface-ok'),
      state: 'protected',
      message: 'VPS идёт напрямую через интерфейс Ethernet (мимо VPN)',
      interfaceName: 'Ethernet',
      boundInterface: 'Ethernet',
      bypassMethod: 'interface',
      tunnelActive: true,
      hasPhysicalDefaultRoute: true,
      routesComplete: false
    }
    const inspect = vi.fn()
      .mockImplementationOnce(() => new Promise<VpnBypassStatus>((resolve) => {
        releasePeriodicInspect = resolve
      }))
      .mockResolvedValue(protectedInterface)
    const configure = vi.fn().mockRejectedValue(new Error('UAC мог быть отменён пользователем'))
    const rebindLocalProxy = vi.fn().mockResolvedValue(undefined)
    const monitor = createVpnBypassMonitor({
      appDataDir: 'C:\\TradeTools',
      configPath: 'C:\\TradeTools\\xray-runtime\\trade-chain.json',
      intervalMs: 60_000,
      onStatus: () => undefined,
      dependencies: { inspect, configure, rebindLocalProxy }
    })

    const startPromise = monitor.start()
    const forcedPromise = monitor.refresh({ force: true })
    releasePeriodicInspect(protectedInterface)
    await startPromise
    const forcedStatus = await forcedPromise

    expect(rebindLocalProxy).toHaveBeenCalledWith({ interfaceName: 'Ethernet', forceRestart: true })
    expect(configure).toHaveBeenCalledTimes(1)
    expect(forcedStatus.state).toBe('protected')
    expect(forcedStatus.message).toContain('Ethernet')
    monitor.stop()
  })
})
