import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Copy, FileText, FolderOpen, ListX, Pause, PictureInPicture2, Play, RefreshCw, Search, Square, Trash2, Video, X, XCircle } from 'lucide-react'
import type { FreeRecordingStatus, WindowRecorderStatus } from '../../main/services/recording/windowRecorderService'
import type { AppSettings } from '../../main/services/settings/settings'
import type { TerminalTradeRecordingStatus } from '../../main/services/trades/terminalTradeRecorder'
import type { ClipProcessingStatus, ClipQueueItem } from '../../main/services/trades/tradeClipPipeline'
import type { AppLogSnapshot } from '../../main/services/logging/appLogService'
import type { RecordingControlStatus } from '../../shared/recordingControl'
import { supportedTerminalLabels } from '../../shared/supportedTerminalWindows'
import { TopBar } from '../components/layout/TopBar'
import { SetupWizard } from '../components/setup/SetupWizard'
import { RecordingSettingsPanel } from '../components/settings/RecordingSettingsPanel'
import { ProxyVaultPanel, type ProxyVaultRuntimeState } from '../components/settings/ProxyVaultPanel'
import { WindowRecorderController } from '../components/recording/WindowRecorderController'
import { SystemSettingsPanel } from '../components/settings/SystemSettingsPanel'
import { SupportDeveloperPage } from '../components/support/SupportDeveloperPage'
import { ClipCard } from '../components/trade/ClipCard'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { filterClips, getClipDayGroups, getClipsForDate, getClipsForPeriod, type ClipSortDirection, type ClipSortKey } from '../lib/clipList'
import type { AppPage } from '../lib/navigation'
import { getTradeToolsApi } from '../lib/tradeToolsApi'
import { colibriLocalApiSetupHint, needsColibriApiSetup } from '../lib/windowCaptureSources'
import type { ProxyChainSetupProgress } from '../../preload'

export type DashboardProps = {
  activePage: AppPage
}

type SetupWizardMode = Exclude<AppPage, 'support'>

type VideoPageProps = {
  settings?: AppSettings
  clips: ClipQueueItem[]
  clipMessage: string
  windowRecorder?: WindowRecorderStatus
  freeRecording?: FreeRecordingStatus
  terminalTrade: TerminalTradeRecordingStatus
  backgroundRecordingEnabled: boolean
  onBackgroundRecordingStart: () => void
  onBackgroundRecordingStop: () => void
  onShowRecordingWidget: () => void
  onCreateBuffer: () => void
  onCancelClipRender: (jobId?: string) => void
  onClearQueue: () => void
  onDeleteQueueFiles: () => void
  onOpenClipFolder: () => void
  onClipDeleted: (clip: ClipQueueItem) => void
  onClipRenamed: (clip: ClipQueueItem) => void
  onClipMessage: (message: string) => void
  onFreeRecordingStart: () => void
  onFreeRecordingPause: () => void
  onFreeRecordingResume: () => void
  onFreeRecordingFinish: () => void
  onSettingsSaved: (settings: AppSettings) => void
  clipProcessing?: ClipProcessingStatus
  logs: AppLogSnapshot
  onRefreshLogs: () => void
  onCopyLogs: () => void
  onShowLogFile: () => void
}

type ProxyPageProps = {
  settings?: AppSettings
  runtimeState: ProxyVaultRuntimeState
  onRuntimeStateChange: React.Dispatch<React.SetStateAction<ProxyVaultRuntimeState>>
  onSettingsSaved: (settings: AppSettings) => void
}

const dashboardRefreshIntervalMs = 5_000

const ClipProcessingBar = ({ status, onCancel }: { status: ClipProcessingStatus, onCancel: (jobId?: string) => void }) => {
  const activeJobs = status.activeJobs?.length
    ? status.activeJobs
    : status.active
      ? [{
          id: status.activeJobId ?? 'local-processing',
          title: status.title || 'Клип сделки',
          message: status.message,
          progressPercent: status.progressPercent,
          startedAtMs: status.startedAtMs
        }]
      : []
  const queuedJobs = status.queuedJobs ?? []

  return (
    <div className="rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface-recessed)] p-3.5">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="text-sm font-semibold text-[var(--text)]">Обработка видео</div>
        <div className="mono text-xs text-[var(--text-muted)]">Обрабатывается: {activeJobs.length} · Ожидает: {queuedJobs.length}</div>
      </div>
      <div className="space-y-2">
        {activeJobs.map((job) => (
          <div key={job.id} className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs font-semibold text-[var(--text)]">{job.title}</div>
                <div className="mt-0.5 truncate text-xs text-[var(--text-muted)]">{job.message}</div>
              </div>
              <span className="mono text-xs font-semibold text-[var(--warning-text)]">{Math.round(job.progressPercent)}%</span>
              <Button variant="danger" size="sm" className="min-h-7 px-2 py-1 text-xs" onClick={() => onCancel(job.id === 'local-processing' ? undefined : job.id)}>
                <XCircle size={13} className="mr-1" />Отменить
              </Button>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--surface-recessed)]">
              <div className="h-full rounded-full bg-[var(--action)] transition-[width] duration-200" style={{ width: `${Math.max(6, Math.min(100, job.progressPercent))}%` }} />
            </div>
          </div>
        ))}
        {queuedJobs.map((job) => (
          <div key={job.id} className="flex min-w-0 items-center gap-2.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-3 py-2">
            <Badge tone="neutral">Ожидает</Badge>
            <span className="min-w-0 flex-1 truncate text-xs text-[var(--text-secondary)]">{job.title}</span>
            <Button variant="ghost" size="sm" className="min-h-7 px-2 py-1 text-xs text-[var(--danger-text)] hover:border-[var(--danger-border)] hover:bg-[var(--danger-surface)]" onClick={() => onCancel(job.id)}>
              <X size={13} className="mr-1" />Убрать
            </Button>
          </div>
        ))}
      </div>
    </div>
  )
}

const formatSeconds = (value: number): string => `${Math.max(0, Math.round(value))}с`

const createStoppedWindowRecorderStatus = (settings: AppSettings): WindowRecorderStatus => ({
  enabled: true,
  active: false,
  backend: 'browser',
  mode: 'window',
  sourceId: settings.recording.windowSourceId,
  sourceName: settings.recording.windowSourceName,
  segmentCount: 0,
  bufferedSeconds: 0,
  lastSegmentAtMs: 0,
  message: 'Фоновая запись остановлена'
})

