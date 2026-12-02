import { configureVpnBypassRoutes, inspectVpnBypassState, type VpnBypassStatus } from './vpnBypassRoutes'

export type VpnBypassMonitorDependencies = {
  inspect: typeof inspectVpnBypassState
  configure: typeof configureVpnBypassRoutes
  rebindLocalProxy?: (input: { interfaceName: string, forceRestart?: boolean }) => Promise<void>
}

export type VpnBypassMonitor = {
  start: (options?: { force?: boolean }) => Promise<void>
  stop: () => void
  refresh: (options?: { force?: boolean }) => Promise<VpnBypassStatus>
  getStatus: () => VpnBypassStatus
}

type CreateVpnBypassMonitorInput = {
  appDataDir: string
  configPath: string
  intervalMs?: number
  onStatus: (status: VpnBypassStatus) => void
  rebindLocalProxy?: (input: { interfaceName: string, forceRestart?: boolean }) => Promise<void>
  dependencies?: VpnBypassMonitorDependencies
}

const idleStatus = (): VpnBypassStatus => ({
  state: 'idle',
  message: 'Проверка VPN bypass ещё не запускалась',
  fingerprint: '',
  targets: [],
  gateway: '',
  interfaceName: '',
  checkedAtMs: Date.now()
})

const cancelledUacStatus = (status: VpnBypassStatus, error: unknown): VpnBypassStatus => ({
  ...status,
  state: 'attention',
  message: error instanceof Error && error.message.includes('UAC')
    ? 'Подтверждение Windows отменено; повторите проверку после смены сети или вручную'
    : error instanceof Error ? error.message : 'Не удалось обновить маршрут VPS'
})

const errorAttentionStatus = (current: VpnBypassStatus, error: unknown, fallback: string): VpnBypassStatus => ({
  ...current,
  state: 'attention',
  message: error instanceof Error && error.message.trim() ? error.message.trim() : fallback,
  checkedAtMs: Date.now()
})

export const createVpnBypassMonitor = (input: CreateVpnBypassMonitorInput): VpnBypassMonitor => {
  const dependencies: VpnBypassMonitorDependencies = input.dependencies ?? {
    inspect: inspectVpnBypassState,
    configure: configureVpnBypassRoutes,
    rebindLocalProxy: input.rebindLocalProxy
  }
  const rebindLocalProxy = dependencies.rebindLocalProxy ?? input.rebindLocalProxy
  let timer: NodeJS.Timeout | undefined
  let running = false
  let inFlight: Promise<VpnBypassStatus> | undefined
  let dismissedFingerprint = ''
  let reboundFingerprint = ''
  let status = idleStatus()

  const publish = (next: VpnBypassStatus): VpnBypassStatus => {
    status = next
    if (running) input.onStatus(next)
    return next
  }

  const runInspect = async (): Promise<VpnBypassStatus | undefined> => {
    try {
      return await dependencies.inspect({ appDataDir: input.appDataDir, configPath: input.configPath })
    } catch (error) {
      publish(errorAttentionStatus(status, error, 'Не удалось проверить маршрут к VPS'))
      return undefined
    }
  }

  const refresh = async (options: { force?: boolean } = {}): Promise<VpnBypassStatus> => {
    while (inFlight) {
      if (!options.force) return inFlight
      await inFlight.catch(() => undefined)
      if (!running) return status
    }
    if (options.force) {
      dismissedFingerprint = ''
      reboundFingerprint = ''
    }

    const currentRun = (async (): Promise<VpnBypassStatus> => {
      if (options.force || status.state === 'idle') {
        publish({ ...status, state: 'checking', message: 'Проверяем VPN и маршрут к VPS', checkedAtMs: Date.now() })
      }

      let inspected = await runInspect()
      if (!inspected) return status
      if (!running) return inspected

      let rebindError: unknown
      const canRebind = Boolean(
        rebindLocalProxy
        && inspected.interfaceName
        && inspected.hasPhysicalDefaultRoute !== false
      )
      const needsAutoRebind = canRebind && (
        (inspected.boundInterface !== undefined && inspected.boundInterface !== inspected.interfaceName)
        || (inspected.activeConnectionViaTunnel === true && reboundFingerprint !== inspected.fingerprint)
      )
      const shouldRebind = canRebind && (options.force === true || needsAutoRebind)

      if (shouldRebind && rebindLocalProxy) {
        reboundFingerprint = inspected.fingerprint
        publish({
          ...inspected,
          state: 'checking',
          message: `Перенастраиваем прокси через ${inspected.interfaceName} мимо VPN`,
          checkedAtMs: Date.now()
        })
        try {
          await rebindLocalProxy({ interfaceName: inspected.interfaceName, forceRestart: true })
        } catch (error) {
          rebindError = error
        }
        if (!running) return inspected
        const reinspected = await runInspect()
        if (!reinspected) return status
        inspected = reinspected
        if (!running) return inspected
      }

      const shouldConfigureAutomatically = inspected.state === 'needs-uac'
      const shouldConfigureForced = options.force === true && (
        inspected.state === 'needs-uac'
        || (Boolean(inspected.gateway) && inspected.routesComplete === false)
      )

      if (!shouldConfigureAutomatically && !shouldConfigureForced) {
        if (rebindError && inspected.state !== 'protected') {
          return publish(errorAttentionStatus(inspected, rebindError, 'Не удалось перенастроить локальный proxy мимо VPN'))
        }
        return publish(inspected)
      }

      if (!options.force && dismissedFingerprint === inspected.fingerprint) {
        return publish(cancelledUacStatus(inspected, new Error('UAC мог быть отменён пользователем')))
      }

      try {
        await dependencies.configure({
          appDataDir: input.appDataDir,
          configPath: input.configPath,
          ...(options.force ? { forceOverwrite: true } : {})
        })
      } catch (error) {
        dismissedFingerprint = inspected.fingerprint
        if (inspected.state === 'protected' && inspected.interfaceName) {
          return publish({
            ...inspected,
            message: `VPS идёт напрямую через интерфейс ${inspected.interfaceName} (подтверждение /32 маршрута отменено)`,
            checkedAtMs: Date.now()
          })
        }
        return publish(cancelledUacStatus(inspected, error))
      }

      if (!running) return inspected

      if (rebindLocalProxy && inspected.interfaceName) {
        try {
          await rebindLocalProxy({ interfaceName: inspected.interfaceName, forceRestart: true })
        } catch {
          // Route was already updated; keep inspecting the resulting state.
        }
      }

      const verified = await runInspect()
      if (!verified) return status
      return running ? publish(verified) : verified
    })().finally(() => {
      if (inFlight === currentRun) inFlight = undefined
    })

    inFlight = currentRun
    return currentRun
  }

  return {
    async start(options) {
      if (running) {
        if (options?.force) await refresh({ force: true })
        return
      }
      running = true
      await refresh(options)
      if (running) timer = setInterval(() => void refresh(), input.intervalMs ?? 10_000)
    },
    stop() {
      running = false
      if (timer) clearInterval(timer)
      timer = undefined
    },
    refresh,
    getStatus: () => status
  }
}
