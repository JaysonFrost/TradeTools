import { ArrowDown, ArrowUp, CalendarClock, Copy, ExternalLink, GripVertical, KeyRound, Pencil, Plus, Power, Route, Save, Server, ShieldAlert, Trash2, UserRound, Wrench } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import type { AppSettings, ProxyRecord } from '../../../main/services/settings/settings'
import type { ProxyChainConnectionResult, ProxyChainInstructionResult, ProxyChainSetupProgress, ProxyChainSetupResult, VpnBypassRouteResult, VpnBypassStatus } from '../../../preload'
import { defaultLocalProxyPort } from '../../../shared/defaults'
import { getTradeToolsApi } from '../../lib/tradeToolsApi'
import { Badge } from '../ui/Badge'
import { Button } from '../ui/Button'
import { Card } from '../ui/Card'
import { createProxyConnectionSummary } from './proxyConnectionState'

export type ProxyVaultPanelProps = {
  settings?: AppSettings
  onSaved: (settings: AppSettings) => void
  runtimeState: ProxyVaultRuntimeState
  onRuntimeStateChange: Dispatch<SetStateAction<ProxyVaultRuntimeState>>
  settingsPanel?: React.ReactNode
}

export type ProxyVaultRuntimeState = {
  chainResult?: ProxyChainInstructionResult
  chainCheckProgress: ProxyChainSetupProgress[]
  chainSetupResult?: ProxyChainSetupResult
  chainSetupProgress: ProxyChainSetupProgress[]
  vpnBypassResult?: VpnBypassRouteResult
  connectionResult?: ProxyChainConnectionResult
  vpnBypassStatus?: VpnBypassStatus
  activeOperation?: 'check' | 'connect' | 'disconnect' | 'vpn-bypass'
}

type ProxyFormState = {
  id: string
  name: string
  server: string
  login: string
  password: string
  localProxyPort: string
  paymentDueDay: string
  dashboardUrl: string
  notes: string
}

const proxyPresetNames = ['Edgecenter', 'Vultr']

const currentPaymentDueDay = (): string => String(new Date().getDate())
const defaultProxyName = (settings?: AppSettings): string => proxyPresetNames[settings?.proxies.length ?? 0] ?? ''

const createEmptyForm = (settings?: AppSettings): ProxyFormState => ({
  id: '',
  name: defaultProxyName(settings),
  server: '',
  login: 'root',
  password: '',
  localProxyPort: String(defaultLocalProxyPort),
  paymentDueDay: currentPaymentDueDay(),
  dashboardUrl: '',
  notes: ''
})

const inputClass = 'mt-1.5 min-h-9 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)] outline-none transition-colors duration-150 focus:border-[var(--action)]'
const monoInputClass = `${inputClass} mono`
const fieldLabelClass = 'block text-xs font-medium text-[var(--text-secondary)]'

const dayMs = 24 * 60 * 60 * 1000

const startOfTodayMs = (): number => {
  const now = new Date()
  return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
}

const daysInMonth = (year: number, monthIndex: number): number => new Date(year, monthIndex + 1, 0).getDate()

const monthlyDueAtMs = (year: number, monthIndex: number, paymentDueDay: number): number => {
  return new Date(year, monthIndex, Math.min(paymentDueDay, daysInMonth(year, monthIndex))).getTime()
}

const nextMonthlyDueAtMs = (paymentDueDay: number): number | undefined => {
  if (!paymentDueDay) return undefined
  const now = new Date()
  const todayMs = startOfTodayMs()
  const thisMonthDueMs = monthlyDueAtMs(now.getFullYear(), now.getMonth(), paymentDueDay)
  if (thisMonthDueMs >= todayMs) return thisMonthDueMs

  const nextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1)
  return monthlyDueAtMs(nextMonth.getFullYear(), nextMonth.getMonth(), paymentDueDay)
}

const daysUntilPayment = (proxy: ProxyRecord): number | undefined => {
  const dueAtMs = nextMonthlyDueAtMs(proxy.paymentDueDay)
  if (!dueAtMs) return undefined
  return Math.ceil((dueAtMs - startOfTodayMs()) / dayMs)
}

const paymentBadge = (proxy: ProxyRecord) => {
  const daysUntil = daysUntilPayment(proxy)
  if (daysUntil === undefined) return { label: 'День оплаты не задан', tone: 'neutral' as const }
  if (daysUntil === 0) return { label: 'Оплата сегодня', tone: 'warning' as const }
  if (daysUntil <= 5) return { label: `Оплата через ${daysUntil} дн.`, tone: 'warning' as const }
  return { label: `Оплата ${proxy.paymentDueDay} числа`, tone: 'success' as const }
}

const proxyName = (proxy: ProxyRecord): string => proxy.name || proxy.server || 'Сервер'

const sortProxies = (proxies: ProxyRecord[]): ProxyRecord[] => [...proxies].sort((a, b) => {
  const aDue = nextMonthlyDueAtMs(a.paymentDueDay) ?? Number.MAX_SAFE_INTEGER
  const bDue = nextMonthlyDueAtMs(b.paymentDueDay) ?? Number.MAX_SAFE_INTEGER
  return aDue - bDue || proxyName(a).localeCompare(proxyName(b))
})

const routeText = (proxy: ProxyRecord, byId: Map<string, ProxyRecord>): string => {
  const parts = [`${proxyName(proxy)} (${proxy.server || 'IP не задан'})`]
  const visited = new Set([proxy.id])
  let current = proxy

  while (current.nextProxyId) {
    const next = byId.get(current.nextProxyId)
    if (!next || visited.has(next.id)) break
    visited.add(next.id)
    parts.push(`${proxyName(next)} (${next.server || 'IP не задан'})`)
    current = next
  }

  return parts.join(' -> ')
}