const RecordingStatusPanel = ({
  settings,
  windowRecorder,
  terminalTrade,
  backgroundRecordingEnabled,
  onBackgroundRecordingStart,
  onBackgroundRecordingStop,
  onShowRecordingWidget,
  onCreateBuffer
}: {
  settings?: AppSettings
  windowRecorder?: WindowRecorderStatus
  terminalTrade: TerminalTradeRecordingStatus
  backgroundRecordingEnabled: boolean
  onBackgroundRecordingStart: () => void
  onBackgroundRecordingStop: () => void
  onShowRecordingWidget: () => void
  onCreateBuffer: () => void
}) => {
  const targetSeconds = Math.max(1, Math.round(settings?.clip.replayBufferSeconds ?? 1))
  const bufferedSeconds = Math.min(targetSeconds, Math.max(0, Math.round(windowRecorder?.bufferedSeconds ?? 0)))
  const progressPercent = Math.min(100, Math.max(0, bufferedSeconds / targetSeconds * 100))
  const sourceName = windowRecorder?.sourceName || (settings?.recording.sourceType === 'screen'
    ? settings.recording.windowSourceName || settings.recording.windowSourceId || 'Источник не выбран'
    : 'Автовыбор терминала')
  const hasActiveTrade = terminalTrade.active
  const detectedTerminalNames = terminalTrade.availableSources.map((source) => supportedTerminalLabels[source])
  const colibriNeedsSetup = needsColibriApiSetup([
    windowRecorder?.sourceName ?? '',
    settings?.recording.windowSourceName ?? '',
    ...(windowRecorder?.sources ?? []).map((source) => source.sourceName)
  ], terminalTrade.availableSources)
  const terminalStatus = `Пишем сделку, позиций: ${terminalTrade.activeTradeCount}. После закрытия TradeTools сам сохранит клип.`
  const activeTradeSummary = `${terminalTrade.activeTradeCount} поз.`
  const showStatusBadge = !backgroundRecordingEnabled || hasActiveTrade
  const statusText = !backgroundRecordingEnabled
    ? 'Фон остановлен'
    : hasActiveTrade
      ? 'Пишем сделку'
      : ''
  const message = !backgroundRecordingEnabled
    ? 'Автоклипы и свободная запись сейчас выключены.'
    : hasActiveTrade
      ? terminalStatus
      : ''
  return (
    <div className="p-4 sm:p-5">
      <div className="flex flex-col gap-3.5 xl:flex-row xl:items-start xl:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="m-0 text-lg font-semibold tracking-[-0.015em] text-[var(--text)] sm:whitespace-nowrap">Автозапись терминалов</h2>
            {showStatusBadge && (
              <Badge tone={statusText === 'Пишем сделку' ? 'success' : statusText === 'Фон остановлен' ? 'neutral' : 'warning'}>
                {statusText}
              </Badge>
            )}
          </div>
          {message && <p className="mt-1 max-w-[68ch] text-sm leading-snug text-[var(--text-secondary)]">{message}</p>}
          {colibriNeedsSetup && (
            <p className="mt-2 rounded-[var(--radius-control)] border border-[var(--warning-border)] bg-[var(--warning-surface)] px-3 py-2 text-xs leading-5 text-[var(--warning-text)]" role="status">
              <strong>Colibri: требуется подключение API.</strong> {colibriLocalApiSetupHint}
            </p>
          )}
          {backgroundRecordingEnabled && detectedTerminalNames.length > 0 && (
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-xs text-[var(--text-muted)]">
              <span className="mr-0.5">Журналы терминалов:</span>
              {detectedTerminalNames.map((name) => (
                <span key={name} className="rounded-[var(--radius-badge)] border border-[var(--border)] bg-[var(--surface-recessed)] px-2 py-0.5 text-xs text-[var(--text)]">{name}</span>
              ))}
            </div>
          )}
          {terminalTrade.lastError && <p className="mt-2 text-xs leading-5 text-[var(--warning-text)]">{terminalTrade.lastError}</p>}
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          {backgroundRecordingEnabled ? (
            <Button size="sm" className="min-h-9 px-3" onClick={onBackgroundRecordingStop}>
              <Square size={14} className="mr-1.5" />Остановить фоновую запись
            </Button>
          ) : (
            <Button size="sm" className="min-h-9 px-3" onClick={onBackgroundRecordingStart} disabled={!settings}>
              <Play size={14} className="mr-1.5" />Включить фоновую запись
            </Button>
          )}
          <Button variant="secondary" size="sm" className="min-h-9 px-3" onClick={onCreateBuffer} disabled={!settings || !backgroundRecordingEnabled}>
            <Video size={14} className="mr-1.5" />Сохранить последний буфер
          </Button>
          <Button variant="ghost" size="sm" className="min-h-9 px-3" onClick={onShowRecordingWidget}>
            <PictureInPicture2 size={14} className="mr-1.5" />Мини-виджет
          </Button>
        </div>
      </div>
      {hasActiveTrade && (
        <div className="mt-3.5 border-t border-[var(--border)] pt-3">
          <div className="grid gap-2 text-xs text-[var(--text-muted)] sm:grid-cols-3">
            <div>Источник: <span className="text-[var(--text)]">{sourceName}</span></div>
            <div>Буфер: <span className="mono text-[var(--text)]">{formatSeconds(bufferedSeconds)} / {formatSeconds(targetSeconds)}</span></div>
            <div>Сделки: <span className="mono text-[var(--text)]">{activeTradeSummary}</span></div>
          </div>
          <div className="mt-2 h-1 overflow-hidden rounded-full bg-[var(--surface-recessed)]">
            <div
              className="h-full rounded-full bg-[var(--success)] transition-[width] duration-200"
              style={{ width: `${progressPercent > 0 ? Math.max(3, progressPercent) : 0}%` }}
            />
          </div>
        </div>
      )}
    </div>
  )
}

