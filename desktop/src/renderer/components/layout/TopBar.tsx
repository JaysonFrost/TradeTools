import { Bell, CircleCheck, Rocket } from 'lucide-react'
import { useState } from 'react'
import type { AppPage } from '../../lib/navigation'
import { Badge } from '../ui/Badge'
import { Button } from '../ui/Button'

export type TopBarProps = {
  activePage: AppPage
  appVersion?: string
  onRunHealthCheck?: () => Promise<string>
  onOpenSetupWizard?: () => void
  onTestNotification?: () => Promise<{ ok: boolean, message: string }>
}

const pageCopy: Record<AppPage, { title: string, subtitle: string, setupLabel?: string }> = {
  video: {
    title: 'Видео сделок',
    subtitle: 'Встроенная запись окна или экрана без API, локальный буфер и очередь клипов.',
    setupLabel: 'Мастер настройки видео'
  },
  proxy: {
    title: 'Прокси',
    subtitle: 'Серверы, SSH-доступы, оплаты, цепочки и инструкции для терминалов.',
    setupLabel: 'Мастер настройки прокси'
  },
  support: {
    title: 'Сказать спасибо',
    subtitle: 'USDT-адреса в сетях TRC20, TON и BSC, QR и быстрое копирование.'
  }
}

export const TopBar = ({ activePage, appVersion, onRunHealthCheck, onOpenSetupWizard, onTestNotification }: TopBarProps) => {
  const copy = pageCopy[activePage]
  const [notificationMessage, setNotificationMessage] = useState('')
  const [notificationTone, setNotificationTone] = useState<'neutral' | 'warning'>('neutral')
  const [testingNotification, setTestingNotification] = useState(false)
  const [checkingVideo, setCheckingVideo] = useState(false)
  const [videoCheckMessage, setVideoCheckMessage] = useState('')

  const testNotification = async () => {
    if (!onTestNotification) return
    setTestingNotification(true)
    setNotificationMessage('')
    setNotificationTone('neutral')
    try {
      const result = await onTestNotification()
      setNotificationMessage(result.ok ? result.message : `Не удалось отправить уведомление: ${result.message}`)
      setNotificationTone(result.ok ? 'neutral' : 'warning')
    } catch (error) {
      setNotificationMessage(error instanceof Error ? error.message : 'Не удалось отправить уведомление')
      setNotificationTone('warning')
    } finally {
      setTestingNotification(false)
    }
  }

  const checkVideo = async () => {
    if (!onRunHealthCheck) return
    setCheckingVideo(true)
    setVideoCheckMessage('')
    try {
      setVideoCheckMessage(await onRunHealthCheck())
    } catch (error) {
      setVideoCheckMessage(error instanceof Error ? error.message : 'Не удалось проверить видео')
    } finally {
      setCheckingVideo(false)
    }
  }

  const notificationMessageClass = notificationTone === 'warning'
    ? 'border-[var(--warning-border)] bg-[var(--warning-surface)] text-[var(--warning-text)]'
    : 'border-[var(--success-border)] bg-[var(--success-surface)] text-[var(--success-text)]'

  return (
    <header className="grid gap-3 border-b border-[var(--border)] pb-4 xl:grid-cols-[minmax(0,1fr)_auto] xl:items-center xl:gap-6">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="m-0 text-[1.5rem] font-semibold leading-tight tracking-[-0.025em] text-[var(--text)]">{copy.title}</h1>
          {appVersion && <Badge tone="neutral" className="mono">v{appVersion}</Badge>}
        </div>
        <p className="mt-1 max-w-[70ch] text-[13px] leading-snug text-[var(--text-muted)]">{copy.subtitle}</p>
      </div>
      <div className="flex min-w-0 flex-col gap-2 xl:items-end">
        <div className="flex w-full flex-wrap items-center gap-2 xl:w-auto xl:justify-end">
          <Button variant="ghost" size="sm" className="h-8 w-8 p-0" title="Проверить системное уведомление" aria-label="Проверить системное уведомление" onClick={() => void testNotification()} disabled={testingNotification || !onTestNotification}>
            <Bell size={15} strokeWidth={1.8} aria-hidden="true" />
          </Button>
          {copy.setupLabel && onOpenSetupWizard && (
            <Button variant="secondary" size="sm" className="flex-1 sm:flex-none" onClick={onOpenSetupWizard}>
              <Rocket size={15} strokeWidth={1.8} className="mr-1.5" aria-hidden="true" />{copy.setupLabel}
            </Button>
          )}
          {activePage === 'video' && (
            <Button variant="secondary" size="sm" className="flex-1 sm:flex-none" onClick={() => void checkVideo()} disabled={checkingVideo || !onRunHealthCheck}>
              <CircleCheck size={15} strokeWidth={1.8} className="mr-1.5" aria-hidden="true" />{checkingVideo ? 'Проверяем...' : 'Проверить видео'}
            </Button>
          )}
        </div>
        {notificationMessage && (
          <div role="status" aria-live="polite" className={`max-w-full break-words rounded-[var(--radius-control)] border px-3 py-1.5 text-xs leading-5 xl:max-w-[520px] ${notificationMessageClass}`}>
            {notificationMessage}
          </div>
        )}
        {videoCheckMessage && (
          <div role="status" aria-live="polite" className="max-w-full break-words rounded-[var(--radius-control)] border border-[var(--info-border)] bg-[var(--info-surface)] px-3 py-1.5 text-xs leading-5 text-[var(--info-text)] xl:max-w-[520px]">
            {videoCheckMessage}
          </div>
        )}
      </div>
    </header>
  )
}
