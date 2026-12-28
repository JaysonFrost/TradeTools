import { AlertTriangle, Download, RefreshCw, RotateCcw } from 'lucide-react'
import type { AppUpdateStatus } from '../../../main/services/updates/appUpdateService'
import { Button } from '../ui/Button'

export type UpdateBannerProps = {
  status?: AppUpdateStatus
  onCheck: () => void
  onDownload: () => void
  onInstall: () => void
}

const visibleStatuses = new Set<AppUpdateStatus['status']>(['checking', 'available', 'downloading', 'downloaded', 'installing', 'error'])

const formatPercent = (percent?: number): string => `${Math.max(0, Math.min(100, percent ?? 0))}%`

export const UpdateBanner = ({ status, onCheck, onDownload, onInstall }: UpdateBannerProps) => {
  if (!status || !visibleStatuses.has(status.status)) return null

  const isDownloading = status.status === 'downloading'
  const isError = status.status === 'error'
  const isReady = status.status === 'downloaded'
  const toneClass = isError
    ? 'border-[var(--warning-border)] bg-[var(--warning-surface)]'
    : isReady
      ? 'border-[var(--success-border)] bg-[var(--success-surface)]'
      : 'border-[var(--info-border)] bg-[var(--info-surface)]'
  const titleClass = isError ? 'text-[var(--warning-text)]' : isReady ? 'text-[var(--success-text)]' : 'text-[var(--info-text)]'

  return (
    <div role="status" aria-live="polite" className={`mb-5 rounded-[var(--radius-panel)] border px-4 py-3 ${toneClass}`}>
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="min-w-0">
          <div className={`flex flex-wrap items-center gap-2 text-sm font-semibold ${titleClass}`}>
            {isError ? <AlertTriangle size={16} strokeWidth={1.8} aria-hidden="true" /> : <RefreshCw size={16} strokeWidth={1.8} aria-hidden="true" />}
            <span>{status.status === 'downloaded' ? 'Обновление готово' : status.status === 'available' ? 'Доступно обновление' : 'Обновления TradeTools'}</span>
          </div>
          <p className="mt-1 break-words text-xs leading-5 text-[var(--text-secondary)]">{status.message}</p>
          {isDownloading && (
            <div
              className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--surface-recessed)]"
              role="progressbar"
              aria-label="Загрузка обновления"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.max(0, Math.min(100, status.percent ?? 0))}
            >
              <div className="h-full rounded-full bg-[var(--success)] transition-[width] duration-200" style={{ width: formatPercent(status.percent) }} />
            </div>
          )}
        </div>
        <div className="flex flex-wrap gap-2 md:justify-end">
          {status.status === 'available' && (
            <Button size="sm" onClick={onDownload}>
              <Download size={15} strokeWidth={1.8} className="mr-1.5" aria-hidden="true" />{status.manualInstall ? 'Открыть релиз' : 'Скачать'}
            </Button>
          )}
          {status.status === 'downloaded' && (
            <Button size="sm" onClick={onInstall}>
              <RotateCcw size={15} strokeWidth={1.8} className="mr-1.5" aria-hidden="true" />Перезапустить
            </Button>
          )}
          {isError && (
            <Button variant="secondary" size="sm" onClick={onCheck}>
              <RefreshCw size={15} strokeWidth={1.8} className="mr-1.5" aria-hidden="true" />Проверить ещё раз
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}