const FreeRecordingControls = ({
  settings,
  freeRecording,
  onStart,
  onPause,
  onResume,
  onFinish,
  backgroundRecordingEnabled
}: {
  settings?: AppSettings
  freeRecording?: FreeRecordingStatus
  onStart: () => void
  onPause: () => void
  onResume: () => void
  onFinish: () => void
  backgroundRecordingEnabled: boolean
}) => {
  const isActive = Boolean(freeRecording?.active)
  const isPaused = Boolean(freeRecording?.paused)
  const disabled = !settings || !backgroundRecordingEnabled
  const startedAt = freeRecording?.startedAtMs ? new Date(freeRecording.startedAtMs).toLocaleTimeString('ru-RU') : ''

  return (
    <div className="flex flex-col gap-2.5 border-t border-[var(--border)] bg-[var(--surface-recessed)]/60 px-4 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
      <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
        <span className="text-[13px] font-medium text-[var(--text)]">Свободная запись</span>
        <Badge tone={isActive ? isPaused ? 'warning' : 'success' : 'neutral'}>
          {isActive ? isPaused ? 'Пауза' : 'Идёт запись' : 'Готово'}
        </Badge>
        <span className="text-xs text-[var(--text-muted)]">
          {disabled
            ? 'Сначала включите фоновую запись.'
            : isActive
              ? `${freeRecording?.message ?? 'Записываем терминал'}${startedAt ? ` с ${startedAt}` : ''}.`
              : 'Записывает выбранное окно или экран без привязки к сделкам.'}
        </span>
      </div>
      <div className="flex shrink-0 flex-wrap gap-1.5">
        {!isActive && (
          <Button variant="secondary" size="sm" onClick={onStart} disabled={disabled}>
            <Video size={14} className="mr-1.5" />Начать
          </Button>
        )}
        {isActive && (
          <Button size="sm" onClick={onFinish}>
            <Square size={14} className="mr-1.5" />Завершить
          </Button>
        )}
        {isActive && !isPaused && (
          <Button variant="secondary" size="sm" onClick={onPause}>
            <Pause size={14} className="mr-1.5" />Пауза
          </Button>
        )}
        {isActive && isPaused && (
          <Button size="sm" onClick={onResume}>
            <Play size={14} className="mr-1.5" />Продолжить
          </Button>
        )}
      </div>
    </div>
  )
}

const DiagnosticsLogPanel = ({
  logs,
  onRefresh,
  onCopy,
  onShowFile
}: {
  logs: AppLogSnapshot
  onRefresh: () => void
  onCopy: () => void
  onShowFile: () => void
}) => (
  <details open className="rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface)] px-5 py-4">
    <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-semibold text-[var(--text)] [&::-webkit-details-marker]:hidden">
      <span className="flex items-center gap-2">
        <FileText size={16} className="text-[var(--text-muted)]" />
        Логи
      </span>
      <span className="text-xs font-medium text-[var(--text-muted)]">Свернуть</span>
    </summary>
    <div className="mt-3 flex flex-col gap-3 border-t border-[var(--border)] pt-3 lg:flex-row lg:items-center lg:justify-between">
      <p className="mono min-w-0 break-all text-xs text-[var(--text-muted)]">{logs.path || 'Файл логов будет создан после первого события.'}</p>
      <div className="flex shrink-0 flex-wrap gap-2 lg:justify-end">
        <Button variant="secondary" size="sm" onClick={onRefresh}>
          <RefreshCw size={14} className="mr-1.5" />Обновить
        </Button>
        <Button size="sm" onClick={onCopy} disabled={!logs.text}>
          <Copy size={14} className="mr-1.5" />Скопировать текст
        </Button>
        <Button variant="ghost" size="sm" onClick={onShowFile}>
          <FileText size={14} className="mr-1.5" />Открыть файл
        </Button>
      </div>
    </div>
    <pre className="mono app-scroll mt-3 max-h-[420px] overflow-auto whitespace-pre-wrap break-words rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-recessed)] p-3 text-xs leading-5 text-[var(--text-secondary)]">
      {logs.text || 'Лог пока пуст. Ошибки сохранения клипов появятся здесь.'}
    </pre>
  </details>
)

type ClipQueueSectionProps = Pick<VideoPageProps,
  'clipMessage' | 'clipProcessing' | 'clips' | 'onCancelClipRender' | 'onClearQueue' | 'onClipDeleted' | 'onClipRenamed' | 'onDeleteQueueFiles' | 'onOpenClipFolder' | 'onClipMessage'
>

