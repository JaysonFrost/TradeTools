import { randomUUID } from 'node:crypto'
import { lookup } from 'node:dns/promises'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { isIP } from 'node:net'
import { join } from 'node:path'
import { spawn } from 'node:child_process'
import type { ProxyRecord } from '../settings/settings'
import { nonUplinkVirtualPatternSource, tunnelInterfacePatternSource } from './networkEnvironment'
import { parseSshEndpoint } from './sshConnectionCheck'
import {
  localXrayConfigPath,
  readXrayOutboundInterface,
  resolveXrayBypassTargets,
  type XrayBypassTarget
} from './xrayBypassTargets'

export type VpnBypassRoute = {
  host: string
  address: string
  ok: boolean
  added: boolean
  updated?: boolean
  message: string
}

export type ManagedVpnBypassRoute = {
  address: string
  gateway: string
  interfaceIndex: number
}

export type PhysicalUplink = {
  interfaceName: string
  interfaceIndex: number
  gateway: string
  hasDefaultRoute: boolean
  weakHostSend: boolean
}

type StoredPhysicalUplink = {
  interfaceName: string
  interfaceIndex: number
  gateway: string
}

type ManagedVpnBypassRouteFile = {
  version: 1
  routes: ManagedVpnBypassRoute[]
  lastUplink?: StoredPhysicalUplink
}

export type VpnBypassRouteResult = {
  ok: boolean
  platform: NodeJS.Platform
  supported: boolean
  gateway: string
  interfaceName: string
  interfaceIndex: number
  routes: VpnBypassRoute[]
  message: string
  checkedAtMs: number
}

export type VpnBypassStatus = {
  state: 'idle' | 'checking' | 'protected' | 'not-required' | 'needs-uac' | 'attention'
  message: string
  fingerprint: string
  targets: XrayBypassTarget[]
  gateway: string
  interfaceName: string
  checkedAtMs: number
  boundInterface?: string
  bypassMethod?: 'interface' | 'route' | 'both' | 'none'
  tunnelActive?: boolean
  hasPhysicalDefaultRoute?: boolean
  weakHostSend?: boolean
  routesComplete?: boolean
  activeConnectionViaTunnel?: boolean
}

type ResolvedBypassTarget = XrayBypassTarget

type CurrentVpnBypassRoute = {
  address: string
  nextHop: string
  interfaceIndex: number
}

export const normalizeVpnBypassRoutes = (value: unknown): CurrentVpnBypassRoute[] => {
  const values = Array.isArray(value) ? value : value ? [value] : []
  return values.flatMap((route) => {
    if (!route || typeof route !== 'object') return []
    const value = route as Partial<CurrentVpnBypassRoute>
    const interfaceIndex = Number(value.interfaceIndex)
    return typeof value.address === 'string' && typeof value.nextHop === 'string' && Number.isInteger(interfaceIndex)
      ? [{ address: value.address, nextHop: value.nextHop, interfaceIndex }]
      : []
  })
}

const tunnelPattern = new RegExp(`(${tunnelInterfacePatternSource})`, 'i')
const powershellLiteral = (value: string): string => `'${value.replace(/'/g, "''")}'`

