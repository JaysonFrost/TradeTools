import { Check, Copy, ExternalLink, FolderOpen, ListX, Pencil, Play, Trash2, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { ClipQueueItem } from '../../../main/services/trades/tradeClipPipeline'
import { getTradeToolsApi } from '../../lib/tradeToolsApi'
import { Button } from '../ui/Button'

export type ClipCardProps = {
  clip: ClipQueueItem
  selected?: boolean
  onSelectedChange?: (selected: boolean) => void
  onDeleted?: (clip: ClipQueueItem) => void
  onRenamed?: (clip: ClipQueueItem) => void
}

const formatDuration = (seconds: number): string => {
  const minutes = Math.floor(seconds / 60)
  const rest = Math.round(seconds % 60)
  return minutes > 0 ? `${minutes}м ${rest}с` : `${rest}с`
}

export const ClipCard = ({ clip, selected = false, onSelectedChange, onDeleted, onRenamed }: ClipCardProps) => {
  const [previewing, setPreviewing] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [deletingFile, setDeletingFile] = useState(false)
  const [renaming, setRenaming] = useState(false)
  const [editingFileName, setEditingFileName] = useState(false)
  const [fileNameInput, setFileNameInput] = useState(clip.fileName)
  const [previewMessage, setPreviewMessage] = useState('')
  const [deleteMessage, setDeleteMessage] = useState('')
  const [manualMessage, setManualMessage] = useState('')

  useEffect(() => {
    setFileNameInput(clip.fileName)
  }, [clip.fileName])

  const openPreview = async () => {
    setPreviewing(true)
    setPreviewMessage('')
    try {
      await getTradeToolsApi().clips.openPreview(clip.videoPath)
    } catch (error) {
      setPreviewMessage(error instanceof Error ? error.message : 'Не удалось открыть предпросмотр')
    } finally {
      setPreviewing(false)
    }
  }

  const deleteFromQueue = async () => {
    setDeleting(true)
    setDeleteMessage('')
    try {
      await getTradeToolsApi().clips.deleteFromQueue(clip.metadataPath)
      onDeleted?.(clip)
    } catch (error) {
      setDeleteMessage(error instanceof Error ? error.message : 'Не удалось убрать клип из очереди')
    } finally {
      setDeleting(false)
    }
  }

  const deleteFile = async () => {
    setDeletingFile(true)
    setDeleteMessage('')
    try {
      await getTradeToolsApi().clips.deleteFile(clip.metadataPath)
      onDeleted?.(clip)
    } catch (error) {
      setDeleteMessage(error instanceof Error ? error.message : 'Не удалось удалить файл клипа')
    } finally {
      setDeletingFile(false)
    }
  }

  const showInFolder = async () => {
    setManualMessage('')
    try {
      await getTradeToolsApi().clips.showInFolder(clip.videoPath)
      setManualMessage('Файл клипа открыт в папке')
    } catch (error) {
      setManualMessage(error instanceof Error ? error.message : 'Не удалось открыть файл клипа')
    }
  }

  const openTmmTrade = async () => {
    if (!clip.tmmTradeUrl) return
    setManualMessage('')
    try {
      await getTradeToolsApi().links.openExternal(clip.tmmTradeUrl)
    } catch (error) {
      setManualMessage(error instanceof Error ? error.message : 'Не удалось открыть сделку в TMM')
    }
  }

  const startRename = () => {
    setFileNameInput(clip.fileName)
    setManualMessage('')
    setEditingFileName(true)
  }

  const cancelRename = () => {
    setFileNameInput(clip.fileName)
    setEditingFileName(false)
  }

  const saveFileName = async () => {
    setRenaming(true)
    setManualMessage('')
    try {
      const result = await getTradeToolsApi().clips.renameFile({
        metadataPath: clip.metadataPath,
        fileName: fileNameInput
      })
      onRenamed?.(result.clip)
      setEditingFileName(false)
      setManualMessage('Имя файла обновлено')
    } catch (error) {
      setManualMessage(error instanceof Error ? error.message : 'Не удалось переименовать файл')
    } finally {
      setRenaming(false)
    }
  }

  const copyManualText = async (text: string, successMessage: string) => {
    setManualMessage('')
    try {
      await getTradeToolsApi().clipboard.writeText(text)
      setManualMessage(successMessage)
    } catch (error) {
      setManualMessage(error instanceof Error ? error.message : 'Не удалось скопировать текст')
    }
  }

  const tmmLabel = clip.tmmTradeUrl ? 'Открыть сделку в TMM' : 'Сделка TMM не найдена'

  return (
    <div
      className={`py-3 transition-colors duration-150 ${
        selected
          ? 'rounded-[var(--radius-control)] bg-[rgba(229,160,56,0.08)] px-2.5'
          : 'px-1 hover:bg-[rgba(255,255,255,0.02)]'
      }`}
    >
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:gap-3">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          {onSelectedChange && (
            <label className="flex h-11 shrink-0 cursor-pointer items-center px-0.5" title="Выбрать клип">
              <input
                className="h-4 w-4 cursor-pointer"
                checked={selected}
                onChange={(event) => onSelectedChange(event.target.checked)}
                aria-label="Выбрать клип"
                type="checkbox"
              />
            </label>
          )}
          <button
            type="button"
            className="flex h-11 w-[76px] shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface-elevated)] text-[var(--text-secondary)] transition-colors duration-150 hover:border-[var(--action)] hover:text-[var(--action)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--action)] disabled:cursor-wait disabled:opacity-60"
            onClick={() => void openPreview()}
            disabled={previewing}
            title="Открыть предпросмотр"
            aria-label="Открыть предпросмотр клипа"
          >
            <Play size={16} strokeWidth={1.8} />
          </button>
          <div className="min-w-0 flex-1">
            <h3 className="m-0 truncate text-sm font-medium text-[var(--text)]">{clip.title}</h3>
            <p className="mono mt-0.5 truncate text-xs text-[var(--text-muted)]">
              <span className="text-[var(--text-secondary)]">{formatDuration(clip.durationSeconds)}</span>
              {' · '}
              {clip.fileName}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-1.5 sm:flex-nowrap">
          <Button variant="secondary" size="sm" className="min-h-8 px-2.5 text-xs" onClick={() => void openPreview()} disabled={previewing}>
            <Play size={13} className="mr-1.5" />{previewing ? 'Открываем...' : 'Смотреть'}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="min-h-8 px-2.5 text-xs"
            onClick={() => void openTmmTrade()}
            disabled={!clip.tmmTradeUrl}
            title={tmmLabel}
            aria-label={tmmLabel}
          >
            <ExternalLink size={13} className="mr-1.5" />TMM
          </Button>
          <span aria-hidden="true" className="mx-0.5 hidden h-5 w-px bg-[var(--border)] sm:block" />
          <Button
            variant="ghost"
            size="sm"
            className="h-8 w-8 p-0"
            onClick={() => void showInFolder()}
            title="В папке"
            aria-label="В папке"
          >
            <FolderOpen size={14} />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="h-8 w-8 p-0"
            onClick={startRename}
            title="Переименовать"
            aria-label="Переименовать"
          >
            <Pencil size={14} />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="h-8 w-8 p-0"
            onClick={() => void copyManualText(clip.title, 'Название скопировано')}
            title="Скопировать"
            aria-label="Скопировать"
          >
            <Copy size={14} />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="h-8 w-8 p-0 text-[var(--text-muted)] hover:border-[var(--danger-border)] hover:bg-[var(--danger-surface)] hover:text-[var(--danger-text)]"
            onClick={() => void deleteFromQueue()}
            disabled={deleting || deletingFile}
            title="Убрать из списка"
            aria-label="Убрать из списка"
          >
            <ListX size={14} />
          </Button>
          <Button
            variant="danger"
            size="sm"
            className="h-8 w-8 p-0"
            onClick={() => void deleteFile()}
            disabled={deleting || deletingFile}
            title="Удалить видео с диска"
            aria-label="Удалить видео с диска"
          >
            <Trash2 size={14} />
          </Button>
        </div>
      </div>

      {editingFileName && (
        <div className="mt-2.5 flex flex-col gap-2 sm:flex-row sm:pl-[112px]">
          <input
            className="mono min-h-8 min-w-0 flex-1 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 py-1 text-xs text-[var(--text)] outline-none transition-colors duration-150 focus:border-[var(--action)]"
            value={fileNameInput}
            onChange={(event) => setFileNameInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') void saveFileName()
              if (event.key === 'Escape') cancelRename()
            }}
            aria-label="Имя файла клипа"
          />
          <div className="flex gap-1.5">
            <Button variant="secondary" size="sm" onClick={() => void saveFileName()} disabled={renaming}>
              <Check size={14} className="mr-1" />{renaming ? 'Сохраняем...' : 'Сохранить'}
            </Button>
            <Button variant="ghost" size="sm" onClick={cancelRename} disabled={renaming}>
              <X size={14} className="mr-1" />Отмена
            </Button>
          </div>
        </div>
      )}

      {(previewMessage || deleteMessage || manualMessage) && (
        <div className="mt-1.5 space-y-1 sm:pl-[112px]">
          {previewMessage && <p className="text-xs text-[var(--warning-text)]" role="alert">{previewMessage}</p>}
          {deleteMessage && <p className="text-xs text-[var(--warning-text)]" role="alert">{deleteMessage}</p>}
          {manualMessage && <p className="text-xs text-[var(--info-text)]">{manualMessage}</p>}
        </div>
      )}
    </div>
  )
}