const ClipQueueSection = ({ clips, clipMessage, clipProcessing, onCancelClipRender, onClearQueue, onDeleteQueueFiles, onOpenClipFolder, onClipDeleted, onClipRenamed, onClipMessage }: ClipQueueSectionProps) => {
  const [expanded, setExpanded] = useState(false)
  const [page, setPage] = useState(1)
  const listRef = useRef<HTMLDivElement>(null)
  const [selectedClipPaths, setSelectedClipPaths] = useState<Set<string>>(new Set())
  const [customDate, setCustomDate] = useState('')
  const [searchQuery, setSearchQuery] = useState('')
  const [sort, setSort] = useState<ClipSortKey>('date')
  const [sortDirection, setSortDirection] = useState<ClipSortDirection>('desc')
  const [deletingSelected, setDeletingSelected] = useState(false)
  const filteredClips = useMemo(() => expanded ? filterClips(clips, searchQuery) : clips, [clips, searchQuery, expanded])
  const pageSize = 20
  const pageCount = Math.max(1, Math.ceil(filteredClips.length / pageSize))
  const currentPage = Math.min(page, pageCount)
  const groups = useMemo(() => expanded
    ? getClipDayGroups(filteredClips, sort, sortDirection, (currentPage - 1) * pageSize, pageSize)
    : getClipDayGroups(clips, 'date', 'desc', 0, 3), [clips, filteredClips, sort, sortDirection, expanded, currentPage])
  const selectedClips = useMemo(() => clips.filter((clip) => selectedClipPaths.has(clip.metadataPath)), [clips, selectedClipPaths])
  const allVisibleSelected = filteredClips.length > 0 && filteredClips.every((clip) => selectedClipPaths.has(clip.metadataPath))

  useEffect(() => {
    setPage((current) => Math.min(current, pageCount))
  }, [pageCount])

  useEffect(() => {
    listRef.current?.scrollTo({ top: 0 })
  }, [currentPage, searchQuery, sort, sortDirection, expanded])

  useEffect(() => {
    const availablePaths = new Set(clips.map((clip) => clip.metadataPath))
    setSelectedClipPaths((current) => {
      const next = new Set([...current].filter((path) => availablePaths.has(path)))
      return next.size === current.size ? current : next
    })
  }, [clips])

  const selectClips = (nextClips: ClipQueueItem[]) => setSelectedClipPaths(new Set(nextClips.map((clip) => clip.metadataPath)))
  const toggleClip = (clip: ClipQueueItem, selected: boolean) => {
    setSelectedClipPaths((current) => {
      const next = new Set(current)
      if (selected) next.add(clip.metadataPath)
      else next.delete(clip.metadataPath)
      return next
    })
  }

  const deleteSelected = async () => {
    if (selectedClips.length === 0 || !window.confirm(`Удалить ${selectedClips.length} выбранных видео с диска? Это действие нельзя отменить.`)) return

    setDeletingSelected(true)
    try {
      const results = await Promise.allSettled(selectedClips.map(async (clip) => getTradeToolsApi().clips.deleteFile(clip.metadataPath)))
      const failedPaths = new Set<string>()
      let deletedCount = 0
      results.forEach((result, index) => {
        const clip = selectedClips[index]
        if (!clip) return
        if (result.status === 'fulfilled') {
          deletedCount += 1
          onClipDeleted(clip)
        } else {
          failedPaths.add(clip.metadataPath)
        }
      })
      setSelectedClipPaths(failedPaths)
      onClipMessage(failedPaths.size > 0
        ? `Удалено видео: ${deletedCount}. Не удалось удалить: ${failedPaths.size}`
        : `Удалено выбранных видео: ${deletedCount}`)
    } finally {
      setDeletingSelected(false)
    }
  }

  return (
    <section className="rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface)] p-5">
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="m-0 text-lg font-semibold tracking-[-0.015em] text-[var(--text)]">Очередь проверки</h2>
          <p className="mt-1 text-xs text-[var(--text-muted)]">{expanded
            ? 'Выберите нужные видео, чтобы удалить только их. «Очистить» убирает из списка, «Удалить файл» стирает с диска.'
            : `Последние ${Math.min(3, clips.length)} видео из ${clips.length}. Раскройте список для поиска и просмотра остальных.`}</p>
          {clipMessage && <p className="mt-2 rounded-[var(--radius-control)] border border-[var(--warning-border)] bg-[var(--warning-surface)] px-3 py-1.5 text-xs text-[var(--warning-text)]">{clipMessage}</p>}
        </div>
        <div className="flex flex-wrap gap-2 sm:justify-end">
          <Button variant="secondary" size="sm" onClick={() => setExpanded((current) => !current)} aria-expanded={expanded} aria-controls="clip-queue-list">
            {expanded ? <ChevronUp size={14} className="mr-1.5" /> : <ChevronDown size={14} className="mr-1.5" />}
            {expanded ? 'Свернуть список' : 'Показать все'}
          </Button>
          <Button variant="ghost" size="sm" className="whitespace-nowrap" onClick={onOpenClipFolder}>
            <FolderOpen size={14} className="mr-1.5" />Открыть папку
          </Button>
          {expanded && <>
            <Button variant="ghost" size="sm" className="whitespace-nowrap" onClick={onClearQueue} disabled={clips.length === 0}>
              <ListX size={14} className="mr-1.5" />Убрать все из списка
            </Button>
            <Button variant="danger" size="sm" className="whitespace-nowrap" onClick={onDeleteQueueFiles} disabled={clips.length === 0}>
              <Trash2 size={14} className="mr-1.5" />Удалить все видео
            </Button>
          </>}
        </div>
      </div>
      {expanded && <div className="mb-4 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-recessed)] p-3.5">
        <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center">
          <label className="relative min-w-0 flex-1">
            <span className="sr-only">Поиск по пути, имени, тикеру или дате</span>
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              className="min-h-9 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] py-1.5 pl-9 pr-10 text-sm text-[var(--text)] outline-none transition-colors duration-150 placeholder:text-[var(--text-muted)] focus:border-[var(--action)]"
              value={searchQuery}
              onChange={(event) => { setSearchQuery(event.target.value); setPage(1) }}
              placeholder="Поиск по пути, имени, тикеру или дате"
              aria-label="Поиск по пути, имени, тикеру или дате"
              spellCheck={false}
              type="text"
            />
            {searchQuery && (
              <button
                className="absolute right-2 top-1/2 inline-flex size-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-[6px] text-[var(--text-muted)] transition-colors duration-150 hover:bg-[var(--surface-elevated)] hover:text-[var(--text)]"
                onClick={() => { setSearchQuery(''); setPage(1) }}
                aria-label="Очистить поиск"
                title="Очистить поиск"
                type="button"
              >
                <X size={14} />
              </button>
            )}
          </label>
          <span className="mono shrink-0 text-xs text-[var(--text-muted)]">Найдено <span className="font-semibold text-[var(--success-text)]">{filteredClips.length}</span> из {clips.length}</span>
        </div>
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            <Button variant="ghost" size="sm" className="min-h-8 px-2.5 text-xs" onClick={() => selectClips(allVisibleSelected ? [] : filteredClips)} disabled={filteredClips.length === 0}>
              {allVisibleSelected ? 'Снять выбор' : 'Выбрать все'}
            </Button>
            <Button variant="ghost" size="sm" className="min-h-8 px-2.5 text-xs" onClick={() => selectClips(getClipsForPeriod(filteredClips, 'day'))} disabled={filteredClips.length === 0}>Выбрать сегодня</Button>
            <Button variant="ghost" size="sm" className="min-h-8 px-2.5 text-xs" onClick={() => selectClips(getClipsForPeriod(filteredClips, 'week'))} disabled={filteredClips.length === 0}>Выбрать неделю</Button>
            <Button variant="ghost" size="sm" className="min-h-8 px-2.5 text-xs" onClick={() => selectClips(getClipsForPeriod(filteredClips, 'month'))} disabled={filteredClips.length === 0}>Выбрать месяц</Button>
            <label className="flex min-h-8 items-center gap-2 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs text-[var(--text-muted)] focus-within:border-[var(--action)]">
              <span className="sr-only">Отдельная дата</span>
              <input className="mono bg-transparent text-xs text-[var(--text)] outline-none [color-scheme:dark]" value={customDate} onChange={(event) => setCustomDate(event.target.value)} type="date" />
              <button className="font-medium text-[var(--action)] disabled:opacity-50" onClick={() => selectClips(getClipsForDate(filteredClips, customDate))} disabled={!customDate || filteredClips.length === 0} type="button">Выбрать дату</button>
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-[var(--text-muted)]">Сортировка</span>
            <select className="min-h-8 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--text)] outline-none focus:border-[var(--action)]" value={sort} onChange={(event) => { setSort(event.target.value as ClipSortKey); setPage(1) }} aria-label="Сортировка видео">
              <option value="date">Дата</option>
              <option value="name">Имя</option>
              <option value="duration">Длительность</option>
            </select>
            <Button variant="ghost" size="sm" className="min-h-8 px-2.5 text-xs" onClick={() => { setSortDirection((current) => current === 'asc' ? 'desc' : 'asc'); setPage(1) }}>
              {sortDirection === 'asc' ? 'По возрастанию' : 'По убыванию'}
            </Button>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-3">
          <span className="mono text-xs text-[var(--text-muted)]">Выбрано: <span className="font-semibold text-[var(--text)]">{selectedClips.length}</span> из {clips.length}</span>
          <Button variant="danger" size="sm" className="min-h-8 px-2.5 text-xs" onClick={() => void deleteSelected()} disabled={selectedClips.length === 0 || deletingSelected}>
            <Trash2 size={14} className="mr-1.5" />{deletingSelected ? 'Удаляем...' : 'Удалить выбранные'}
          </Button>
        </div>
      </div>}
      {clipProcessing?.active && <div className="mb-3"><ClipProcessingBar status={clipProcessing} onCancel={onCancelClipRender} /></div>}
      <div id="clip-queue-list" ref={listRef} className="max-h-[620px] space-y-4 overflow-y-auto pr-1">
        {groups.length > 0 ? groups.map((group) => (
          <section key={group.key} aria-label={`Видео за ${group.label}`}>
            <div className="sticky top-0 z-10 mb-2 flex items-center justify-between border-b border-[var(--border)] bg-[var(--surface)] py-1.5">
              <h3 className="m-0 text-xs font-semibold capitalize text-[var(--text-secondary)]">{group.label}</h3>
              <span className="mono text-xs text-[var(--text-muted)]">{group.clips.length}</span>
            </div>
            <div className="divide-y divide-[var(--border)]">
              {group.clips.map((clip) => (
                <ClipCard
                  key={clip.id}
                  clip={clip}
                  selected={selectedClipPaths.has(clip.metadataPath)}
                  onSelectedChange={(selected) => toggleClip(clip, selected)}
                  onDeleted={onClipDeleted}
                  onRenamed={onClipRenamed}
                />
              ))}
            </div>
          </section>
        )) : <div className="rounded-[var(--radius-control)] border border-dashed border-[var(--border-strong)] bg-[var(--surface-recessed)] p-6 text-sm text-[var(--text-muted)]">
          {expanded && clips.length > 0 && searchQuery.trim() ? 'По запросу ничего не найдено.' : 'Пока нет клипов в очереди.'}
        </div>}
      </div>
      {expanded && filteredClips.length > 0 && <nav className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-3" aria-label="Страницы видео">
        <span className="mono text-xs text-[var(--text-muted)]">Показано {(currentPage - 1) * pageSize + 1}–{Math.min(currentPage * pageSize, filteredClips.length)} из {filteredClips.length}</span>
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" className="min-h-8 px-2.5 text-xs" onClick={() => setPage(currentPage - 1)} disabled={currentPage === 1} aria-label="Предыдущая страница видео"><ChevronLeft size={14} className="mr-1" />Назад</Button>
          <span className="mono text-xs text-[var(--text-secondary)]" aria-live="polite">{currentPage} / {pageCount}</span>
          <Button variant="ghost" size="sm" className="min-h-8 px-2.5 text-xs" onClick={() => setPage(currentPage + 1)} disabled={currentPage === pageCount} aria-label="Следующая страница видео">Далее<ChevronRight size={14} className="ml-1" /></Button>
        </div>
      </nav>}
    </section>
  )
}

