import { CircleHelp, Clock3, Clapperboard, ExternalLink, FolderOpen, Link2, Monitor, Pin, Power, RefreshCw, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { WindowCaptureSource } from '../../../main/services/recording/windowRecorderService'
import type { AppSettings } from '../../../main/services/settings/settings'
import type { VideoEncoderOption } from '../../../main/services/video/videoEncoderDevices'
import { defaultClipPaddingAfterSeconds, defaultClipPaddingBeforeSeconds, defaultReplayBufferSeconds, longClipAfterExitSeconds, longClipPresetSeconds } from '../../../shared/videoDefaults'
import { getTradeToolsApi } from '../../lib/tradeToolsApi'
import { findAutoRecordedTerminalSources, colibriLocalApiSetupHint } from '../../lib/windowCaptureSources'
import { refreshWindowSourceList } from '../../lib/windowSourceListRefresh'
import { Button } from '../ui/Button'
import { Card } from '../ui/Card'

export type RecordingSettingsPanelProps = {
  settings?: AppSettings
  onSaved: (settings: AppSettings) => void
}

const inputClass = 'mt-1.5 min-h-9 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-recessed)] px-3 py-2 text-sm text-[var(--text)] outline-none transition-colors duration-150 focus:border-[var(--action)]'
const numericInputClass = `${inputClass} mono`
const sectionClass = 'min-w-0 border-t border-[var(--border)] pt-5 first:border-t-0 first:pt-0'
const sectionTitleClass = 'text-sm font-semibold text-[var(--text)]'
const sectionHintClass = 'mt-1 text-xs leading-5 text-[var(--text-muted)]'
const checkCardClass = 'flex min-w-0 cursor-pointer items-start gap-3 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-recessed)] p-3 text-sm leading-5 text-[var(--text-secondary)] transition-colors duration-150 hover:border-[var(--border-strong)]'
const fieldLabelClass = 'block text-xs font-medium text-[var(--text-secondary)]'
const segmentSecondsHint = 'Длительность одного фрагмента сжатого видео в памяти. Обычно 2с.'
const replayBufferSecondsHint = 'Сколько секунд видео TradeTools держит до входа. Это должно быть не меньше поля «Секунд до входа».'

const isDraftInput = (element: EventTarget | null): element is HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement => (
  element instanceof HTMLInputElement || element instanceof HTMLSelectElement || element instanceof HTMLTextAreaElement
)

const numberOrUndefined = (value: string): number | undefined => {
  const trimmed = value.trim()
  if (!trimmed) return undefined

  const numericValue = Number(trimmed)
  return Number.isFinite(numericValue) ? numericValue : undefined
}

const normalizeVideoEncoderValue = (value: string): AppSettings['recording']['videoEncoder'] => {
  if (value === 'cpu' || value === 'gpu' || value === 'nvidia' || value === 'amd' || value === 'intel') return value
  return /^gpu:(nvidia|amd|intel):\d+$/.test(value) ? value as AppSettings['recording']['videoEncoder'] : 'gpu'
}

const FieldHint = ({ text }: { text: string }) => (
  <span className="ml-1 inline-flex align-middle text-[var(--text-muted)] transition-colors duration-150 hover:text-[var(--text)]" title={text}>
    <CircleHelp size={13} />
  </span>
)

const toCaptureTarget = (source: WindowCaptureSource): AppSettings['recording']['captureTargets'][number] => ({
  id: source.id,
  name: source.name,
  type: source.type,
  ...(source.processId ? { processId: source.processId } : {}),
  ...(source.displayId ? { displayId: source.displayId } : {})
})

const sourceMatchesCaptureTarget = (source: WindowCaptureSource, target: AppSettings['recording']['captureTargets'][number]): boolean => (
  source.type === target.type && (
    source.id === target.id ||
    source.name === target.name ||
    (source.type === 'screen' && Boolean(source.displayId) && source.displayId === target.displayId)
  )
)

export const RecordingSettingsPanel = ({ settings, onSaved }: RecordingSettingsPanelProps) => {
  const [sourceType, setSourceType] = useState<AppSettings['recording']['sourceType']>('window')
  const [windowSourceId, setWindowSourceId] = useState('')
  const [windowSourceName, setWindowSourceName] = useState('')
  const [captureTargets, setCaptureTargets] = useState<AppSettings['recording']['captureTargets']>([])
  const [saveTradeDisplayOnly, setSaveTradeDisplayOnly] = useState(false)
  const [videoEncoder, setVideoEncoder] = useState<AppSettings['recording']['videoEncoder']>('gpu')
  const [resolutionPreset, setResolutionPreset] = useState<AppSettings['recording']['resolutionPreset']>('1440p')
  const [frameRate, setFrameRate] = useState('30')
  const [segmentSeconds, setSegmentSeconds] = useState('2')
  const [memoryLimitMiB, setMemoryLimitMiB] = useState('512')
  const [systemAudioEnabled, setSystemAudioEnabled] = useState(false)
  const [microphoneEnabled, setMicrophoneEnabled] = useState(false)
  const [launchAtLogin, setLaunchAtLogin] = useState(false)
  const [alwaysOnTop, setAlwaysOnTop] = useState(false)
  const [clipSuccessNotificationsEnabled, setClipSuccessNotificationsEnabled] = useState(true)
  const [windowSources, setWindowSources] = useState<WindowCaptureSource[]>([])
  const [videoEncoderOptions, setVideoEncoderOptions] = useState<VideoEncoderOption[]>([])
  const [loadingSources, setLoadingSources] = useState(false)
  const [paddingBefore, setPaddingBefore] = useState(String(defaultClipPaddingBeforeSeconds))
  const [paddingAfter, setPaddingAfter] = useState(String(defaultClipPaddingAfterSeconds))
  const [replayBufferSeconds, setReplayBufferSeconds] = useState(String(defaultReplayBufferSeconds))
  const [outputDir, setOutputDir] = useState('')
  const [tmmApiKey, setTmmApiKey] = useState('')
  const [tmmApiKeyConfigured, setTmmApiKeyConfigured] = useState(false)
  const [savingTmmApiKey, setSavingTmmApiKey] = useState(false)
  const [saving, setSaving] = useState(false)
  const [clearingCache, setClearingCache] = useState(false)
  const [message, setMessage] = useState('')
  const [editingDraft, setEditingDraft] = useState(false)
  const hydratedSettingsRef = useRef(false)
  const lastSavedSnapshotRef = useRef('')
  const skipNextAutosaveRef = useRef(false)

  const buildSettingsSnapshot = (): string => JSON.stringify({
    sourceType,
    windowSourceId,
    windowSourceName,
    captureTargets,
    saveTradeDisplayOnly,
    videoEncoder,
    resolutionPreset,
    frameRate,
    segmentSeconds,
    memoryLimitMiB,
    systemAudioEnabled,
    microphoneEnabled,
    launchAtLogin,
    alwaysOnTop,
    clipSuccessNotificationsEnabled,
    paddingBefore,
    paddingAfter,
    replayBufferSeconds,
    outputDir
  })

  const buildSettingsSnapshotFromSettings = (nextSettings: AppSettings): string => JSON.stringify({
    sourceType: nextSettings.recording.sourceType,
    windowSourceId: nextSettings.recording.windowSourceId,
    windowSourceName: nextSettings.recording.windowSourceName,
    captureTargets: nextSettings.recording.captureTargets,
    saveTradeDisplayOnly: nextSettings.recording.saveTradeDisplayOnly,
    videoEncoder: nextSettings.recording.videoEncoder,
    resolutionPreset: nextSettings.recording.resolutionPreset,
    frameRate: String(nextSettings.recording.frameRate),
    segmentSeconds: String(nextSettings.recording.segmentSeconds),
    memoryLimitMiB: String(nextSettings.recording.memoryLimitMiB),
    systemAudioEnabled: nextSettings.recording.systemAudioEnabled,
    microphoneEnabled: nextSettings.recording.microphoneEnabled,
    launchAtLogin: nextSettings.system.launchAtLogin,
    alwaysOnTop: nextSettings.system.alwaysOnTop,
    clipSuccessNotificationsEnabled: nextSettings.system.clipSuccessNotificationsEnabled,
    paddingBefore: String(nextSettings.clip.paddingBeforeSeconds),
    paddingAfter: String(nextSettings.clip.paddingAfterSeconds),
    replayBufferSeconds: String(nextSettings.clip.replayBufferSeconds),
    outputDir: nextSettings.clip.outputDir
  })

  useEffect(() => {
    if (!settings) return
    if (editingDraft && hydratedSettingsRef.current) return

    skipNextAutosaveRef.current = true
    setSourceType(settings.recording.sourceType)
    setWindowSourceId(settings.recording.windowSourceId)
    setWindowSourceName(settings.recording.windowSourceName)
    setCaptureTargets(settings.recording.captureTargets)
    setSaveTradeDisplayOnly(settings.recording.saveTradeDisplayOnly)
    setVideoEncoder(settings.recording.videoEncoder)
    setResolutionPreset(settings.recording.resolutionPreset)
    setFrameRate(String(settings.recording.frameRate))
    setSegmentSeconds(String(settings.recording.segmentSeconds))
    setMemoryLimitMiB(String(settings.recording.memoryLimitMiB))
    setSystemAudioEnabled(settings.recording.systemAudioEnabled)
    setMicrophoneEnabled(settings.recording.microphoneEnabled)
    setLaunchAtLogin(settings.system.launchAtLogin)
    setAlwaysOnTop(settings.system.alwaysOnTop)
    setClipSuccessNotificationsEnabled(settings.system.clipSuccessNotificationsEnabled)
    setPaddingBefore(String(settings.clip.paddingBeforeSeconds))
    setPaddingAfter(String(settings.clip.paddingAfterSeconds))
    setReplayBufferSeconds(String(settings.clip.replayBufferSeconds))
    setOutputDir(settings.clip.outputDir)
    lastSavedSnapshotRef.current = buildSettingsSnapshotFromSettings(settings)
    hydratedSettingsRef.current = true
  }, [settings, editingDraft])

  const refreshWindowSources = async (options: { announce?: boolean } = {}) => {
    const announce = options.announce !== false
    setLoadingSources(true)
    if (announce) setMessage('')
    try {
      const sources = await refreshWindowSourceList(
        () => getTradeToolsApi().recording.listWindowSources(announce),
        setWindowSources
      )
      if (announce) setMessage(sources.length > 0 ? 'Список окон обновлён' : 'Окна для записи не найдены')
    } catch (error) {
      if (announce) setMessage(error instanceof Error ? error.message : 'Не удалось получить список окон')
    } finally {
      setLoadingSources(false)
    }
  }

  useEffect(() => {
    void refreshWindowSources({ announce: false })
  }, [sourceType])

  useEffect(() => {
    void getTradeToolsApi().recording.listVideoEncoders()
      .then(setVideoEncoderOptions)
      .catch(() => setVideoEncoderOptions([{ id: 'gpu', label: 'Видеокарта (авто)', kind: 'gpu' }, { id: 'cpu', label: 'Процессор', kind: 'cpu' }]))
  }, [])

  useEffect(() => {
    void getTradeToolsApi().tmm.getStatus()
      .then((status) => setTmmApiKeyConfigured(status.apiKeyConfigured))
      .catch(() => setTmmApiKeyConfigured(false))
  }, [])

  useEffect(() => {
    if (videoEncoderOptions.length === 0 || videoEncoderOptions.some((option) => option.id === videoEncoder)) return

    setVideoEncoder(videoEncoderOptions[0]?.id ?? 'cpu')
  }, [videoEncoderOptions, videoEncoder])

  const windowOptions = findAutoRecordedTerminalSources(windowSources)
  const screenSources = windowSources.filter((source) => source.type === 'screen')
  const isCaptureTargetSelected = (source: WindowCaptureSource): boolean => captureTargets.some((target) => sourceMatchesCaptureTarget(source, target))

  const toggleScreenCaptureTarget = (source: WindowCaptureSource, checked: boolean) => {
    const target = toCaptureTarget(source)
    setCaptureTargets((current) => (
      checked
        ? [...current.filter((candidate) => !sourceMatchesCaptureTarget(source, candidate)), target]
        : current.filter((candidate) => !sourceMatchesCaptureTarget(source, candidate))
    ))
  }

  const saveCurrentSettings = async (snapshot = buildSettingsSnapshot()) => {
    setSaving(true)
    try {
      const api = getTradeToolsApi()
      const selectedSource = sourceType === 'window'
        ? windowOptions.find((source) => source.id === windowSourceId) ?? windowOptions[0]
        : windowSources.find((source) => source.id === windowSourceId)
      const parsedPaddingBeforeSeconds = Number(paddingBefore)
      const parsedReplayBufferSeconds = Number(replayBufferSeconds)
      const paddingBeforeSeconds = Number.isFinite(parsedPaddingBeforeSeconds) ? parsedPaddingBeforeSeconds : 0
      const selectedCaptureTarget = selectedSource ? toCaptureTarget(selectedSource) : undefined
      const savedScreenCaptureTargets = settings?.recording.sourceType === 'screen'
        ? settings.recording.captureTargets.filter((target) => target.type === 'screen')
        : []
      const screenCaptureTargets = captureTargets.filter((target) => target.type === 'screen')
      const nextCaptureTargets = sourceType === 'screen'
        ? (screenCaptureTargets.length > 0 ? screenCaptureTargets : savedScreenCaptureTargets)
            .map((target) => {
              const source = windowSources.find((source) => sourceMatchesCaptureTarget(source, target))
              return source ? toCaptureTarget(source) : target
            })
        : selectedCaptureTarget ? [selectedCaptureTarget] : []
      const firstCaptureTarget = nextCaptureTargets[0]
      const saveTargetId = sourceType === 'screen'
        ? firstCaptureTarget?.id ?? ''
        : selectedCaptureTarget?.id ?? nextCaptureTargets[0]?.id ?? ''
      const replayBufferSecondsValue = Math.max(Number.isFinite(parsedReplayBufferSeconds) ? parsedReplayBufferSeconds : 0, paddingBeforeSeconds)
      const updated = await api.settings.update({
        recording: {
          mode: 'window',
          sourceType,
          windowSourceId: sourceType === 'screen' ? firstCaptureTarget?.id ?? '' : selectedSource?.id ?? '',
          windowSourceName: sourceType === 'screen' ? firstCaptureTarget?.name ?? '' : selectedSource?.name ?? '',
          captureTargets: nextCaptureTargets,
          saveTargetMode: sourceType === 'screen' ? 'all' : 'selected',
          saveTargetId,
          saveTradeDisplayOnly,
          videoEncoder,
          resolutionPreset,
          frameRate: numberOrUndefined(frameRate),
          segmentSeconds: numberOrUndefined(segmentSeconds),
          memoryLimitMiB: numberOrUndefined(memoryLimitMiB),
          systemAudioEnabled,
          microphoneEnabled
        },
        clip: {
          paddingBeforeSeconds: numberOrUndefined(paddingBefore),
          paddingAfterSeconds: numberOrUndefined(paddingAfter),
          replayBufferSeconds: replayBufferSecondsValue,
          outputDir
        },
        system: {
          launchAtLogin,
          alwaysOnTop,
          clipSuccessNotificationsEnabled
        }
      })
      onSaved(updated)
      lastSavedSnapshotRef.current = snapshot
      setMessage('Настройки применены')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Не удалось сохранить настройки')
    } finally {
      setSaving(false)
    }
  }

  useEffect(() => {
    if (!settings || !hydratedSettingsRef.current) return
    if (skipNextAutosaveRef.current) {
      skipNextAutosaveRef.current = false
      return
    }

    const snapshot = buildSettingsSnapshot()
    if (snapshot === lastSavedSnapshotRef.current) return

    const timeout = window.setTimeout(() => {
      void saveCurrentSettings(snapshot)
    }, 500)
    return () => window.clearTimeout(timeout)
  }, [
    sourceType,
    windowSourceId,
    windowSourceName,
    captureTargets,
    saveTradeDisplayOnly,
    videoEncoder,
    resolutionPreset,
    frameRate,
    segmentSeconds,
    memoryLimitMiB,
    systemAudioEnabled,
    microphoneEnabled,
    launchAtLogin,
    alwaysOnTop,
    clipSuccessNotificationsEnabled,
    paddingBefore,
    paddingAfter,
    replayBufferSeconds,
    outputDir,
    settings
  ])

  const applyDefaultClipPreset = () => {
    setPaddingBefore(String(defaultClipPaddingBeforeSeconds))
    setPaddingAfter(String(defaultClipPaddingAfterSeconds))
    setReplayBufferSeconds(String(defaultReplayBufferSeconds))
    setMessage('Дефолтный пресет включён: 2с до входа, 2с после выхода, буфер 60с.')
  }

  const applyLongClipPreset = () => {
    const beforeSeconds = String(longClipPresetSeconds)
    const afterSeconds = String(longClipAfterExitSeconds)
    setPaddingBefore(beforeSeconds)
    setPaddingAfter(afterSeconds)
    setReplayBufferSeconds(beforeSeconds)
    setMessage('Пресет включён: 10 минут до входа и 2 минуты после выхода. Клип появится примерно через 2 минуты после выхода.')
  }

  const selectDirectory = async (currentPath: string, setValue: (value: string) => void) => {
    try {
      const api = getTradeToolsApi()
      const selectedPath = await api.dialog.selectDirectory(currentPath.trim() || undefined)
      if (!selectedPath) return
      setValue(selectedPath)
      setMessage('Папка выбрана, настройки применяются')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Не удалось открыть выбор папки')
    }
  }

  const clearVideoCache = async () => {
    if (!window.confirm('Удалить временные записи кэша? Итоговые клипы в папке клипов не будут затронуты.')) return

    setClearingCache(true)
    try {
      const result = await getTradeToolsApi().recording.clearCache()
      setMessage(result.legacyCacheRemoved
        ? 'Кэш видео очищен, включая старые записи после обновления. Итоговые клипы сохранены.'
        : 'Кэш видео очищен. Итоговые клипы сохранены.')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Не удалось очистить кэш видео')
    } finally {
      setClearingCache(false)
    }
  }

  const saveTmmApiKey = async () => {
    const value = tmmApiKey.trim()
    if (!value) {
      setMessage('Укажите API-ключ TMM')
      return
    }

    setSavingTmmApiKey(true)
    try {
      const status = await getTradeToolsApi().tmm.saveApiKey(value)
      setTmmApiKeyConfigured(status.apiKeyConfigured)
      setTmmApiKey('')
      if (settings) onSaved(settings)
      setMessage(status.sync
        ? `TMM подключён. Найдено ссылок: ${status.sync.matchedCount} из ${status.sync.checkedCount}. Новые клипы будут связываться сразу.`
        : 'TMM подключён. Перезапустите TradeTools один раз, чтобы запустить синхронизацию сохранённым ключом.')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Не удалось сохранить API-ключ TMM')
    } finally {
      setSavingTmmApiKey(false)
    }
  }

  const clearTmmApiKey = async () => {
    setSavingTmmApiKey(true)
    try {
      const status = await getTradeToolsApi().tmm.clearApiKey()
      setTmmApiKeyConfigured(status.apiKeyConfigured)
      setTmmApiKey('')
      setMessage('Подключение TMM отключено')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Не удалось отключить TMM')
    } finally {
      setSavingTmmApiKey(false)
    }
  }

  return (
    <Card
      onFocusCapture={(event) => {
        if (isDraftInput(event.target)) setEditingDraft(true)
      }}
      onBlurCapture={(event) => {
        const nextTarget = event.relatedTarget
        if (isDraftInput(nextTarget) && event.currentTarget.contains(nextTarget)) return
        setEditingDraft(false)
        void saveCurrentSettings()
      }}
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="m-0 text-lg font-semibold tracking-[-0.015em] text-[var(--text)]">Настройки записи</h2>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">Источник, буфер, качество, звук, уведомления и папки клипов.</p>
        </div>
        {saving && (
          <span className="rounded-[var(--radius-badge)] border border-[var(--warning-border)] bg-[var(--warning-surface)] px-2.5 py-1 text-xs font-medium text-[var(--warning-text)]" role="status">
            Применяем...
          </span>
        )}
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <section className={sectionClass}>
          <div className={sectionTitleClass}>Источник записи</div>
          <p className={sectionHintClass}>Окна поддержанных терминалов подключаются автоматически. Для записи мониторов выбор остаётся ручным.</p>
          <details className="mt-2 text-xs leading-5 text-[var(--text-muted)]">
            <summary className="cursor-pointer font-medium text-[var(--info-text)]">Настройка доступа к Colibri</summary>
            <p className="mt-1">{colibriLocalApiSetupHint}</p>
          </details>
          <div className="mt-3 inline-flex items-center rounded-[var(--radius-badge)] border border-[var(--info-border)] bg-[var(--info-surface)] px-2.5 py-1 text-xs font-medium text-[var(--info-text)]">
            <Monitor size={14} className="mr-1.5" />Встроенная запись
          </div>

          <div className="mt-4 space-y-4">
            <div className="flex gap-5 border-b border-[var(--border)]" role="tablist" aria-label="Тип источника записи">
              <button
                className={`-mb-px cursor-pointer border-b-2 px-1 pb-2 text-sm font-medium transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--action)] ${sourceType === 'window' ? 'border-[var(--action)] text-[var(--text)]' : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text)]'}`}
                onClick={() => {
                  setSourceType('window')
                  setWindowSourceId('')
                  setWindowSourceName('')
                  setCaptureTargets([])
                }}
                aria-pressed={sourceType === 'window'}
                type="button"
              >
                Окно терминала
              </button>
              <button
                className={`-mb-px cursor-pointer border-b-2 px-1 pb-2 text-sm font-medium transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--action)] ${sourceType === 'screen' ? 'border-[var(--action)] text-[var(--text)]' : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text)]'}`}
                onClick={() => {
                  setSourceType('screen')
                  setWindowSourceId('')
                  setWindowSourceName('')
                  setCaptureTargets([])
                }}
                aria-pressed={sourceType === 'screen'}
                type="button"
              >
                Мониторы
              </button>
            </div>

            {sourceType === 'window' ? (
              <div>
                <div className={fieldLabelClass}>Терминалы для автозаписи</div>
                <p className={sectionHintClass}>TradeTools пишет все найденные окна Vataga, TigerTrade, LootX, MetaScalp и Colibri. Выбирать одно окно не нужно.</p>
                <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                  <div className={`${inputClass.replace('mt-1.5 ', '')} flex min-w-0 flex-1 flex-wrap items-center gap-1.5`} aria-label="Найденные терминалы">
                    {windowOptions.length > 0
                      ? windowOptions.map((source) => <span key={source.id} className="rounded-[var(--radius-badge)] border border-[var(--info-border)] bg-[var(--info-surface)] px-2 py-0.5 text-xs text-[var(--info-text)]">{source.name}</span>)
                      : <span className="text-sm text-[var(--text-muted)]">Поддержанные терминалы пока не найдены</span>}
                  </div>
                  <Button variant="secondary" onClick={() => void refreshWindowSources({ announce: true })} disabled={loadingSources}>
                    <RefreshCw size={15} className="mr-2" />{loadingSources ? 'Обновляем...' : 'Обновить'}
                  </Button>
                </div>
              </div>
            ) : (
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className={fieldLabelClass}>Мониторы для записи</div>
                    <p className={sectionHintClass}>Выбранные мониторы записываются параллельно. Для сделки можно сохранять все или только монитор её терминала.</p>
                  </div>
                  <Button variant="secondary" onClick={() => void refreshWindowSources({ announce: true })} disabled={loadingSources}>
                    <RefreshCw size={15} className="mr-2" />{loadingSources ? 'Обновляем...' : 'Обновить'}
                  </Button>
                </div>
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {screenSources.map((source) => (
                    <label key={source.id} className={checkCardClass}>
                      <input
                        type="checkbox"
                        className="mt-1 h-4 w-4 shrink-0"
                        checked={isCaptureTargetSelected(source)}
                        onChange={(event) => toggleScreenCaptureTarget(source, event.target.checked)}
                      />
                      <span>
                        <span className="block font-medium text-[var(--text)]">{source.name}</span>
                        <span className="mt-0.5 block text-xs text-[var(--text-muted)]">Сохранять сделки с этого монитора</span>
                      </span>
                    </label>
                  ))}
                  {screenSources.length === 0 && <span className="text-sm text-[var(--text-muted)]">Экраны не найдены</span>}
                </div>
                <label className={`${checkCardClass} mt-3`}>
                  <input
                    type="checkbox"
                    className="mt-1 h-4 w-4 shrink-0"
                    checked={saveTradeDisplayOnly}
                    onChange={(event) => setSaveTradeDisplayOnly(event.target.checked)}
                  />
                  <span>
                    <span className="block font-medium text-[var(--text)]">Только монитор сделки</span>
                    <span className="mt-0.5 block text-xs text-[var(--text-muted)]">Не добавлять видео с остальных мониторов. Если экран терминала не выбран или не определён, клип не создаётся.</span>
                  </span>
                </label>
              </div>
            )}
          </div>
        </section>

        <section className={sectionClass}>
          <div className={sectionTitleClass}>Пресеты и длительность</div>
          <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
            <button
              className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-recessed)] p-3.5 text-left transition-colors duration-150 hover:border-[var(--border-strong)] hover:bg-[var(--surface-elevated)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--action)]"
              onClick={applyDefaultClipPreset}
              type="button"
            >
              <span className="flex items-center gap-2 text-sm font-medium text-[var(--text)]"><Clock3 size={15} className="text-[var(--text-secondary)]" />Пресет 2с до / 2с после</span>
              <span className="mt-1 block text-xs text-[var(--text-secondary)]">буфер 60с</span>
            </button>
            <button
              className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-recessed)] p-3.5 text-left transition-colors duration-150 hover:border-[var(--border-strong)] hover:bg-[var(--surface-elevated)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--action)]"
              onClick={applyLongClipPreset}
              type="button"
            >
              <span className="flex items-center gap-2 text-sm font-medium text-[var(--text)]"><Clock3 size={15} className="text-[var(--warning-text)]" />Пресет 10 минут до / 2 минуты после</span>
              <span className="mt-1 block text-xs text-[var(--warning-text)]">Тяжёлый режим</span>
            </button>
          </div>
          <p className={sectionHintClass}>Длинный пресет хранит большой локальный буфер и завершает клип только после записи времени после выхода.</p>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <label className={fieldLabelClass}>
              Секунд до входа
              <input className={numericInputClass} value={paddingBefore} onChange={(event) => setPaddingBefore(event.target.value)} inputMode="numeric" />
            </label>
            <label className={fieldLabelClass}>
              Секунд после выхода
              <input className={numericInputClass} value={paddingAfter} onChange={(event) => setPaddingAfter(event.target.value)} inputMode="numeric" />
            </label>
            <label className={fieldLabelClass}>
              <span>Буфер до входа, сек<FieldHint text={replayBufferSecondsHint} /></span>
              <input className={numericInputClass} value={replayBufferSeconds} onChange={(event) => setReplayBufferSeconds(event.target.value)} inputMode="numeric" />
            </label>
          </div>
        </section>

        <section className={`${sectionClass} xl:col-span-2`}>
          <div className={sectionTitleClass}>Параметры видео</div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <label className={fieldLabelClass}>
              Кодирование
              <select
                className={inputClass}
                value={videoEncoder}
                onChange={(event) => setVideoEncoder(normalizeVideoEncoderValue(event.target.value))}
              >
                {videoEncoderOptions.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
              </select>
            </label>
            <label className={fieldLabelClass}>
              Разрешение
              <select
                className={inputClass}
                value={resolutionPreset}
                onChange={(event) => {
                  const value = event.target.value
                  setResolutionPreset(value === 'native' || value === '1080p' ? value : '1440p')
                }}
              >
                <option value="1440p">Оптимально 1440p</option>
                <option value="native">Нативное 1:1, высокое качество</option>
                <option value="1080p">Лёгкое 1080p</option>
              </select>
            </label>
            <label className={fieldLabelClass}>
              FPS записи
              <input className={numericInputClass} value={frameRate} onChange={(event) => setFrameRate(event.target.value)} inputMode="numeric" />
            </label>
            <label className={fieldLabelClass}>
              <span>Интервал буфера, сек<FieldHint text={segmentSecondsHint} /></span>
              <input className={numericInputClass} value={segmentSeconds} onChange={(event) => setSegmentSeconds(event.target.value)} inputMode="numeric" />
            </label>
            <label className={fieldLabelClass}>
              <span>Память буфера, МиБ<FieldHint text="Общий лимит сжатого видео для всех источников. Старые фрагменты удаляются; видео активной сделки при необходимости переносится на диск." /></span>
              <input className={numericInputClass} value={memoryLimitMiB} onChange={(event) => setMemoryLimitMiB(event.target.value)} inputMode="numeric" />
            </label>
          </div>
        </section>

        <section className={sectionClass}>
          <div className={sectionTitleClass}>Звук записи</div>
          <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
            <label className={checkCardClass}>
              <input
                type="checkbox"
                className="mt-1 h-4 w-4 shrink-0"
                checked={systemAudioEnabled}
                onChange={(event) => setSystemAudioEnabled(event.target.checked)}
              />
              <span>
                <span className="block font-medium text-[var(--text)]">Звук с ПК</span>
                <span className="mt-0.5 block text-xs text-[var(--text-muted)]">Добавлять системный звук в запись.</span>
              </span>
            </label>
            <label className={checkCardClass}>
              <input
                type="checkbox"
                className="mt-1 h-4 w-4 shrink-0"
                checked={microphoneEnabled}
                onChange={(event) => setMicrophoneEnabled(event.target.checked)}
              />
              <span>
                <span className="block font-medium text-[var(--text)]">Микрофон</span>
                <span className="mt-0.5 block text-xs text-[var(--text-muted)]">Добавлять голос с микрофона.</span>
              </span>
            </label>
          </div>
        </section>

        <section className={sectionClass}>
          <div className={sectionTitleClass}>Поведение приложения</div>
          <div className="mt-3 grid gap-2.5 sm:grid-cols-3">
            <label className={checkCardClass}>
              <input className="mt-1 h-4 w-4 shrink-0" checked={launchAtLogin} onChange={(event) => setLaunchAtLogin(event.target.checked)} type="checkbox" />
              <span className="min-w-0">
                <span className="flex items-center gap-2 font-medium text-[var(--text)]"><Power className="text-[var(--text-muted)]" size={15} />Автозапуск</span>
                <span className="mt-0.5 block text-xs text-[var(--text-muted)]">Стартовать вместе с Windows.</span>
              </span>
            </label>
            <label className={checkCardClass}>
              <input className="mt-1 h-4 w-4 shrink-0" checked={alwaysOnTop} onChange={(event) => setAlwaysOnTop(event.target.checked)} type="checkbox" />
              <span className="min-w-0">
                <span className="flex items-center gap-2 font-medium text-[var(--text)]"><Pin className="text-[var(--text-muted)]" size={15} />Поверх окон</span>
                <span className="mt-0.5 block text-xs text-[var(--text-muted)]">Держать TradeTools выше других окон.</span>
              </span>
            </label>
            <label className={checkCardClass}>
              <input className="mt-1 h-4 w-4 shrink-0" checked={clipSuccessNotificationsEnabled} onChange={(event) => setClipSuccessNotificationsEnabled(event.target.checked)} type="checkbox" />
              <span className="min-w-0">
                <span className="flex items-center gap-2 font-medium text-[var(--text)]"><Clapperboard className="text-[var(--text-muted)]" size={15} />Готовая запись сделки</span>
                <span className="mt-0.5 block text-xs text-[var(--text-muted)]">Показывать системное уведомление после сохранения клипа.</span>
              </span>
            </label>
          </div>
        </section>

        <section className={sectionClass}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className={sectionTitleClass}>TraderMake.Money</div>
            <Button
              variant="ghost"
              size="sm"
              className="min-h-7 px-2 text-xs"
              onClick={() => void getTradeToolsApi().links.openExternal('https://tradermake.money/app2/settings?modal=apiIntegrations')}
            >
              <ExternalLink size={13} className="mr-1.5" />Создать API-ключ TMM
            </Button>
          </div>
          <p className={sectionHintClass}>TradeTools подбирает ближайшую запись дневника с тем же тикером. Время входа и выхода может отличаться до 30 минут, затем ссылка сохраняется внутри клипа.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <input
              className={`${numericInputClass.replace('mt-1.5 ', '')} min-w-[240px] flex-1`}
              value={tmmApiKey}
              onChange={(event) => setTmmApiKey(event.target.value)}
              type="password"
              placeholder={tmmApiKeyConfigured ? 'API-ключ сохранён в Windows' : 'API-ключ TMM'}
            />
            <Button variant="secondary" onClick={() => void saveTmmApiKey()} disabled={savingTmmApiKey}>
              <Link2 size={15} className="mr-2" />{savingTmmApiKey ? 'Сохраняем...' : tmmApiKeyConfigured ? 'Заменить ключ' : 'Подключить TMM'}
            </Button>
            {tmmApiKeyConfigured && <Button variant="ghost" onClick={() => void clearTmmApiKey()} disabled={savingTmmApiKey}>Отключить</Button>}
          </div>
        </section>

        <section className={`${sectionClass} xl:col-span-2`}>
          <div className={sectionTitleClass}>Папки</div>
          <div className="mt-3">
            <div className={fieldLabelClass}>Папка клипов</div>
            <div className="mt-1.5 flex flex-col gap-2 sm:flex-row">
              <input className={`${numericInputClass.replace('mt-1.5 ', '')} min-w-0 flex-1`} value={outputDir} onChange={(event) => setOutputDir(event.target.value)} />
              <Button variant="secondary" onClick={() => void selectDirectory(outputDir, setOutputDir)}><FolderOpen size={15} className="mr-2" />Выбрать</Button>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <Button variant="ghost" size="sm" onClick={() => void clearVideoCache()} disabled={saving || clearingCache}>
              <Trash2 size={14} className="mr-1.5" />{clearingCache ? 'Очищаем...' : 'Очистить кэш видео'}
            </Button>
            <span className="text-xs text-[var(--text-muted)]">Удаляются только временные записи, итоговые клипы остаются.</span>
          </div>
          <p className={sectionHintClass}>Если захват окна замирает на Windows, выберите мониторы. На macOS может потребоваться разрешение записи экрана.</p>
        </section>
      </div>

      {message && (
        <p className="mt-5 rounded-[var(--radius-control)] border border-[var(--success-border)] bg-[var(--success-surface)] px-3 py-2 text-sm text-[var(--success-text)]" role="status">
          {message}
        </p>
      )}
    </Card>
  )
}