const buildChainOrderIds = (proxies: ProxyRecord[]): string[] => {
  const byId = new Map(proxies.map((proxy) => [proxy.id, proxy]))
  const targetedIds = new Set(proxies.map((proxy) => proxy.nextProxyId).filter((id) => byId.has(id)))
  const heads = proxies.filter((proxy) => !targetedIds.has(proxy.id))
  const startPoints = heads.length > 0 ? heads : proxies.slice(0, 1)
  const visited = new Set<string>()
  const orderedIds: string[] = []

  for (const start of startPoints) {
    let current: ProxyRecord | undefined = start
    while (current && !visited.has(current.id)) {
      visited.add(current.id)
      orderedIds.push(current.id)
      current = current.nextProxyId ? byId.get(current.nextProxyId) : undefined
    }
  }

  for (const proxy of proxies) {
    if (!visited.has(proxy.id)) orderedIds.push(proxy.id)
  }

  return orderedIds
}

const reorderIds = (ids: string[], sourceId: string, targetId: string): string[] => {
  if (sourceId === targetId) return ids
  const sourceIndex = ids.indexOf(sourceId)
  const targetIndex = ids.indexOf(targetId)
  if (sourceIndex < 0 || targetIndex < 0) return ids

  const nextIds = [...ids]
  const [source] = nextIds.splice(sourceIndex, 1)
  nextIds.splice(targetIndex, 0, source)
  return nextIds
}

const moveIdByOffset = (ids: string[], id: string, offset: number): string[] => {
  const index = ids.indexOf(id)
  const nextIndex = index + offset
  if (index < 0 || nextIndex < 0 || nextIndex >= ids.length) return ids

  const nextIds = [...ids]
  const [source] = nextIds.splice(index, 1)
  nextIds.splice(nextIndex, 0, source)
  return nextIds
}

const progressStatusLabel = (status: ProxyChainSetupProgress['status']): string => {
  if (status === 'success') return 'OK'
  if (status === 'error') return 'ERR'
  if (status === 'info') return 'INFO'
  return '...'
}

const progressStatusClass = (status: ProxyChainSetupProgress['status']): string => {
  if (status === 'success') return 'text-[var(--success-text)]'
  if (status === 'error') return 'text-[var(--danger-text)]'
  if (status === 'info') return 'text-[var(--warning-text)]'
  return 'text-[var(--info-text)]'
}

type NetworkDiagnosticsSnapshot = ProxyChainSetupResult['network']

const networkStatusClass = (status: NetworkDiagnosticsSnapshot['diagnostics'][number]['status']): string => {
  if (status === 'ok') return 'text-[var(--success-text)]'
  if (status === 'warning') return 'text-[var(--warning-text)]'
  return 'text-[var(--info-text)]'
}

const networkStatusBorderClass = (status: NetworkDiagnosticsSnapshot['diagnostics'][number]['status']): string => {
  if (status === 'ok') return 'border-[var(--success-border)] bg-[var(--success-surface)]'
  if (status === 'warning') return 'border-[var(--warning-border)] bg-[var(--warning-surface)]'
  return 'border-[var(--info-border)] bg-[var(--info-surface)]'
}

const networkStatusLabel = (status: NetworkDiagnosticsSnapshot['diagnostics'][number]['status']): string => {
  if (status === 'ok') return 'OK'
  if (status === 'warning') return 'Внимание'
  return 'Info'
}

const NetworkDiagnosticsBlock = ({ network }: { network?: NetworkDiagnosticsSnapshot }) => {
  if (!network) return null

  const hasWarning = network.likelyVpnActive || network.systemProxyEnabled || network.diagnostics.some((diagnostic) => diagnostic.status === 'warning')

  return (
    <div className={`mt-3 rounded-[var(--radius-control)] border p-3.5 ${hasWarning ? 'border-[var(--warning-border)] bg-[var(--warning-surface)]' : 'border-[var(--border)] bg-[var(--surface)]'}`}>
      <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text)]">
        <ShieldAlert size={15} className={hasWarning ? 'text-[var(--warning)]' : 'text-[var(--success)]'} />
        <span>VPN и маршрут</span>
      </div>
      <div className="mt-3 grid gap-2 md:grid-cols-3">
        {network.diagnostics.map((diagnostic) => (
          <div key={`${diagnostic.name}-${diagnostic.message}`} className={`rounded-[var(--radius-control)] border px-3 py-2 ${networkStatusBorderClass(diagnostic.status)}`}>
            <div className={`text-[11px] font-semibold ${networkStatusClass(diagnostic.status)}`}>{networkStatusLabel(diagnostic.status)}</div>
            <div className="mt-1 text-xs font-semibold text-[var(--text)]">{diagnostic.name}</div>
            <div className="mt-1 break-words text-xs leading-5 text-[var(--text-secondary)]">{diagnostic.message}</div>
          </div>
        ))}
      </div>
      {network.advice.length > 0 && (
        <ol className="mt-3 list-decimal space-y-1 pl-4 text-xs leading-5 text-[var(--text-secondary)]">
          {network.advice.map((item) => <li key={item}>{item}</li>)}
        </ol>
      )}
    </div>
  )
}