type VideoWorkspaceTab = 'clips' | 'settings' | 'logs'

const VideoPage = ({ settings, clips, clipMessage, windowRecorder, freeRecording, terminalTrade, backgroundRecordingEnabled, onBackgroundRecordingStart, onBackgroundRecordingStop, onShowRecordingWidget, onCreateBuffer, onCancelClipRender, onClearQueue, onDeleteQueueFiles, onOpenClipFolder, onClipDeleted, onClipRenamed, onClipMessage, onFreeRecordingStart, onFreeRecordingPause, onFreeRecordingResume, onFreeRecordingFinish, onSettingsSaved, clipProcessing, logs, onRefreshLogs, onCopyLogs, onShowLogFile }: VideoPageProps) => {
  const [videoTab, setVideoTab] = useState<VideoWorkspaceTab>('clips')

  const tabs: Array<{ id: VideoWorkspaceTab, label: string, count?: number, pulse?: boolean }> = [
    { id: 'clips', label: 'Клипы', count: clips.length, pulse: Boolean(clipProcessing?.active) },
    { id: 'settings', label: 'Настройки' },
    { id: 'logs', label: 'Логи' }
  ]

  return (
    <div className="mt-5 space-y-5 pb-10">
      <section className="overflow-hidden rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface)]" aria-label="Пульт записи">
        <RecordingStatusPanel
          settings={settings}
          windowRecorder={windowRecorder}
          terminalTrade={terminalTrade}
          backgroundRecordingEnabled={backgroundRecordingEnabled}
          onBackgroundRecordingStart={onBackgroundRecordingStart}
          onBackgroundRecordingStop={onBackgroundRecordingStop}
          onShowRecordingWidget={onShowRecordingWidget}
          onCreateBuffer={onCreateBuffer}
        />
        <FreeRecordingControls
          settings={settings}
          freeRecording={freeRecording}
          onStart={onFreeRecordingStart}
          onPause={onFreeRecordingPause}
          onResume={onFreeRecordingResume}
          onFinish={onFreeRecordingFinish}
          backgroundRecordingEnabled={backgroundRecordingEnabled}
        />
      </section>

      <div role="tablist" aria-label="Разделы видео" className="flex items-center gap-6 border-b border-[var(--border)]">
        {tabs.map((tab) => {
          const active = videoTab === tab.id
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setVideoTab(tab.id)}
              className={`-mb-px inline-flex cursor-pointer items-center gap-2 border-b-2 pb-2.5 text-sm font-medium transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--action)] ${
                active
                  ? 'border-[var(--action)] text-[var(--text)]'
                  : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text)]'
              }`}
            >
              <span>{tab.label}</span>
              {tab.count !== undefined && (
                <span className={`mono rounded-[var(--radius-badge)] px-1.5 py-0.5 text-[11px] leading-none ${active ? 'bg-[var(--surface-elevated)] text-[var(--text)]' : 'bg-[var(--surface)] text-[var(--text-muted)]'}`}>
                  {tab.count}
                </span>
              )}
              {tab.pulse && <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[var(--action)]" />}
            </button>
          )
        })}
      </div>

      {videoTab === 'clips' && (
        <ClipQueueSection
          clips={clips}
          clipMessage={clipMessage}
          clipProcessing={clipProcessing}
          onCancelClipRender={onCancelClipRender}
          onClearQueue={onClearQueue}
          onDeleteQueueFiles={onDeleteQueueFiles}
          onOpenClipFolder={onOpenClipFolder}
          onClipDeleted={onClipDeleted}
          onClipRenamed={onClipRenamed}
          onClipMessage={onClipMessage}
        />
      )}
      {videoTab === 'settings' && <RecordingSettingsPanel settings={settings} onSaved={onSettingsSaved} />}
      {videoTab === 'logs' && <DiagnosticsLogPanel logs={logs} onRefresh={onRefreshLogs} onCopy={onCopyLogs} onShowFile={onShowLogFile} />}
    </div>
  )
}