export const createVpnBypassStatus = (input: {
  targets: XrayBypassTarget[]
  tunnelActive: boolean
  gateway: string
  interfaceName: string
  interfaceIndex: number
  routes: CurrentVpnBypassRoute[]
  managedRoutes: ManagedVpnBypassRoute[]
  boundInterface?: string
  hasPhysicalDefaultRoute?: boolean
  weakHostSend?: boolean
  activeConnectionViaTunnel?: boolean
  hostRoutesSupported?: boolean
}): VpnBypassStatus => {
  const boundInterface = input.boundInterface?.trim() ?? ''
  const hasPhysicalDefaultRoute = input.hasPhysicalDefaultRoute ?? Boolean(input.gateway && input.interfaceIndex > 0)
  const weakHostSend = input.weakHostSend === true
  const activeConnectionViaTunnel = input.activeConnectionViaTunnel === true
  const hostRoutesSupported = input.hostRoutesSupported !== false

  const incomplete = input.targets.filter((target) => {
    const matching = input.routes.filter((route) => route.address === target.address)
    const winner = matching[0]
    return !winner || winner.nextHop !== input.gateway || winner.interfaceIndex !== input.interfaceIndex
  })
  const routesComplete = hostRoutesSupported
    ? input.targets.length > 0 && Boolean(input.gateway && input.interfaceIndex > 0) && incomplete.length === 0
    : undefined

  const staleRouteOnPhysicalInterface = hostRoutesSupported && input.interfaceIndex > 0 && input.targets.some((target) => input.routes.some((route) => (
    route.address === target.address && route.interfaceIndex === input.interfaceIndex && route.nextHop !== input.gateway
  )))

  const interfaceBoundOk = Boolean(
    input.interfaceName
    && boundInterface
    && boundInterface === input.interfaceName
    && hasPhysicalDefaultRoute
    && !weakHostSend
    && !staleRouteOnPhysicalInterface
    && !activeConnectionViaTunnel
  )

  const fingerprint = JSON.stringify({
    targets: input.targets.map((target) => target.address),
    tunnelActive: input.tunnelActive,
    gateway: input.gateway,
    interfaceName: input.interfaceName,
    interfaceIndex: input.interfaceIndex,
    boundInterface,
    hasPhysicalDefaultRoute,
    weakHostSend,
    activeConnectionViaTunnel,
    routes: input.routes.map((route) => [route.address, route.nextHop, route.interfaceIndex])
  })
  const base = {
    fingerprint,
    targets: input.targets,
    gateway: input.gateway,
    interfaceName: input.interfaceName,
    boundInterface,
    tunnelActive: input.tunnelActive,
    hasPhysicalDefaultRoute,
    weakHostSend,
    ...(routesComplete !== undefined ? { routesComplete } : {}),
    activeConnectionViaTunnel,
    checkedAtMs: Date.now()
  }

  if (!input.tunnelActive) {
    return {
      ...base,
      state: 'not-required',
      bypassMethod: interfaceBoundOk && routesComplete ? 'both' : interfaceBoundOk ? 'interface' : routesComplete ? 'route' : 'none',
      message: interfaceBoundOk
        ? `VPN/TUN не обнаружен; локальный proxy закреплён за ${input.interfaceName}`
        : 'VPN/TUN не обнаружен: обход не требуется'
    }
  }
  if (!input.gateway || input.interfaceIndex <= 0) {
    return { ...base, state: 'attention', bypassMethod: 'none', message: 'Не найден обычный Wi-Fi/Ethernet gateway' }
  }
  if (routesComplete && interfaceBoundOk) {
    return {
      ...base,
      state: 'protected',
      bypassMethod: 'both',
      message: `VPS идёт напрямую через ${input.interfaceName} (интерфейс и /32 маршрут)`
    }
  }
  if (routesComplete) {
    return { ...base, state: 'protected', bypassMethod: 'route', message: 'VPS идёт напрямую через обычный gateway' }
  }
  if (interfaceBoundOk) {
    return {
      ...base,
      state: 'protected',
      bypassMethod: 'interface',
      message: `VPS идёт напрямую через интерфейс ${input.interfaceName} (мимо VPN)`
    }
  }
  if (!hostRoutesSupported) {
    return {
      ...base,
      state: 'attention',
      bypassMethod: 'none',
      message: `Перепривяжите локальный proxy к интерфейсу ${input.interfaceName}, чтобы обойти VPN`
    }
  }

  const foreignRoute = incomplete.map((target) => {
    const route = input.routes.find((candidate) => candidate.address === target.address && (
      candidate.nextHop !== input.gateway || candidate.interfaceIndex !== input.interfaceIndex
    ))
    if (!route) return undefined
    const managed = input.managedRoutes.some((candidate) => (
      candidate.address === route.address && candidate.gateway === route.nextHop
    ))
    return managed ? undefined : route
  }).find(Boolean)
  if (foreignRoute) {
    return {
      ...base,
      state: 'attention',
      bypassMethod: 'none',
      message: `Уже есть /32 маршрут через ${foreignRoute.nextHop}, IF ${foreignRoute.interfaceIndex}. Не перезаписываю чужой маршрут автоматически.`
    }
  }
  return {
    ...base,
    state: 'needs-uac',
    bypassMethod: 'none',
    message: activeConnectionViaTunnel
      ? 'Обнаружено соединение к VPS через VPN: требуется настройка прямого маршрута'
      : 'Для прямого маршрута к VPS требуется подтверждение Windows'
  }
}

const runProcess = async (command: string, args: string[], timeoutMs = 120_000): Promise<{ stdout: string, stderr: string }> => {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      windowsHide: true,
      stdio: 'pipe'
    })
    let stdout = ''
    let stderr = ''
    let settled = false
    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      child.kill()
      reject(new Error(`${command} timeout`))
    }, timeoutMs)

    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8')
    })
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8')
    })
    child.on('error', (error) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      reject(error)
    })
    child.on('close', (code) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      if (code === 0) {
        resolve({ stdout, stderr })
        return
      }

      reject(new Error(stderr.trim() || stdout.trim() || `${command} failed with code ${code ?? 'unknown'}`))
    })
  })
}

export const resolveVpnBypassTargets = async (chain: ProxyRecord[]): Promise<ResolvedBypassTarget[]> => {
  const targets = await Promise.all(chain.map(async (proxy) => {
    const endpoint = parseSshEndpoint(proxy.server)
    if (!endpoint.host) throw new Error(`У сервера "${proxy.name || proxy.server || 'сервер'}" не указан IP или домен`)

    if (isIP(endpoint.host) === 4) {
      return {
        host: endpoint.host,
        address: endpoint.host
      }
    }

    const resolved = await lookup(endpoint.host, { family: 4 })
    return {
      host: endpoint.host,
      address: resolved.address
    }
  }))

  const seen = new Set<string>()
  return targets.filter((target) => {
    if (seen.has(target.address)) return false
    seen.add(target.address)
    return true
  })
}