const VpnBypassResultBlock = ({ result }: { result?: VpnBypassRouteResult }) => {
  if (!result) return null

  return (
    <div className={`mt-3 rounded-[var(--radius-control)] border p-3.5 text-xs leading-5 ${result.ok ? 'border-[var(--success-border)] bg-[var(--success-surface)]' : 'border-[var(--warning-border)] bg-[var(--warning-surface)]'}`}>
      <div className={`text-sm font-semibold ${result.ok ? 'text-[var(--success-text)]' : 'text-[var(--warning-text)]'}`}>Обход VPN для VPS</div>
      <div className="mt-1.5 break-words text-[var(--text)]">{result.message}</div>
      {result.gateway && (
        <div className="mono mt-1.5 text-[var(--text-secondary)]">
          Gateway: {result.gateway}{result.interfaceName ? `, интерфейс: ${result.interfaceName}` : ''}
        </div>
      )}
      {result.routes.length > 0 && (
        <div className="mt-3 grid gap-2 md:grid-cols-2">
          {result.routes.map((route) => (
            <div key={`${route.address}-${route.host}`} className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-3 py-2">
              <div className={`mono text-xs font-semibold ${route.ok ? 'text-[var(--success-text)]' : 'text-[var(--warning-text)]'}`}>{route.address}</div>
              <div className="mt-1 break-words text-[var(--text-secondary)]">{route.host}: {route.message}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

const userFacingErrorMessage = (error: unknown, fallback: string): string => {
  if (!(error instanceof Error)) return fallback

  return error.message
    .replace(/^Error invoking remote method '[^']+':\s*/i, '')
    .replace(/^Error:\s*/i, '')
}

export const ProxyVaultPanel = ({ settings, onSaved, runtimeState, onRuntimeStateChange, settingsPanel }: ProxyVaultPanelProps) => {
  const [proxyTab, setProxyTab] = useState<'servers' | 'settings'>('servers')
  const [form, setForm] = useState<ProxyFormState>(() => createEmptyForm(settings))
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [localProxyRunning, setLocalProxyRunning] = useState(false)
  const [localProxyType, setLocalProxyType] = useState<AppSettings['proxyRuntime']['localProxyType']>(settings?.proxyRuntime.localProxyType ?? 'SOCKS5')
  const localProxyStatusRefresh = useRef<Promise<void>>(Promise.resolve())
  const localProxyStatusMounted = useRef(true)
  const [chainOrderIds, setChainOrderIds] = useState<string[]>(() => buildChainOrderIds(settings?.proxies ?? []))
  const [draggedProxyId, setDraggedProxyId] = useState('')
  const proxies = useMemo(() => sortProxies(settings?.proxies ?? []), [settings?.proxies])
  const proxyById = useMemo(() => new Map((settings?.proxies ?? []).map((proxy) => [proxy.id, proxy])), [settings?.proxies])
  const editedProxy = settings?.proxies.find((proxy) => proxy.id === form.id)
  const orderedChainProxies = useMemo(
    () => chainOrderIds.map((id) => proxyById.get(id)).filter((proxy): proxy is ProxyRecord => proxy !== undefined),
    [chainOrderIds, proxyById]
  )
  const chainOrderDirty = useMemo(() => {
    const currentProxies = settings?.proxies ?? []
    if (currentProxies.length !== chainOrderIds.length) return currentProxies.length > 0

    return currentProxies.some((proxy) => {
      const index = chainOrderIds.indexOf(proxy.id)
      const expectedNextProxyId = index >= 0 ? chainOrderIds[index + 1] ?? '' : ''
      return proxy.nextProxyId !== expectedNextProxyId
    })
  }, [chainOrderIds, settings?.proxies])
  const busy = saving || runtimeState.activeOperation !== undefined
  const { chainResult, chainCheckProgress, chainSetupResult, chainSetupProgress, vpnBypassResult, connectionResult, vpnBypassStatus } = runtimeState

  const updateRuntimeState = (patch: Partial<ProxyVaultRuntimeState>) => {
    onRuntimeStateChange((current) => ({ ...current, ...patch }))
  }

  const clearCheckState = () => updateRuntimeState({ chainResult: undefined, chainCheckProgress: [] })
  const clearSetupState = () => updateRuntimeState({ chainSetupResult: undefined, chainSetupProgress: [] })
  const refreshLocalProxyRuntimeStatus = (): Promise<void> => {
    const refresh = localProxyStatusRefresh.current
      .then(() => getTradeToolsApi().proxies.getLocalRuntimeStatus())
      .then((running) => {
        if (localProxyStatusMounted.current) setLocalProxyRunning(running)
      })
      .catch(() => undefined)
    localProxyStatusRefresh.current = refresh
    return refresh
  }

  const connectionSummary = createProxyConnectionSummary({
    connected: localProxyRunning,
    connecting: runtimeState.activeOperation === 'connect',
    bypassState: vpnBypassStatus?.state
  })

  useEffect(() => {
    setChainOrderIds(buildChainOrderIds(settings?.proxies ?? []))
  }, [settings?.proxies])

  useEffect(() => {
    if (settings?.proxyRuntime.localProxyType) setLocalProxyType(settings.proxyRuntime.localProxyType)
  }, [settings?.proxyRuntime.localProxyType])

  useEffect(() => {
    const api = getTradeToolsApi()
    let active = true
    void api.proxies.getVpnBypassStatus().then((status) => {
      if (active) updateRuntimeState({ vpnBypassStatus: status })
    }).catch(() => undefined)
    const unsubscribe = api.proxies.onVpnBypassStatus((status) => {
      if (active) updateRuntimeState({ vpnBypassStatus: status })
    })
    return () => {
      active = false
      unsubscribe()
    }
  }, [])

  useEffect(() => {
    localProxyStatusMounted.current = true
    const refresh = () => void refreshLocalProxyRuntimeStatus()
    refresh()
    const refreshInterval = setInterval(refresh, 5_000)
    return () => {
      localProxyStatusMounted.current = false
      clearInterval(refreshInterval)
    }
  }, [])

  useEffect(() => {
    if (!settings || !form.id) return
    if (!settings.proxies.some((proxy) => proxy.id === form.id)) setForm(createEmptyForm(settings))
  }, [form.id, settings])

  useEffect(() => {
    if (!settings || form.id) return
    const canRefreshDefaultName = !form.server && !form.login && !form.password && !form.dashboardUrl && !form.notes && (!form.name || proxyPresetNames.includes(form.name))
    if (canRefreshDefaultName && (form.name !== defaultProxyName(settings) || !form.paymentDueDay)) {
      setForm((current) => ({ ...createEmptyForm(settings), paymentDueDay: current.paymentDueDay || currentPaymentDueDay() }))
    }
  }, [form, settings])

  const updateForm = (patch: Partial<ProxyFormState>) => setForm((current) => ({ ...current, ...patch }))

  const editProxy = (proxy: ProxyRecord) => {
    setForm({
      id: proxy.id,
      name: proxy.name,
      server: proxy.server,
      login: proxy.login,
      password: '',
      localProxyPort: proxy.localProxyPort ? String(proxy.localProxyPort) : String(defaultLocalProxyPort),
      paymentDueDay: proxy.paymentDueDay ? String(proxy.paymentDueDay) : currentPaymentDueDay(),
      dashboardUrl: proxy.dashboardUrl,
      notes: proxy.notes
    })
    setMessage('')
  }

  const resetForm = () => {
    setForm(createEmptyForm(settings))
    setMessage('')
  }

  const save = async (event: React.FormEvent) => {
    event.preventDefault()
    setSaving(true)
    setMessage('')
    try {
      const updated = await getTradeToolsApi().proxies.save({
        id: form.id || undefined,
        name: form.name,
        server: form.server,
        login: form.login,
        password: form.password || undefined,
        nextProxyId: editedProxy?.nextProxyId ?? '',
        localProxyPort: Number(form.localProxyPort) || defaultLocalProxyPort,
        paymentDueDay: Number(form.paymentDueDay) || undefined,
        dashboardUrl: form.dashboardUrl,
        notes: form.notes
      })
      onSaved(updated)
      setForm(createEmptyForm(updated))
      setMessage('Сервер сохранён')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Не удалось сохранить сервер')
    } finally {
      setSaving(false)
    }
  }

  const copyText = async (text: string, successMessage: string) => {
    if (!text) return
    try {
      await getTradeToolsApi().clipboard.writeText(text)
      setMessage(successMessage)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Не удалось скопировать')
    }
  }

  const copyPassword = async (proxy: ProxyRecord) => {
    try {
      await getTradeToolsApi().proxies.copyPassword(proxy.id)
      setMessage(`Пароль скопирован: ${proxyName(proxy)}`)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Не удалось скопировать пароль')
    }
  }

  const openDashboard = async (proxy: ProxyRecord) => {
    try {
      await getTradeToolsApi().proxies.openDashboard(proxy.id)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Не удалось открыть кабинет')
    }
  }

  const configureChain = async (proxy: ProxyRecord) => {
    setSaving(true)
    setMessage('')
    updateRuntimeState({
      activeOperation: 'check',
      chainResult: undefined,
      chainCheckProgress: []
    })
    try {
      const result = await getTradeToolsApi().proxies.configureChain(proxy.id)
      updateRuntimeState({ chainResult: result })
      setMessage('SSH-подключение проверено, инструкция готова')
    } catch (error) {
      setMessage(userFacingErrorMessage(error, 'Не удалось подготовить связку'))
    } finally {
      setSaving(false)
      onRuntimeStateChange((current) => ({
        ...current,
        activeOperation: current.activeOperation === 'check' ? undefined : current.activeOperation
      }))
    }
  }

  const saveChainOrder = async (successMessage = 'Порядок связки сохранён'): Promise<AppSettings | undefined> => {
    if (!settings) return undefined

    setSaving(true)
    setMessage('')
    try {
      const nextById = new Map(chainOrderIds.map((id, index) => [id, chainOrderIds[index + 1] ?? '']))
      const updated = await getTradeToolsApi().settings.update({
        proxies: settings.proxies.map((proxy) => ({
          ...proxy,
          nextProxyId: nextById.get(proxy.id) ?? ''
        }))
      })
      onSaved(updated)
      clearCheckState()
      setMessage(successMessage)
      return updated
    } catch (error) {
      setMessage(userFacingErrorMessage(error, 'Не удалось сохранить порядок связки'))
      return undefined
    } finally {
      setSaving(false)
    }
  }

  const configureOrderedChain = async () => {
    const firstProxyId = chainOrderIds[0]
    const firstProxy = firstProxyId ? proxyById.get(firstProxyId) : undefined
    if (!firstProxy) {
      setMessage('Добавьте серверы, затем соберите связку')
      return
    }

    let settingsForCheck = settings
    if (chainOrderDirty) {
      settingsForCheck = await saveChainOrder('Порядок связки сохранён, запускаем SSH-проверку...')
      if (!settingsForCheck) return
      setSaving(true)
    }

    const latestFirstProxy = settingsForCheck?.proxies.find((proxy) => proxy.id === firstProxy.id) ?? firstProxy
    await configureChain(latestFirstProxy)
  }

  const configureProxyFromCard = async (proxy: ProxyRecord) => {
    let proxyForCheck = proxy
    if (chainOrderDirty) {
      const updated = await saveChainOrder('Порядок связки сохранён, запускаем SSH-проверку...')
      const latestProxy = updated?.proxies.find((candidate) => candidate.id === proxy.id)
      if (!latestProxy) return
      proxyForCheck = latestProxy
    }

    await configureChain(proxyForCheck)
  }

  const connectProxy = async () => {
    const firstProxyId = chainOrderIds[0]
    const firstProxy = firstProxyId ? proxyById.get(firstProxyId) : undefined
    if (!firstProxy) {
      setMessage('Добавьте серверы, затем соберите связку')
      return
    }

    setSaving(true)
    setMessage('')
    updateRuntimeState({
      activeOperation: 'connect',
      chainResult: undefined,
      chainSetupResult: undefined,
      chainSetupProgress: [],
      connectionResult: undefined
    })
    try {
      let settingsForSetup = settings
      if (chainOrderDirty) {
        settingsForSetup = await saveChainOrder('Порядок связки сохранён, подключаем proxy...')
        if (!settingsForSetup) return
        setSaving(true)
      }

      const latestFirstProxy = settingsForSetup?.proxies.find((proxy) => proxy.id === firstProxy.id) ?? firstProxy
      const result = await getTradeToolsApi().proxies.connectChain({
        proxyId: latestFirstProxy.id,
        localProxyType
      })
      await refreshLocalProxyRuntimeStatus()
      updateRuntimeState({ chainSetupResult: result, connectionResult: result })
      setMessage(result.reusedRuntime ? 'Локальный proxy подключён' : 'Связка настроена, локальный proxy запущен')
    } catch (error) {
      setMessage(userFacingErrorMessage(error, 'Не удалось настроить связку на серверах'))
    } finally {
      setSaving(false)
      onRuntimeStateChange((current) => ({
        ...current,
        activeOperation: current.activeOperation === 'connect' ? undefined : current.activeOperation
      }))
    }
  }

  const refreshVpnBypass = async () => {
    setSaving(true)
    setMessage('')
    updateRuntimeState({
      activeOperation: 'vpn-bypass',
      vpnBypassResult: undefined
    })
    try {
      const status = await getTradeToolsApi().proxies.refreshVpnBypass()
      await refreshLocalProxyRuntimeStatus()
      updateRuntimeState({ vpnBypassStatus: status })
      setMessage(status.message)
    } catch (error) {
      setMessage(userFacingErrorMessage(error, 'Не удалось настроить обход VPN'))
    } finally {
      setSaving(false)
      onRuntimeStateChange((current) => ({
        ...current,
        activeOperation: current.activeOperation === 'vpn-bypass' ? undefined : current.activeOperation
      }))
    }
  }

  const disconnectProxy = async () => {
    setSaving(true)
    setMessage('')
    updateRuntimeState({ activeOperation: 'disconnect' })
    try {
      const updated = await getTradeToolsApi().proxies.disconnect()
      onSaved(updated)
      await refreshLocalProxyRuntimeStatus()
      updateRuntimeState({ connectionResult: undefined, vpnBypassStatus: undefined })
      setMessage('Локальный proxy остановлен, фоновый запуск выключен')
    } catch (error) {
      setMessage(userFacingErrorMessage(error, 'Не удалось отключить proxy'))
    } finally {
      setSaving(false)
      onRuntimeStateChange((current) => ({
        ...current,
        activeOperation: current.activeOperation === 'disconnect' ? undefined : current.activeOperation
      }))
    }
  }

  const deleteProxy = async (proxy: ProxyRecord) => {
    try {
      const updated = await getTradeToolsApi().proxies.delete(proxy.id)
      onSaved(updated)
      if (form.id === proxy.id) setForm(createEmptyForm(updated))
      clearCheckState()
      clearSetupState()
      setMessage('Сервер удалён')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Не удалось удалить сервер')
    }
  }

  const endpointText = `${connectionResult?.entryProxy.type ?? localProxyType} 127.0.0.1:${connectionResult?.entryProxy.port || orderedChainProxies[0]?.localProxyPort || defaultLocalProxyPort}`
  const endpointHostPort = `127.0.0.1:${connectionResult?.entryProxy.port || orderedChainProxies[0]?.localProxyPort || defaultLocalProxyPort}`

  return (
    <div id="proxy-section" className="scroll-mt-4 space-y-5">
      <section className="rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <span
                aria-hidden="true"
                className={`h-2 w-2 shrink-0 rounded-full ${connectionSummary.tone === 'success' ? 'bg-[var(--success)]' : 'bg-[var(--text-muted)]'}`}
              />
              <h2 className="m-0 whitespace-nowrap text-lg font-semibold tracking-[-0.015em] text-[var(--text)]">{connectionSummary.title}</h2>
              <Badge tone="neutral" className="mono">Серверов: {proxies.length}</Badge>
            </div>
            <div className="mt-1.5 text-xs text-[var(--text-secondary)]">
              {connectionSummary.bypassLabel}
              {vpnBypassStatus?.interfaceName ? ` (${vpnBypassStatus.interfaceName})` : ''}
            </div>
            {vpnBypassStatus?.message && vpnBypassStatus.state !== 'protected' && (
              <div className="mt-1 text-xs text-[var(--text-muted)]">{vpnBypassStatus.message}</div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 rounded-[var(--radius-control)] bg-[var(--surface-recessed)] px-3.5 py-2 text-xs text-[var(--text-muted)]">
            <span>Маршрут: <span className="mono text-[var(--text)]">{connectionResult?.route || orderedChainProxies.map(proxyName).join(' -> ') || 'добавьте серверы'}</span></span>
            <span className="inline-flex items-center gap-1.5">
              <span>Терминал: <span className="mono text-[var(--text)]">{endpointText}</span></span>
              <button
                type="button"
                onClick={() => void copyText(endpointHostPort, `Адрес скопирован: ${endpointHostPort}`)}
                className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-[6px] text-[var(--text-muted)] transition-colors duration-150 hover:bg-[var(--surface-elevated)] hover:text-[var(--text)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--action)]"
                title="Скопировать адрес терминала"
                aria-label="Скопировать адрес терминала"
              >
                <Copy size={12} />
              </button>
            </span>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-end gap-2 border-t border-[var(--border)] pt-3.5">
          <label className="block w-48 text-xs font-medium text-[var(--text-muted)]">
            Тип подключения
            <select
              className="mt-1 min-h-8 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-recessed)] px-2.5 py-1.5 text-xs text-[var(--text)] outline-none transition-colors duration-150 focus:border-[var(--action)]"
              value={localProxyType}
              onChange={(event) => setLocalProxyType(event.target.value === 'HTTP' ? 'HTTP' : 'SOCKS5')}
              disabled={busy}
            >
              <option value="SOCKS5">SOCKS5 (рекомендуется)</option>
              <option value="HTTP">HTTP</option>
            </select>
          </label>
          <Button
            size="sm"
            className="min-h-8"
            variant={localProxyRunning ? 'secondary' : 'primary'}
            onClick={() => void connectProxy()}
            disabled={busy || orderedChainProxies.length === 0}
            title={localProxyRunning ? 'Переподключить связку' : 'Подключить прокси'}
          >
            <Server size={14} className="mr-1.5" />
            {runtimeState.activeOperation === 'connect' ? 'Подключаем...' : 'Подключить прокси'}
          </Button>
          {localProxyRunning && (
            <Button size="sm" className="min-h-8" variant="danger" onClick={() => void disconnectProxy()} disabled={busy}>
              <Power size={14} className="mr-1.5" />
              {runtimeState.activeOperation === 'disconnect' ? 'Отключаем...' : 'Отключить proxy'}
            </Button>
          )}
          <Button size="sm" className="min-h-8" variant="secondary" onClick={() => void configureOrderedChain()} disabled={busy || orderedChainProxies.length === 0}>
            <Wrench size={14} className="mr-1.5" />Проверить подключение
          </Button>
          {(localProxyRunning || vpnBypassStatus?.state === 'needs-uac' || vpnBypassStatus?.state === 'attention') && (
            <Button size="sm" className="min-h-8" variant="ghost" onClick={() => void refreshVpnBypass()} disabled={busy}>
              <ShieldAlert size={14} className="mr-1.5" />
              {runtimeState.activeOperation === 'vpn-bypass' ? 'Обновляем VPN bypass...' : 'Обновить VPN bypass'}
            </Button>
          )}
        </div>

        {message && (
          <div className="mt-3 rounded-[var(--radius-control)] border border-[var(--info-border)] bg-[var(--info-surface)] px-3 py-2 text-xs text-[var(--info-text)]" role="status">
            {message}
          </div>
        )}

        <details className="mt-3 border-t border-[var(--border)] pt-3">
          <summary className="cursor-pointer text-xs font-medium text-[var(--text-secondary)] transition-colors hover:text-[var(--text)]">Состояние и проверки</summary>
          <div className="mt-3 space-y-3">
            {chainCheckProgress.length > 0 && (
              <div className="max-h-64 overflow-auto rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-recessed)] p-3">
                <div className="mb-2 text-xs font-semibold text-[var(--text)]">Проверка связки</div>
                <div className="mono space-y-1.5 text-xs leading-5">
                  {chainCheckProgress.map((progress, index) => (
                    <div key={`${progress.timestampMs}-${index}`} className="flex gap-2">
                      <span className={`shrink-0 ${progressStatusClass(progress.status)}`}>{progressStatusLabel(progress.status)}</span>
                      <span className="min-w-0 break-words text-[var(--text-secondary)]">{progress.proxyName ? `${progress.proxyName}: ` : ''}{progress.message}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {chainSetupProgress.length > 0 && (
              <div className="max-h-64 overflow-auto rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-recessed)] p-3">
                <div className="mb-2 text-xs font-semibold text-[var(--text)]">Прогресс настройки</div>
                <div className="mono space-y-1.5 text-xs leading-5">
                  {chainSetupProgress.map((progress, index) => (
                    <div key={`${progress.timestampMs}-${index}`} className="flex gap-2">
                      <span className={`shrink-0 ${progressStatusClass(progress.status)}`}>{progressStatusLabel(progress.status)}</span>
                      <span className="min-w-0 break-words text-[var(--text-secondary)]">{progress.proxyName ? `${progress.proxyName}: ` : ''}{progress.message}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <VpnBypassResultBlock result={vpnBypassResult} />

            {chainSetupResult && (
              <div className="rounded-[var(--radius-control)] border border-[var(--success-border)] bg-[var(--success-surface)] p-3.5 text-xs leading-5 text-[var(--text)]">
                <div className="text-sm font-semibold text-[var(--success-text)]">Локальный proxy запущен</div>
                <div className="mt-1.5 break-words">Маршрут: <span className="mono">{chainSetupResult.route}</span></div>
                {chainSetupResult.diagnostics.length > 0 && (
                  <div className="mt-3 grid gap-2 sm:grid-cols-3">
                    {chainSetupResult.diagnostics.map((check) => (
                      <div key={check.name} className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-recessed)] px-3 py-2">
                        <div className={check.ok ? 'font-semibold text-[var(--success-text)]' : 'font-semibold text-[var(--warning-text)]'}>{check.name}</div>
                        <div className="mt-1 break-words text-[var(--text-secondary)]">{check.message}</div>
                      </div>
                    ))}
                  </div>
                )}
                <NetworkDiagnosticsBlock network={chainSetupResult.network} />
              </div>
            )}

            {chainResult && (
              <div className="rounded-[var(--radius-control)] border border-[var(--info-border)] bg-[var(--info-surface)] p-3.5">
                <div className="flex items-center gap-2 text-sm font-semibold text-[var(--info-text)]">
                  <Route size={15} />
                  <span>Проверка подключения</span>
                </div>
                <p className="mt-2 break-words text-xs leading-5 text-[var(--text)]">Маршрут: <span className="mono">{chainResult.route}</span></p>
                <div className="mt-3 grid gap-2 text-xs text-[var(--text)] sm:grid-cols-2">
                  {chainResult.sshChecks.map((check) => (
                    <div key={`${check.host}:${check.port}:${check.login}`} className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-recessed)] px-3 py-2">
                      <div className="mono font-semibold text-[var(--success-text)]">{check.host}:{check.port}</div>
                      <div className="mt-1 text-[var(--text-secondary)]">{check.message}{check.serverInfo ? `, ${check.serverInfo}` : ''}</div>
                    </div>
                  ))}
                </div>
                <NetworkDiagnosticsBlock network={chainResult.network} />
              </div>
            )}
          </div>
        </details>
      </section>

      <div role="tablist" aria-label="Разделы прокси" className="flex items-center gap-6 border-b border-[var(--border)]">
        <button
          type="button"
          role="tab"
          aria-selected={proxyTab === 'servers'}
          onClick={() => setProxyTab('servers')}
          className={`-mb-px inline-flex cursor-pointer items-center gap-2 border-b-2 pb-2.5 text-sm font-medium transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--action)] ${
            proxyTab === 'servers' ? 'border-[var(--action)] text-[var(--text)]' : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text)]'
          }`}
        >
          <span>Серверы и связка</span>
          <span className={`mono rounded-[var(--radius-badge)] px-1.5 py-0.5 text-[11px] leading-none ${proxyTab === 'servers' ? 'bg-[var(--surface-elevated)] text-[var(--text)]' : 'bg-[var(--surface)] text-[var(--text-muted)]'}`}>
            {proxies.length}
          </span>
        </button>
        {settingsPanel && (
          <button
            type="button"
            role="tab"
            aria-selected={proxyTab === 'settings'}
            onClick={() => setProxyTab('settings')}
            className={`-mb-px inline-flex cursor-pointer items-center gap-2 border-b-2 pb-2.5 text-sm font-medium transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--action)] ${
              proxyTab === 'settings' ? 'border-[var(--action)] text-[var(--text)]' : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text)]'
            }`}
          >
            <span>Настройки и напоминания</span>
          </button>
        )}
      </div>

      {proxyTab === 'servers' ? (
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1.25fr)_380px] xl:items-start">
          <div className="min-w-0 space-y-5">
            <Card className="p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text)]">
                    <Route size={16} className="text-[var(--text-muted)]" />
                    <span>Порядок связки</span>
                  </div>
                  <p className="mt-1 max-w-[60ch] text-xs leading-5 text-[var(--text-muted)]">Перетащите серверы или используйте стрелки. Первый — вход, последний — выход.</p>
                </div>
                <Button variant="secondary" size="sm" onClick={() => void saveChainOrder()} disabled={busy || orderedChainProxies.length === 0 || !chainOrderDirty}>
                  <Save size={14} className="mr-1.5" />
                  Сохранить порядок
                </Button>
              </div>

              <div className="mt-3.5 space-y-2">
                {orderedChainProxies.length > 0 ? orderedChainProxies.map((proxy, index) => (
                  <div
                    key={proxy.id}
                    draggable
                    onDragStart={(event) => {
                      setDraggedProxyId(proxy.id)
                      event.dataTransfer.effectAllowed = 'move'
                      event.dataTransfer.setData('text/plain', proxy.id)
                    }}
                    onDragOver={(event) => {
                      event.preventDefault()
                      event.dataTransfer.dropEffect = 'move'
                    }}
                    onDrop={(event) => {
                      event.preventDefault()
                      const sourceId = draggedProxyId || event.dataTransfer.getData('text/plain')
                      setChainOrderIds((current) => reorderIds(current, sourceId, proxy.id))
                      setDraggedProxyId('')
                      clearCheckState()
                    }}
                    onDragEnd={() => setDraggedProxyId('')}
                    className="flex flex-wrap items-center gap-3 rounded-[var(--radius-control)] bg-[var(--surface-recessed)] px-3 py-2.5 transition-colors duration-150 hover:bg-[var(--surface-elevated)]"
                  >
                    <div className="mono flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-badge)] border border-[var(--border-strong)] bg-[var(--surface-elevated)] text-xs font-semibold text-[var(--text)]">{index + 1}</div>
                    <GripVertical className="shrink-0 cursor-grab text-[var(--text-muted)] active:cursor-grabbing" size={16} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium text-[var(--text)]">{proxyName(proxy)}</div>
                      <div className="mt-0.5 truncate text-xs text-[var(--text-muted)]">
                        <span className="mono">{proxy.server || 'IP не задан'}</span>
                        {index === 0 ? ' · вход' : index === orderedChainProxies.length - 1 ? ' · выход' : ' · промежуточный'}
                      </div>
                    </div>
                    <div className="flex gap-1.5">
                      <Button variant="ghost" size="sm" className="h-8 w-8 p-0" title="Выше" aria-label="Выше" onClick={() => {
                        setChainOrderIds((current) => moveIdByOffset(current, proxy.id, -1))
                        clearCheckState()
                      }} disabled={index === 0 || busy}><ArrowUp size={14} /></Button>
                      <Button variant="ghost" size="sm" className="h-8 w-8 p-0" title="Ниже" aria-label="Ниже" onClick={() => {
                        setChainOrderIds((current) => moveIdByOffset(current, proxy.id, 1))
                        clearCheckState()
                      }} disabled={index === orderedChainProxies.length - 1 || busy}><ArrowDown size={14} /></Button>
                    </div>
                  </div>
                )) : (
                  <div className="rounded-[var(--radius-control)] border border-dashed border-[var(--border-strong)] p-4 text-sm text-[var(--text-muted)]">Добавьте хотя бы один сервер, чтобы собрать связку.</div>
                )}
              </div>

              {orderedChainProxies.length > 0 && (
                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[var(--border)] pt-3 text-xs leading-5 text-[var(--text-secondary)]">
                  <span className="mono text-[var(--text)]">{orderedChainProxies.map((proxy) => proxyName(proxy)).join(' -> ')}</span>
                  {chainOrderDirty && <Badge tone="warning">Есть несохранённые изменения порядка</Badge>}
                </div>
              )}
            </Card>

            <Card className="p-4 sm:p-5">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="m-0 text-sm font-semibold text-[var(--text)]">Сохранённые серверы</h2>
                <Button variant="ghost" size="sm" onClick={resetForm}><Plus size={14} className="mr-1.5" />Новый сервер</Button>
              </div>
              <div className="divide-y divide-[var(--border)]">
                {proxies.length > 0 ? proxies.map((proxy) => {
                  const status = paymentBadge(proxy)
                  return (
                    <div key={proxy.id} className="py-4 first:pt-1 last:pb-0">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <Server size={15} className="text-[var(--text-muted)]" />
                            <h3 className="m-0 max-w-full truncate text-[15px] font-semibold text-[var(--text)]">{proxyName(proxy)}</h3>
                            <Badge tone={status.tone}>{status.label}</Badge>
                          </div>
                          <div className="mt-2 grid gap-x-4 gap-y-1 text-xs text-[var(--text-muted)] sm:grid-cols-2">
                            <span className="truncate">IP / домен: <span className="mono text-[var(--text-secondary)]">{proxy.server || 'не задан'}</span></span>
                            <span className="truncate">SSH-логин: <span className="mono text-[var(--text-secondary)]">{proxy.login || 'не задан'}</span></span>
                            <span>SSH-пароль: <span className="text-[var(--text-secondary)]">{proxy.passwordConfigured ? 'сохранён в keychain' : 'не задан'}</span></span>
                            <span>Локальный порт: <span className="mono text-[var(--text-secondary)]">{proxy.localProxyPort || defaultLocalProxyPort}</span></span>
                            <span>Оплата: <span className="text-[var(--text-secondary)]">{proxy.paymentDueDay ? `${proxy.paymentDueDay} числа каждого месяца` : 'день не задан'}</span></span>
                            <span className="truncate">Хостинг: <span className="text-[var(--text-secondary)]">{proxy.dashboardUrl || 'ссылка не задана'}</span></span>
                          </div>
                          {proxy.notes && <p className="mt-2 line-clamp-2 text-xs leading-5 text-[var(--text-muted)]">{proxy.notes}</p>}
                        </div>
                      </div>
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        <Button variant="ghost" size="sm" className="min-h-8 px-2.5 text-xs" title="Проверить подключение" onClick={() => void configureProxyFromCard(proxy)} disabled={busy}><Wrench size={14} /></Button>
                        <Button variant="ghost" size="sm" className="min-h-8 px-2.5 text-xs" title="Редактировать" onClick={() => editProxy(proxy)}><Pencil size={14} /></Button>
                        <Button variant="ghost" size="sm" className="min-h-8 px-2.5 text-xs" title="Скопировать IP" onClick={() => void copyText(proxy.server, 'IP скопирован')}><Server size={13} className="mr-1.5" />IP</Button>
                        <Button variant="ghost" size="sm" className="min-h-8 px-2.5 text-xs" title="Скопировать логин" onClick={() => void copyText(proxy.login, 'Логин скопирован')}><UserRound size={13} className="mr-1.5" />Логин</Button>
                        <Button variant="ghost" size="sm" className="min-h-8 px-2.5 text-xs" title="Скопировать пароль" onClick={() => void copyPassword(proxy)} disabled={!proxy.passwordConfigured}><KeyRound size={13} className="mr-1.5" />Пароль</Button>
                        <Button variant="ghost" size="sm" className="min-h-8 px-2.5 text-xs" title="Открыть хостинг" onClick={() => void openDashboard(proxy)} disabled={!proxy.dashboardUrl}><ExternalLink size={14} /></Button>
                        <Button variant="ghost" size="sm" className="ml-auto min-h-8 px-2.5 text-xs text-[var(--text-muted)] hover:border-[var(--danger-border)] hover:bg-[var(--danger-surface)] hover:text-[var(--danger-text)]" title="Удалить" onClick={() => void deleteProxy(proxy)}><Trash2 size={14} /></Button>
                      </div>
                    </div>
                  )
                }) : (
                  <div className="rounded-[var(--radius-control)] border border-dashed border-[var(--border-strong)] p-6 text-sm text-[var(--text-muted)]">Серверы ещё не добавлены.</div>
                )}
              </div>
            </Card>
          </div>

          <Card className="p-4 sm:p-5 xl:sticky xl:top-0">
            <form onSubmit={save}>
              <div className="mb-4 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CalendarClock size={16} className="text-[var(--action)]" />
                  <h3 className="m-0 text-sm font-semibold text-[var(--text)]">{form.id ? 'Редактировать сервер' : 'Добавить сервер'}</h3>
                </div>
                {form.id && <Button type="button" variant="ghost" size="sm" onClick={resetForm}>Отмена</Button>}
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className={fieldLabelClass}>
                  Название
                  <input className={inputClass} value={form.name} onChange={(event) => updateForm({ name: event.target.value })} placeholder="Tokyo exit / Hetzner #1" />
                </label>
                <label className={fieldLabelClass}>
                  IP или домен
                  <input className={monoInputClass} value={form.server} onChange={(event) => updateForm({ server: event.target.value })} placeholder="1.2.3.4" />
                </label>
                <label className={fieldLabelClass}>
                  SSH-логин
                  <input className={monoInputClass} value={form.login} onChange={(event) => updateForm({ login: event.target.value })} placeholder="root" />
                </label>
                <label className={fieldLabelClass}>
                  SSH-пароль
                  <input className={monoInputClass} value={form.password} onChange={(event) => updateForm({ password: event.target.value })} type="password" placeholder={editedProxy?.passwordConfigured ? 'Сохранён' : 'Не задан'} />
                </label>
                <label className={fieldLabelClass}>
                  Локальный порт терминала
                  <input className={monoInputClass} value={form.localProxyPort} onChange={(event) => updateForm({ localProxyPort: event.target.value })} inputMode="numeric" placeholder={String(defaultLocalProxyPort)} />
                </label>
                <label className={fieldLabelClass}>
                  День оплаты в месяце
                  <input className={monoInputClass} value={form.paymentDueDay} onChange={(event) => updateForm({ paymentDueDay: event.target.value })} type="number" min="1" max="31" inputMode="numeric" placeholder={currentPaymentDueDay()} />
                </label>
                <label className={`${fieldLabelClass} sm:col-span-2`}>
                  Сайт хостинга
                  <input className={inputClass} value={form.dashboardUrl} onChange={(event) => updateForm({ dashboardUrl: event.target.value })} placeholder="https://..." />
                </label>
                <label className={`${fieldLabelClass} sm:col-span-2`}>
                  Заметки
                  <textarea className={`${inputClass} min-h-20 resize-none`} value={form.notes} onChange={(event) => updateForm({ notes: event.target.value })} placeholder="Назначение, провайдер, тариф, что проверить перед оплатой" />
                </label>
              </div>
              <div className="mt-4 flex flex-wrap justify-end gap-2">
                <Button type="button" variant="ghost" size="sm" onClick={resetForm}>Очистить</Button>
                <Button type="submit" size="sm" disabled={busy}><Save size={14} className="mr-1.5" />{saving ? 'Сохраняем...' : 'Сохранить сервер'}</Button>
              </div>
            </form>
          </Card>
        </div>
      ) : (
        settingsPanel
      )}
    </div>
  )
}