const ProxyPage = ({ settings, runtimeState, onRuntimeStateChange, onSettingsSaved }: ProxyPageProps) => (
  <div className="mt-5 pb-10" aria-label="Серверы, цепочки и SSH-проверка">
    <ProxyVaultPanel
      settings={settings}
      runtimeState={runtimeState}
      onRuntimeStateChange={onRuntimeStateChange}
      onSaved={onSettingsSaved}
      settingsPanel={<SystemSettingsPanel mode="proxy" settings={settings} onSaved={onSettingsSaved} />}
    />
  </div>
)

export const Dashboard = ({ activePage }: DashboardProps) => {
  const [appVersion, setAppVersion] = useState<string>()
  const [settings, setSettings] = useState<AppSettings>()
  const [clips, setClips] = useState<ClipQueueItem[]>([])
  const [clipMessage, setClipMessage] = useState('')
  const [localClipProcessing, setLocalClipProcessing] = useState<ClipProcessingStatus>({
    active: false,
    title: '',
    message: '',
    progressPercent: 0
  })
  const [remoteClipProcessing, setRemoteClipProcessing] = useState<ClipProcessingStatus>({
    active: false,
    title: '',
    message: '',
    progressPercent: 0
  })
  const [windowRecorder, setWindowRecorder] = useState<WindowRecorderStatus>()
  const [backgroundRecordingEnabled, setBackgroundRecordingEnabled] = useState(false)
  const backgroundRecordingEnabledRef = useRef(false)
  const [recordingEnsureKey, setRecordingEnsureKey] = useState(0)
  const [freeRecording, setFreeRecording] = useState<FreeRecordingStatus>()
  const [terminalTrade, setTerminalTrade] = useState<TerminalTradeRecordingStatus>({
    active: false,
    startedAtMs: 0,
    message: 'Автоматически ждём сделки Vataga, TigerTrade, LootX, MetaScalp или Colibri',
    source: 'multi-terminal',
    availableSources: [],
    activeTradeCount: 0
  })
  const [appLogs, setAppLogs] = useState<AppLogSnapshot>({
    path: '',
    text: ''
  })
  const lastLogsRefreshAtRef = useRef(0)
  const [setupWizardMode, setSetupWizardMode] = useState<SetupWizardMode>()
  const [proxyVaultRuntime, setProxyVaultRuntime] = useState<ProxyVaultRuntimeState>({
    chainCheckProgress: [],
    chainSetupProgress: []
  })
  const setBackgroundRecording = (enabled: boolean) => {
    backgroundRecordingEnabledRef.current = enabled
    setBackgroundRecordingEnabled(enabled)
  }

  const loadLocalState = async () => {
    try {
      const api = getTradeToolsApi()
      const [version, nextSettings, pendingClips, nextClipProcessing, nextFreeRecording, nextTerminalTrade, nextLogs, controlStatus] = await Promise.all([
        api.app.getVersion(),
        api.settings.get(),
        api.clips.listPending(),
        api.clips.getProcessingStatus(),
        api.recording.getFreeStatus(),
        api.terminalTrade.getStatus(),
        api.logs.get(),
        api.recording.getControlStatus()
      ])
      setBackgroundRecording(controlStatus.enabled)
      const nextWindowRecorder = !controlStatus.enabled
        ? createStoppedWindowRecorderStatus(nextSettings)
        : await api.recording.getStatus()

      setAppVersion(version)
      setSettings(nextSettings)
      setClips(pendingClips)
      setRemoteClipProcessing(nextClipProcessing)
      setWindowRecorder(nextWindowRecorder)
      setFreeRecording(nextFreeRecording)
      setTerminalTrade(nextTerminalTrade)
      setAppLogs(nextLogs)
      lastLogsRefreshAtRef.current = Date.now()
    } catch (error) {
      setClipMessage(error instanceof Error ? error.message : 'Electron preload API недоступен')
    }
  }

  const refreshPendingClips = async () => {
    try {
      const api = getTradeToolsApi()
      const now = Date.now()
      const shouldRefreshLogs = now - lastLogsRefreshAtRef.current > 5_000
      const [pendingClips, nextClipProcessing, nextFreeRecording, nextTerminalTrade, nextLogs] = await Promise.all([
        api.clips.listPending(),
        api.clips.getProcessingStatus(),
        api.recording.getFreeStatus(),
        api.terminalTrade.getStatus(),
        shouldRefreshLogs ? api.logs.get() : Promise.resolve(undefined)
      ])
      setClips(pendingClips)
      setRemoteClipProcessing(nextClipProcessing)
      const currentSettings = settings ?? await api.settings.get()
      const nextWindowRecorder = !backgroundRecordingEnabledRef.current
        ? createStoppedWindowRecorderStatus(currentSettings)
        : await api.recording.getStatus()
      setWindowRecorder(nextWindowRecorder)
      setFreeRecording(nextFreeRecording)
      setTerminalTrade(nextTerminalTrade)
      if (nextLogs) {
        lastLogsRefreshAtRef.current = now
        setAppLogs((current) => (
          current.path === nextLogs.path && current.text === nextLogs.text ? current : nextLogs
        ))
      }
    } catch {
      // The initial load already surfaces Electron API errors; polling stays quiet.
    }
  }

  const appendProxyProgress = (kind: 'check' | 'connect', progress: ProxyChainSetupProgress) => {
    setProxyVaultRuntime((current) => ({
      ...current,
      activeOperation: progress.step === 'done' || progress.status === 'error'
        ? current.activeOperation === kind ? undefined : current.activeOperation
        : current.activeOperation ?? kind,
      ...(kind === 'check'
        ? { chainCheckProgress: [...current.chainCheckProgress, progress].slice(-80) }
        : { chainSetupProgress: [...current.chainSetupProgress, progress].slice(-80) })
    }))
  }

  const runHealthCheck = async (): Promise<string> => {
    try {
      const api = getTradeToolsApi()
      const controlStatus = await api.recording.getControlStatus()
      setBackgroundRecording(controlStatus.enabled)
      if (!controlStatus.enabled) return controlStatus.message
      const status = await api.recording.check()
      setWindowRecorder(status)
      return status.message
    } catch (error) {
      return error instanceof Error ? error.message : 'Не удалось проверить видео'
    }
  }

  const createBuffer = async () => {
    const startedAtMs = Date.now()
    setLocalClipProcessing({
      active: true,
      title: 'Буфер TradeTools',
      message: 'Сохраняем последний встроенный буфер',
      progressPercent: 35,
      startedAtMs
    })
    setClipMessage('Сохраняем последний буфер встроенной записи...')
    try {
      const api = getTradeToolsApi()
      const createdClips = await api.clips.createBuffer()
      const firstClip = createdClips[0]
      setLocalClipProcessing({
        active: true,
        title: firstClip?.title ?? 'Буфер TradeTools',
        message: 'Клип сохранён, обновляем очередь',
        progressPercent: 95,
        startedAtMs
      })
      setClipMessage(createdClips.length > 1
        ? `Буферы сохранены: ${createdClips.length}`
        : `Буфер сохранён: ${firstClip?.title ?? 'готово'}`)
      await loadLocalState()
    } catch (error) {
      setClipMessage(error instanceof Error ? error.message : 'Не удалось сохранить буфер')
    } finally {
      setLocalClipProcessing({
        active: false,
        title: '',
        message: '',
        progressPercent: 0
      })
    }
  }

  const cancelClipRender = async (jobId?: string) => {
    try {
      const api = getTradeToolsApi()
      const result = await api.clips.cancelRender(jobId)
      setClipMessage(result.cancelledCount > 0 ? 'Сохранение отменено' : 'Нет задач для отмены')
      await loadLocalState()
    } catch (error) {
      setClipMessage(error instanceof Error ? error.message : 'Не удалось отменить сохранение')
    }
  }

  const stopBackgroundRecording = async () => {
    try {
      const api = getTradeToolsApi()
      const currentSettings = settings ?? await api.settings.get()
      const controlStatus = await api.recording.setEnabled(false)
      if (controlStatus.enabled) {
        setBackgroundRecording(true)
        setClipMessage(controlStatus.message)
        return
      }
      setWindowRecorder(createStoppedWindowRecorderStatus(currentSettings))
      setClipMessage('Фоновая запись остановлена')
    } catch (error) {
      setBackgroundRecording(true)
      setClipMessage(error instanceof Error ? error.message : 'Не удалось остановить фоновую запись')
    }
  }

  const startBackgroundRecording = async () => {
    try {
      const api = getTradeToolsApi()
      const controlStatus = await api.recording.setEnabled(true)
      setClipMessage(controlStatus.message)
    } catch (error) {
      setClipMessage(error instanceof Error ? error.message : 'Не удалось включить фоновую запись')
    }
  }

  const startFreeRecording = async () => {
    if (!backgroundRecordingEnabledRef.current) {
      setClipMessage('Сначала включите фоновую запись')
      return
    }

    try {
      const status = await getTradeToolsApi().recording.startFree()
      setFreeRecording(status)
      setClipMessage(status.message)
    } catch (error) {
      setClipMessage(error instanceof Error ? error.message : 'Не удалось начать свободную запись')
    }
  }

  const pauseFreeRecording = async () => {
    try {
      const status = await getTradeToolsApi().recording.pauseFree()
      setFreeRecording(status)
      setClipMessage(status.message)
    } catch (error) {
      setClipMessage(error instanceof Error ? error.message : 'Не удалось поставить свободную запись на паузу')
    }
  }

  const resumeFreeRecording = async () => {
    try {
      const status = await getTradeToolsApi().recording.resumeFree()
      setFreeRecording(status)
      setClipMessage(status.message)
    } catch (error) {
      setClipMessage(error instanceof Error ? error.message : 'Не удалось продолжить свободную запись')
    }
  }

  const finishFreeRecording = async () => {
    try {
      setClipMessage('Сохраняем свободную запись...')
      setFreeRecording((current) => current ? { ...current, active: false, paused: false, message: 'Сохраняем свободную запись...' } : current)
      const result = await getTradeToolsApi().recording.finishFree()
      setFreeRecording(await getTradeToolsApi().recording.getFreeStatus())
      setClipMessage(`Свободная запись добавлена в очередь: ${result.fileName}`)
      await loadLocalState()
    } catch (error) {
      setClipMessage(error instanceof Error ? error.message : 'Не удалось сохранить свободную запись')
    }
  }

  const clearQueue = async () => {
    try {
      const result = await getTradeToolsApi().clips.clearQueue()
      setClips([])
      setClipMessage(result.removedCount > 0 ? `Очередь очищена: ${result.removedCount}` : 'Очередь уже пустая')
    } catch (error) {
      setClipMessage(error instanceof Error ? error.message : 'Не удалось очистить очередь')
    }
  }

  const deleteQueueFiles = async () => {
    try {
      const result = await getTradeToolsApi().clips.deleteQueueFiles()
      setClips([])
      setClipMessage(result.removedCount > 0 ? `Удалены файлы очереди: ${result.deletedFileCount}` : 'Очередь уже пустая')
    } catch (error) {
      setClipMessage(error instanceof Error ? error.message : 'Не удалось удалить файлы очереди')
    }
  }

  const openClipFolder = async () => {
    try {
      await getTradeToolsApi().clips.openOutputFolder()
    } catch (error) {
      setClipMessage(error instanceof Error ? error.message : 'Не удалось открыть папку с видео')
    }
  }

  const testNotification = () => getTradeToolsApi().notifications.test()

  const refreshLogs = async () => {
    try {
      const logs = await getTradeToolsApi().logs.get()
      setAppLogs(logs)
      lastLogsRefreshAtRef.current = Date.now()
    } catch (error) {
      setClipMessage(error instanceof Error ? error.message : 'Не удалось прочитать лог')
    }
  }

  const copyLogs = async () => {
    try {
      const logs = await getTradeToolsApi().logs.get()
      setAppLogs(logs)
      lastLogsRefreshAtRef.current = Date.now()
      await getTradeToolsApi().clipboard.writeText(logs.text)
      setClipMessage('Логи скопированы в буфер обмена')
    } catch (error) {
      setClipMessage(error instanceof Error ? error.message : 'Не удалось скопировать лог')
    }
  }

  const showLogFile = async () => {
    try {
      await getTradeToolsApi().logs.showFile()
    } catch (error) {
      setClipMessage(error instanceof Error ? error.message : 'Не удалось открыть файл логов')
    }
  }

  useEffect(() => {
    void loadLocalState()
    let unsubscribeProxyCheck: (() => void) | undefined
    let unsubscribeProxySetup: (() => void) | undefined
    let unsubscribeRecordingEnsure: (() => void) | undefined
    let unsubscribeRecordingControl: (() => void) | undefined
    try {
      const api = getTradeToolsApi()
      unsubscribeProxyCheck = api.proxies.onConfigureChainProgress((progress) => appendProxyProgress('check', progress))
      unsubscribeProxySetup = api.proxies.onSetupChainProgress((progress) => appendProxyProgress('connect', progress))
      unsubscribeRecordingEnsure = api.recording.onEnsureWindowRecording(() => {
        if (!backgroundRecordingEnabledRef.current) return
        void api.settings.get()
          .then((nextSettings) => {
            setSettings(nextSettings)
            setRecordingEnsureKey((current) => current + 1)
          })
          .catch(() => undefined)
      })
      unsubscribeRecordingControl = api.recording.onControlStatus((controlStatus: RecordingControlStatus) => {
        const wasEnabled = backgroundRecordingEnabledRef.current
        setBackgroundRecording(controlStatus.enabled)
        if (controlStatus.enabled && !wasEnabled) setRecordingEnsureKey((current) => current + 1)
        if (controlStatus.lastError || controlStatus.protected) setClipMessage(controlStatus.message)
      })
      void api.recording.getControlStatus().then((controlStatus) => {
        setBackgroundRecording(controlStatus.enabled)
      }).catch(() => undefined)
    } catch {
      // loadLocalState already surfaces Electron API errors.
    }
    const interval = window.setInterval(() => void refreshPendingClips(), dashboardRefreshIntervalMs)
    return () => {
      window.clearInterval(interval)
      unsubscribeProxyCheck?.()
      unsubscribeProxySetup?.()
      unsubscribeRecordingEnsure?.()
      unsubscribeRecordingControl?.()
    }
  }, [])

  const onSettingsSaved = (nextSettings: AppSettings) => {
    setSettings(nextSettings)
    void loadLocalState()
  }

  const activeClipProcessing = localClipProcessing.active
    ? localClipProcessing
    : remoteClipProcessing.active ? remoteClipProcessing : undefined

  return (
    <>
      <TopBar
        activePage={activePage}
        appVersion={appVersion}
        onRunHealthCheck={runHealthCheck}
        onOpenSetupWizard={activePage === 'support' ? undefined : () => setSetupWizardMode(activePage)}
        onTestNotification={testNotification}
      />
      <SetupWizard
        mode={setupWizardMode ?? 'video'}
        open={setupWizardMode !== undefined}
        settings={settings}
        clipMessage={clipMessage}
        onClose={() => setSetupWizardMode(undefined)}
        onSaved={onSettingsSaved}
        onRunHealthCheck={runHealthCheck}
        onCreateTestClip={() => createBuffer()}
      />
      {activePage === 'video' ? (
        <VideoPage
          settings={settings}
          clips={clips}
          clipMessage={clipMessage}
          windowRecorder={windowRecorder}
          freeRecording={freeRecording}
          terminalTrade={terminalTrade}
          backgroundRecordingEnabled={backgroundRecordingEnabled}
          clipProcessing={activeClipProcessing}
          onBackgroundRecordingStart={() => void startBackgroundRecording()}
          onBackgroundRecordingStop={() => void stopBackgroundRecording()}
          onShowRecordingWidget={() => void getTradeToolsApi().app.showRecordingWidget()}
          onCreateBuffer={() => void createBuffer()}
          onCancelClipRender={(jobId) => void cancelClipRender(jobId)}
          onClearQueue={() => void clearQueue()}
          onDeleteQueueFiles={() => void deleteQueueFiles()}
          onOpenClipFolder={() => void openClipFolder()}
          onClipDeleted={(deletedClip) => setClips((current) => current.filter((item) => item.metadataPath !== deletedClip.metadataPath))}
          onClipRenamed={(renamedClip) => setClips((current) => current.map((item) => item.metadataPath === renamedClip.metadataPath ? renamedClip : item))}
          onClipMessage={setClipMessage}
          onFreeRecordingStart={() => void startFreeRecording()}
          onFreeRecordingPause={() => void pauseFreeRecording()}
          onFreeRecordingResume={() => void resumeFreeRecording()}
          onFreeRecordingFinish={() => void finishFreeRecording()}
          onSettingsSaved={onSettingsSaved}
          logs={appLogs}
          onRefreshLogs={() => void refreshLogs()}
          onCopyLogs={() => void copyLogs()}
          onShowLogFile={() => void showLogFile()}
        />
      ) : activePage === 'proxy' ? (
        <ProxyPage
          settings={settings}
          runtimeState={proxyVaultRuntime}
          onRuntimeStateChange={setProxyVaultRuntime}
          onSettingsSaved={onSettingsSaved}
        />
      ) : (
        <SupportDeveloperPage />
      )}
      <WindowRecorderController settings={settings} enabled={backgroundRecordingEnabled} recordingEnsureKey={recordingEnsureKey} onStatusChange={setWindowRecorder} onSettingsChange={setSettings} />
    </>
  )
}