const createWindowsPhysicalUplinkSelectionLines = (fallbackUplink?: StoredPhysicalUplink): string[] => {
  const fallbackJson = fallbackUplink ? JSON.stringify(fallbackUplink).replace(/'/g, "''") : ''

  return [
    `$tunnelPattern = ${powershellLiteral(tunnelInterfacePatternSource)}`,
    `$nonUplinkPattern = ${powershellLiteral(nonUplinkVirtualPatternSource)}`,
    fallbackJson ? `$fallbackUplink = '${fallbackJson}' | ConvertFrom-Json` : '$fallbackUplink = $null',
    "$adapters = @(Get-NetAdapter -ErrorAction SilentlyContinue | Where-Object { $_.Status -eq 'Up' })",
    "$defaultRoutes = @(Get-NetRoute -DestinationPrefix '0.0.0.0/0' -AddressFamily IPv4 -PolicyStore ActiveStore -ErrorAction SilentlyContinue | Sort-Object { [int]$_.RouteMetric + [int]$_.InterfaceMetric })",
    '$selectCandidate = {',
    '  param($routeList, $requireHardware)',
    '  foreach ($route in $routeList) {',
    "    if (-not $route.NextHop -or $route.NextHop -eq '0.0.0.0') { continue }",
    '    $adapter = $adapters | Where-Object { [int]$_.InterfaceIndex -eq [int]$route.InterfaceIndex } | Select-Object -First 1',
    '    if (-not $adapter) { continue }',
    '    $label = "$($adapter.Name) $($adapter.InterfaceDescription)"',
    '    if ($label -match $tunnelPattern -or $label -match $nonUplinkPattern) { continue }',
    '    if ($requireHardware -and -not $adapter.HardwareInterface) { continue }',
    '    return [PSCustomObject]@{ NextHop = [string]$route.NextHop; InterfaceIndex = [int]$route.InterfaceIndex; InterfaceName = [string]$adapter.Name; InterfaceDescription = [string]$adapter.InterfaceDescription; HasDefaultRoute = $true; EffectiveMetric = [int]$route.RouteMetric + [int]$route.InterfaceMetric }',
    '  }',
    '  return $null',
    '}',
    '$candidate = & $selectCandidate $defaultRoutes $true',
    'if (-not $candidate) { $candidate = & $selectCandidate $defaultRoutes $false }',
    'if (-not $candidate) {',
    "  $persistentDefaults = @(Get-NetRoute -DestinationPrefix '0.0.0.0/0' -AddressFamily IPv4 -PolicyStore PersistentStore -ErrorAction SilentlyContinue | Sort-Object { [int]$_.RouteMetric + [int]$_.InterfaceMetric })",
    '  $candidate = & $selectCandidate $persistentDefaults $true',
    '  if (-not $candidate) { $candidate = & $selectCandidate $persistentDefaults $false }',
    '  if ($candidate) { $candidate.HasDefaultRoute = $false }',
    '}',
    'if (-not $candidate) {',
    "  $configs = @(Get-CimInstance Win32_NetworkAdapterConfiguration -Filter 'IPEnabled = TRUE' -ErrorAction SilentlyContinue | Where-Object { $_.DefaultIPGateway -and $_.DefaultIPGateway.Count -gt 0 })",
    '  foreach ($requireHardware in @($true, $false)) {',
    '    foreach ($cfg in $configs) {',
    "      $gw = @($cfg.DefaultIPGateway | Where-Object { $_ -match '^\\d+\\.\\d+\\.\\d+\\.\\d+$' -and $_ -ne '0.0.0.0' }) | Select-Object -First 1",
    '      if (-not $gw) { continue }',
    '      $adapter = $adapters | Where-Object { [int]$_.InterfaceIndex -eq [int]$cfg.InterfaceIndex } | Select-Object -First 1',
    '      if (-not $adapter) { continue }',
    '      $label = "$($adapter.Name) $($adapter.InterfaceDescription)"',
    '      if ($label -match $tunnelPattern -or $label -match $nonUplinkPattern) { continue }',
    '      if ($requireHardware -and -not $adapter.HardwareInterface) { continue }',
    '      $candidate = [PSCustomObject]@{ NextHop = [string]$gw; InterfaceIndex = [int]$adapter.InterfaceIndex; InterfaceName = [string]$adapter.Name; InterfaceDescription = [string]$adapter.InterfaceDescription; HasDefaultRoute = $false; EffectiveMetric = 9999 }',
    '      break',
    '    }',
    '    if ($candidate) { break }',
    '  }',
    '}',
    'if (-not $candidate -and $fallbackUplink -and $fallbackUplink.gateway) {',
    '  $adapter = $adapters | Where-Object { [int]$_.InterfaceIndex -eq [int]$fallbackUplink.interfaceIndex -or $_.Name -eq [string]$fallbackUplink.interfaceName } | Select-Object -First 1',
    '  if ($adapter) {',
    '    $label = "$($adapter.Name) $($adapter.InterfaceDescription)"',
    '    if (-not ($label -match $tunnelPattern -or $label -match $nonUplinkPattern)) {',
    '      $candidate = [PSCustomObject]@{ NextHop = [string]$fallbackUplink.gateway; InterfaceIndex = [int]$adapter.InterfaceIndex; InterfaceName = [string]$adapter.Name; InterfaceDescription = [string]$adapter.InterfaceDescription; HasDefaultRoute = $false; EffectiveMetric = 9999 }',
    '    }',
    '  }',
    '}'
  ]
}

export const createWindowsVpnBypassRouteScript = (input: {
  targets: ResolvedBypassTarget[]
  managedRoutes?: ManagedVpnBypassRoute[]
  fallbackUplink?: StoredPhysicalUplink
  forceOverwrite?: boolean
  outputPath: string
}): string => {
  const targetsJson = JSON.stringify(input.targets).replace(/'/g, "''")
  const managedRoutesJson = JSON.stringify(input.managedRoutes ?? []).replace(/'/g, "''")
  const forceOverwriteLiteral = input.forceOverwrite === true ? '$true' : '$false'

  return [
    '$ErrorActionPreference = "Stop"',
    '[Console]::OutputEncoding = [Text.Encoding]::UTF8',
    `$outputPath = ${powershellLiteral(input.outputPath)}`,
    `$targets = '${targetsJson}' | ConvertFrom-Json`,
    `$managedRoutes = '${managedRoutesJson}' | ConvertFrom-Json`,
    `$forceOverwrite = ${forceOverwriteLiteral}`,
    "$result = [ordered]@{ ok = $false; platform = 'win32'; supported = $true; gateway = ''; interfaceName = ''; interfaceIndex = 0; routes = @(); message = ''; checkedAtMs = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() }",
    'try {',
    ...createWindowsPhysicalUplinkSelectionLines(input.fallbackUplink).map((line) => `  ${line}`),
    '  if (-not $candidate) { throw "Не найден обычный Wi-Fi/Ethernet gateway. Отключите TUN/VPN на минуту или настройте split tunneling в VPN-клиенте." }',
    '  $result.gateway = $candidate.NextHop',
    '  $result.interfaceName = if ($candidate.InterfaceDescription) { "$($candidate.InterfaceName) ($($candidate.InterfaceDescription))" } else { $candidate.InterfaceName }',
    '  $result.interfaceIndex = [int]$candidate.InterfaceIndex',
    '  foreach ($target in $targets) {',
    '    $prefix = "$($target.address)/32"',
    '    $existing = @(Get-NetRoute -DestinationPrefix $prefix -AddressFamily IPv4 -PolicyStore ActiveStore -ErrorAction SilentlyContinue | Sort-Object { [int]$_.RouteMetric + [int]$_.InterfaceMetric })',
    '    $managedList = @($managedRoutes | Where-Object { $_.address -eq $target.address })',
    '    $same = $existing | Where-Object { $_.NextHop -eq $candidate.NextHop -and [int]$_.InterfaceIndex -eq $candidate.InterfaceIndex } | Select-Object -First 1',
    '    $conflicts = @($existing | Where-Object { $_.NextHop -ne $candidate.NextHop -or [int]$_.InterfaceIndex -ne $candidate.InterfaceIndex })',
    '    if ($same -and $conflicts.Count -eq 0) {',
    "      $result.routes += [ordered]@{ host = [string]$target.host; address = [string]$target.address; ok = $true; added = $false; updated = $false; message = 'Маршрут уже настроен через обычный gateway' }",
    '      continue',
    '    }',
    '    if ($conflicts.Count -gt 0) {',
    '      $allOwned = $true',
    '      foreach ($conflict in $conflicts) {',
    '        $matchedManaged = $managedList | Where-Object { $_.gateway -eq $conflict.NextHop } | Select-Object -First 1',
    '        if (-not $matchedManaged) { $allOwned = $false; break }',
    '      }',
    '      if ($forceOverwrite -or $allOwned) {',
    '        foreach ($conflict in $conflicts) {',
    '          $ErrorActionPreference = "Continue"',
    '          $deleteOutput = & route.exe DELETE $target.address MASK 255.255.255.255 $conflict.NextHop IF $conflict.InterfaceIndex 2>&1',
    '          $deleteExitCode = $LASTEXITCODE',
    '          $ErrorActionPreference = "Stop"',
    '          if ($deleteExitCode -ne 0) {',
    '            Remove-NetRoute -DestinationPrefix $prefix -AddressFamily IPv4 -NextHop $conflict.NextHop -InterfaceIndex $conflict.InterfaceIndex -Confirm:$false -ErrorAction SilentlyContinue',
    '            $ErrorActionPreference = "Continue"',
    '            $null = & route.exe DELETE $target.address MASK 255.255.255.255 $conflict.NextHop 2>&1',
    '            $ErrorActionPreference = "Stop"',
    '          }',
    '        }',
    '        if (-not $same) {',
    '          $ErrorActionPreference = "Continue"',
    '          $routeOutput = & route.exe -p ADD $target.address MASK 255.255.255.255 $candidate.NextHop METRIC 1 IF $candidate.InterfaceIndex 2>&1',
    '          $addExitCode = $LASTEXITCODE',
    '          $ErrorActionPreference = "Stop"',
    '          if ($addExitCode -ne 0) {',
    '            Remove-NetRoute -DestinationPrefix $prefix -AddressFamily IPv4 -PolicyStore PersistentStore -Confirm:$false -ErrorAction SilentlyContinue',
    '            $ErrorActionPreference = "Continue"',
    '            $routeOutput = & route.exe -p ADD $target.address MASK 255.255.255.255 $candidate.NextHop METRIC 1 IF $candidate.InterfaceIndex 2>&1',
    '            $addExitCode = $LASTEXITCODE',
    '            $ErrorActionPreference = "Stop"',
    '          }',
    '          if ($addExitCode -ne 0) { throw (($routeOutput | Out-String).Trim()) }',
    '        }',
    "        $result.routes += [ordered]@{ host = [string]$target.host; address = [string]$target.address; ok = $true; added = $false; updated = $true; message = 'Persistent route обновлён мимо VPN' }",
    '      } else {',
    '        $current = $conflicts | Select-Object -First 1',
    '        $result.routes += [ordered]@{ host = [string]$target.host; address = [string]$target.address; ok = $false; added = $false; updated = $false; message = "Уже есть /32 маршрут через $($current.NextHop), IF $($current.InterfaceIndex). Не перезаписываю чужой маршрут автоматически." }',
    '      }',
    '      continue',
    '    }',
    '    $ErrorActionPreference = "Continue"',
    '    $routeOutput = & route.exe -p ADD $target.address MASK 255.255.255.255 $candidate.NextHop METRIC 1 IF $candidate.InterfaceIndex 2>&1',
    '    $addExitCode = $LASTEXITCODE',
    '    $ErrorActionPreference = "Stop"',
    '    if ($addExitCode -ne 0) {',
    '      if ($forceOverwrite -or $managedList.Count -gt 0) {',
    '        Remove-NetRoute -DestinationPrefix $prefix -AddressFamily IPv4 -PolicyStore PersistentStore -Confirm:$false -ErrorAction SilentlyContinue',
    '        $ErrorActionPreference = "Continue"',
    '        $routeOutput = & route.exe -p ADD $target.address MASK 255.255.255.255 $candidate.NextHop METRIC 1 IF $candidate.InterfaceIndex 2>&1',
    '        $addExitCode = $LASTEXITCODE',
    '        $ErrorActionPreference = "Stop"',
    '      }',
    '      if ($addExitCode -ne 0) { throw (($routeOutput | Out-String).Trim()) }',
    '    }',
    "    $result.routes += [ordered]@{ host = [string]$target.host; address = [string]$target.address; ok = $true; added = $true; updated = $false; message = 'Persistent route добавлен мимо VPN' }",
    '  }',
    '  $failed = @($result.routes | Where-Object { -not $_.ok })',
    '  $result.ok = $failed.Count -eq 0',
    "  $result.message = if ($result.ok) { 'Обход VPN для VPS настроен. Локальный proxy перезапущен через обычный gateway.' } else { 'Часть маршрутов не была изменена. Проверьте строки с ошибками.' }",
    '} catch {',
    '  $result.ok = $false',
    '  $result.message = $_.Exception.Message',
    '} finally {',
    '  $result | ConvertTo-Json -Depth 8 | Set-Content -Encoding UTF8 -LiteralPath $outputPath',
    '}'
  ].join('\n')
}

const managedRoutesPath = (appDataDir: string): string => join(appDataDir, 'vpn-bypass', 'routes.json')

const loadManagedRouteFile = async (appDataDir: string): Promise<ManagedVpnBypassRouteFile> => {
  try {
    const parsed = JSON.parse(await readFile(managedRoutesPath(appDataDir), 'utf8')) as Partial<ManagedVpnBypassRouteFile>
    if (parsed.version !== 1 || !Array.isArray(parsed.routes)) return { version: 1, routes: [] }
    const routes = parsed.routes.filter((route): route is ManagedVpnBypassRoute => (
      typeof route?.address === 'string' && typeof route.gateway === 'string' && Number.isInteger(route.interfaceIndex)
    ))
    const rawUplink = parsed.lastUplink
    const lastUplink = rawUplink
      && typeof rawUplink.interfaceName === 'string'
      && rawUplink.interfaceName.trim()
      && typeof rawUplink.gateway === 'string'
      && rawUplink.gateway.trim()
      && Number.isInteger(rawUplink.interfaceIndex)
      && rawUplink.interfaceIndex > 0
      ? {
          interfaceName: rawUplink.interfaceName.trim(),
          interfaceIndex: rawUplink.interfaceIndex,
          gateway: rawUplink.gateway.trim()
        }
      : undefined
    return { version: 1, routes, lastUplink }
  } catch {
    return { version: 1, routes: [] }
  }
}

const saveManagedRouteFile = async (appDataDir: string, data: ManagedVpnBypassRouteFile): Promise<void> => {
  const path = managedRoutesPath(appDataDir)
  await mkdir(join(appDataDir, 'vpn-bypass'), { recursive: true })
  const temporaryPath = `${path}.${randomUUID()}.tmp`
  await writeFile(temporaryPath, `${JSON.stringify(data, null, 2)}\n`, 'utf8')
  await rename(temporaryPath, path)
}

const parseJsonObject = <T>(text: string): T => JSON.parse(text.trim().replace(/^\uFEFF/, '')) as T

export const parseMacOsNetstatPhysicalUplink = (stdout: string): {
  uplink?: PhysicalUplink
  tunnelActive: boolean
} => {
  let uplink: PhysicalUplink | undefined
  let tunnelActive = false

  for (const rawLine of stdout.split('\n')) {
    const parts = rawLine.trim().split(/\s+/)
    if (parts.length < 4) continue
    const destination = parts[0] ?? ''
    const gateway = parts[1] ?? ''
    const iface = parts[3] ?? ''
    if (!iface) continue

    if (destination === '0/1' || destination === '128.0/1' || destination === '0.0.0.0/1' || destination === '128.0.0.0/1') {
      tunnelActive = true
      continue
    }
    if (destination !== 'default') continue
    if (tunnelPattern.test(iface)) {
      tunnelActive = true
      continue
    }
    if (!uplink && iface !== 'lo0' && isIP(gateway) === 4) {
      uplink = {
        interfaceName: iface,
        interfaceIndex: 1,
        gateway,
        hasDefaultRoute: true,
        weakHostSend: false
      }
    }
  }

  return { uplink, tunnelActive }
}

export const detectPhysicalUplink = async (appDataDir?: string): Promise<PhysicalUplink | undefined> => {
  if (process.platform === 'win32') {
    const stored = appDataDir ? await loadManagedRouteFile(appDataDir) : undefined
    const script = [
      '[Console]::OutputEncoding = [Text.Encoding]::UTF8',
      ...createWindowsPhysicalUplinkSelectionLines(stored?.lastUplink),
      '$weakHostSend = $false',
      'if ($candidate) {',
      '  $ipIf = Get-NetIPInterface -InterfaceIndex $candidate.InterfaceIndex -AddressFamily IPv4 -ErrorAction SilentlyContinue | Select-Object -First 1',
      "  if ($ipIf -and [string]$ipIf.WeakHostSend -eq 'Enabled') { $weakHostSend = $true }",
      '}',
      '[PSCustomObject]@{ gateway = if ($candidate) { [string]$candidate.NextHop } else { "" }; interfaceName = if ($candidate) { [string]$candidate.InterfaceName } else { "" }; interfaceIndex = if ($candidate) { [int]$candidate.InterfaceIndex } else { 0 }; hasDefaultRoute = if ($candidate) { [bool]$candidate.HasDefaultRoute } else { $false }; weakHostSend = $weakHostSend } | ConvertTo-Json -Compress'
    ].join('\n')
    const result = await runProcess('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], 12_000)
    const snapshot = parseJsonObject<{
      gateway?: unknown
      interfaceName?: unknown
      interfaceIndex?: unknown
      hasDefaultRoute?: unknown
      weakHostSend?: unknown
    }>(result.stdout)
    const interfaceName = typeof snapshot.interfaceName === 'string' ? snapshot.interfaceName.trim() : ''
    const gateway = typeof snapshot.gateway === 'string' ? snapshot.gateway.trim() : ''
    const interfaceIndex = Number(snapshot.interfaceIndex) || 0
    if (!interfaceName || !gateway || interfaceIndex <= 0) return undefined
    const uplink: PhysicalUplink = {
      interfaceName,
      interfaceIndex,
      gateway,
      hasDefaultRoute: snapshot.hasDefaultRoute === true,
      weakHostSend: snapshot.weakHostSend === true
    }
    if (appDataDir && uplink.hasDefaultRoute) {
      const current = stored ?? { version: 1 as const, routes: [] }
      if (
        current.lastUplink?.interfaceName !== uplink.interfaceName
        || current.lastUplink?.interfaceIndex !== uplink.interfaceIndex
        || current.lastUplink?.gateway !== uplink.gateway
      ) {
        await saveManagedRouteFile(appDataDir, {
          ...current,
          lastUplink: {
            interfaceName: uplink.interfaceName,
            interfaceIndex: uplink.interfaceIndex,
            gateway: uplink.gateway
          }
        }).catch(() => undefined)
      }
    }
    return uplink
  }

  if (process.platform === 'darwin') {
    const result = await runProcess('netstat', ['-rn', '-f', 'inet'], 6_000)
    return parseMacOsNetstatPhysicalUplink(result.stdout).uplink
  }

  return undefined
}

export const inspectVpnBypassState = async (input: {
  appDataDir: string
  configPath?: string
}): Promise<VpnBypassStatus> => {
  const configPath = input.configPath ?? localXrayConfigPath(input.appDataDir)
  const [targets, boundInterface] = await Promise.all([
    resolveXrayBypassTargets(configPath),
    readXrayOutboundInterface(configPath)
  ])

  if (process.platform === 'darwin') {
    const [netstatResult, ifconfigResult] = await Promise.all([
      runProcess('netstat', ['-rn', '-f', 'inet'], 6_000),
      runProcess('ifconfig', [], 6_000).catch(() => ({ stdout: '', stderr: '' }))
    ])
    const parsed = parseMacOsNetstatPhysicalUplink(netstatResult.stdout)
    const upInterfaces = [...ifconfigResult.stdout.matchAll(/^([a-z0-9_.-]+):\s+flags=.*\bUP\b.*$/gim)].map((match) => match[1] ?? '')
    const tunnelActive = parsed.tunnelActive || upInterfaces.some((name) => tunnelPattern.test(name))
    return createVpnBypassStatus({
      targets,
      tunnelActive,
      gateway: parsed.uplink?.gateway ?? '',
      interfaceName: parsed.uplink?.interfaceName ?? '',
      interfaceIndex: parsed.uplink?.interfaceIndex ?? 0,
      routes: [],
      managedRoutes: [],
      boundInterface,
      hasPhysicalDefaultRoute: parsed.uplink?.hasDefaultRoute ?? false,
      weakHostSend: false,
      activeConnectionViaTunnel: false,
      hostRoutesSupported: false
    })
  }

  if (process.platform !== 'win32') {
    return {
      state: 'attention',
      message: 'Автоматический обход VPN сейчас реализован только для Windows и macOS',
      fingerprint: JSON.stringify({ platform: process.platform, targets: targets.map((target) => target.address) }),
      targets,
      gateway: '',
      interfaceName: '',
      boundInterface,
      bypassMethod: 'none',
      checkedAtMs: Date.now()
    }
  }

  const stored = await loadManagedRouteFile(input.appDataDir)
  const targetsJson = JSON.stringify(targets).replace(/'/g, "''")
  const script = [
    '[Console]::OutputEncoding = [Text.Encoding]::UTF8',
    `$targets = '${targetsJson}' | ConvertFrom-Json`,
    ...createWindowsPhysicalUplinkSelectionLines(stored.lastUplink),
    '$tunnelAdapters = @($adapters | Where-Object { "$($_.Name) $($_.InterfaceDescription)" -match $tunnelPattern })',
    "$splitDefaultRoutes = @(Get-NetRoute -AddressFamily IPv4 -PolicyStore ActiveStore -ErrorAction SilentlyContinue | Where-Object { $_.DestinationPrefix -eq '0.0.0.0/1' -or $_.DestinationPrefix -eq '128.0.0.0/1' })",
    '$foreignDefaultRoute = $false',
    'foreach ($route in $defaultRoutes) {',
    '  if ($candidate -and [int]$route.InterfaceIndex -eq $candidate.InterfaceIndex) { continue }',
    '  $routeMetric = [int]$route.RouteMetric + [int]$route.InterfaceMetric',
    "  if (-not $route.NextHop -or $route.NextHop -eq '0.0.0.0') { $foreignDefaultRoute = $true; break }",
    '  $routeAdapter = $adapters | Where-Object { [int]$_.InterfaceIndex -eq [int]$route.InterfaceIndex } | Select-Object -First 1',
    '  if (-not $routeAdapter) { if (-not $candidate -or $routeMetric -le $candidate.EffectiveMetric) { $foreignDefaultRoute = $true; break }; continue }',
    '  $routeLabel = "$($routeAdapter.Name) $($routeAdapter.InterfaceDescription)"',
    '  if ($routeLabel -match $tunnelPattern) { $foreignDefaultRoute = $true; break }',
    '  if ($candidate -and $routeMetric -lt $candidate.EffectiveMetric -and -not $routeAdapter.HardwareInterface) { $foreignDefaultRoute = $true; break }',
    '}',
    '$targetRoutedAway = $false',
    '$targetRoutes = @()',
    'foreach ($target in $targets) {',
    '  $hostRoutes = @(Get-NetRoute -DestinationPrefix "$($target.address)/32" -AddressFamily IPv4 -PolicyStore ActiveStore -ErrorAction SilentlyContinue | Sort-Object { [int]$_.RouteMetric + [int]$_.InterfaceMetric })',
    '  foreach ($hr in $hostRoutes) {',
    '    $targetRoutes += [PSCustomObject]@{ address = [string]$target.address; nextHop = [string]$hr.NextHop; interfaceIndex = [int]$hr.InterfaceIndex }',
    '  }',
    '  if ($candidate) {',
    '    $best = Find-NetRoute -RemoteIPAddress $target.address -ErrorAction SilentlyContinue | Where-Object { $_.DestinationPrefix } | Sort-Object { [int]$_.RouteMetric + [int]$_.InterfaceMetric } | Select-Object -First 1',
    '    if ($best -and [int]$best.InterfaceIndex -ne $candidate.InterfaceIndex) { $targetRoutedAway = $true }',
    '  }',
    '}',
    '$tunnelActive = ($tunnelAdapters.Count -gt 0) -or ($splitDefaultRoutes.Count -gt 0) -or $foreignDefaultRoute -or $targetRoutedAway',
    '$weakHostSend = $false',
    '$physicalLocalIps = @()',
    'if ($candidate) {',
    '  $ipIf = Get-NetIPInterface -InterfaceIndex $candidate.InterfaceIndex -AddressFamily IPv4 -ErrorAction SilentlyContinue | Select-Object -First 1',
    "  if ($ipIf -and [string]$ipIf.WeakHostSend -eq 'Enabled') { $weakHostSend = $true }",
    '  $physicalLocalIps = @(Get-NetIPAddress -InterfaceIndex $candidate.InterfaceIndex -AddressFamily IPv4 -ErrorAction SilentlyContinue | ForEach-Object { [string]$_.IPAddress })',
    '}',
    '$activeConnectionViaTunnel = $false',
    'if ($candidate -and $physicalLocalIps.Count -gt 0 -and $targets.Count -gt 0) {',
    '  $targetIpSet = @($targets | ForEach-Object { [string]$_.address })',
    "  $xrayPids = @(Get-Process -Name 'xray' -ErrorAction SilentlyContinue | ForEach-Object { [int]$_.Id })",
    '  if ($xrayPids.Count -gt 0) {',
    '    $conns = @(Get-NetTCPConnection -State Established -ErrorAction SilentlyContinue | Where-Object { ($xrayPids -contains [int]$_.OwningProcess) -and ($targetIpSet -contains [string]$_.RemoteAddress) })',
    '    foreach ($conn in $conns) {',
    '      $localIp = [string]$conn.LocalAddress',
    "      if ($localIp -and $localIp -ne '0.0.0.0' -and $localIp -ne '127.0.0.1' -and ($physicalLocalIps -notcontains $localIp)) { $activeConnectionViaTunnel = $true; break }",
    '    }',
    '  }',
    '}',
    '[PSCustomObject]@{ tunnelActive = $tunnelActive; gateway = if ($candidate) { [string]$candidate.NextHop } else { "" }; interfaceName = if ($candidate) { [string]$candidate.InterfaceName } else { "" }; interfaceIndex = if ($candidate) { [int]$candidate.InterfaceIndex } else { 0 }; hasDefaultRoute = if ($candidate) { [bool]$candidate.HasDefaultRoute } else { $false }; weakHostSend = $weakHostSend; activeConnectionViaTunnel = $activeConnectionViaTunnel; routes = @($targetRoutes) } | ConvertTo-Json -Compress'
  ].join('\n')
  const result = await runProcess('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], 15_000)
  const snapshot = parseJsonObject<{
    tunnelActive?: unknown
    gateway?: unknown
    interfaceName?: unknown
    interfaceIndex?: unknown
    hasDefaultRoute?: unknown
    weakHostSend?: unknown
    activeConnectionViaTunnel?: unknown
    routes?: CurrentVpnBypassRoute[]
  }>(result.stdout)

  const gateway = typeof snapshot.gateway === 'string' ? snapshot.gateway : ''
  const interfaceName = typeof snapshot.interfaceName === 'string' ? snapshot.interfaceName : ''
  const interfaceIndex = Number(snapshot.interfaceIndex) || 0
  const hasPhysicalDefaultRoute = snapshot.hasDefaultRoute === true

  if (hasPhysicalDefaultRoute && gateway && interfaceName && interfaceIndex > 0) {
    if (
      stored.lastUplink?.interfaceName !== interfaceName
      || stored.lastUplink?.interfaceIndex !== interfaceIndex
      || stored.lastUplink?.gateway !== gateway
    ) {
      await saveManagedRouteFile(input.appDataDir, {
        ...stored,
        lastUplink: { interfaceName, interfaceIndex, gateway }
      }).catch(() => undefined)
    }
  }

  return createVpnBypassStatus({
    targets,
    tunnelActive: snapshot.tunnelActive === true,
    gateway,
    interfaceName,
    interfaceIndex,
    routes: normalizeVpnBypassRoutes(snapshot.routes),
    managedRoutes: stored.routes,
    boundInterface,
    hasPhysicalDefaultRoute,
    weakHostSend: snapshot.weakHostSend === true,
    activeConnectionViaTunnel: snapshot.activeConnectionViaTunnel === true
  })
}

export const createElevatedWindowsScriptCommand = (scriptPath: string): string => {
  const escapedScriptPath = scriptPath.replace(/'/g, "''")
  return [
    'Start-Process',
    '-FilePath powershell.exe',
    `-ArgumentList '-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File "${escapedScriptPath}"'`,
    '-WindowStyle Hidden',
    '-Verb RunAs',
    '-Wait'
  ].join(' ')
}

const runElevatedWindowsScript = async (scriptPath: string): Promise<void> => {
  await runProcess('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', createElevatedWindowsScriptCommand(scriptPath)], 180_000)
}

export const configureVpnBypassRoutes = async (input: {
  appDataDir: string
  configPath?: string
  chain?: ProxyRecord[]
  forceOverwrite?: boolean
}): Promise<VpnBypassRouteResult> => {
  if (process.platform !== 'win32') {
    return {
      ok: false,
      platform: process.platform,
      supported: false,
      gateway: '',
      interfaceName: '',
      interfaceIndex: 0,
      routes: [],
      message: 'Автоматическое добавление /32 маршрутов реализовано для Windows. На macOS используется привязка локального Xray к физическому интерфейсу.',
      checkedAtMs: Date.now()
    }
  }

  const targets = await resolveXrayBypassTargets(input.configPath ?? localXrayConfigPath(input.appDataDir))
  if (targets.length === 0) throw new Error('Нет VPS-адресов для настройки обхода VPN')

  const workDir = join(input.appDataDir, 'vpn-bypass')
  await mkdir(workDir, { recursive: true })
  const stored = await loadManagedRouteFile(input.appDataDir)
  const id = randomUUID()
  const scriptPath = join(workDir, `configure-${id}.ps1`)
  const outputPath = join(workDir, `result-${id}.json`)
  await writeFile(
    scriptPath,
    `\uFEFF${createWindowsVpnBypassRouteScript({
      targets,
      managedRoutes: stored.routes,
      fallbackUplink: stored.lastUplink,
      forceOverwrite: input.forceOverwrite === true,
      outputPath
    })}`,
    'utf8'
  )

  try {
    await runElevatedWindowsScript(scriptPath)
    const raw = await readFile(outputPath, 'utf8').catch(() => '')
    const json = raw.trim().replace(/^\uFEFF/, '')
    if (!json) throw new Error('Маршруты не были применены: UAC мог быть отменён пользователем.')
    const result = JSON.parse(json) as VpnBypassRouteResult
    const normalized = {
      ...result,
      checkedAtMs: Number(result.checkedAtMs) || Date.now()
    }
    if (normalized.gateway && normalized.interfaceIndex > 0) {
      const updatedByAddress = new Map(stored.routes.map((route) => [route.address, route]))
      for (const route of normalized.routes) {
        if (route.ok && (route.added || route.updated || input.forceOverwrite)) {
          updatedByAddress.set(route.address, {
            address: route.address,
            gateway: normalized.gateway,
            interfaceIndex: normalized.interfaceIndex
          })
        }
      }
      await saveManagedRouteFile(input.appDataDir, {
        ...stored,
        routes: [...updatedByAddress.values()]
      })
    }
    return normalized
  } finally {
    await rm(scriptPath, { force: true }).catch(() => undefined)
    await rm(outputPath, { force: true }).catch(() => undefined)
  }
}
