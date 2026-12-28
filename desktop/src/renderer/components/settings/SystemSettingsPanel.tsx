import { Bell, Network, Pin, Power, RefreshCw, Save } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { AppSettings } from '../../../main/services/settings/settings'
import { getTradeToolsApi } from '../../lib/tradeToolsApi'
import { Button } from '../ui/Button'
import { Card } from '../ui/Card'

export type SystemSettingsPanelProps = {
  settings?: AppSettings
  mode: 'proxy'
  onSaved: (settings: AppSettings) => void
}

const inputClass = 'mono mt-1.5 min-h-9 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-recessed)] px-3 py-2 text-sm text-[var(--text)] outline-none transition-colors duration-150 focus:border-[var(--action)]'
const toggleCardClass = 'flex cursor-pointer items-start gap-3 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-recessed)] p-3.5 text-sm text-[var(--text-secondary)] transition-colors duration-150 hover:border-[var(--border-strong)]'

export const SystemSettingsPanel = ({ settings, onSaved }: SystemSettingsPanelProps) => {
  const [launchAtLogin, setLaunchAtLogin] = useState(false)
  const [alwaysOnTop, setAlwaysOnTop] = useState(false)
  const [keepProxyRunningAfterClose, setKeepProxyRunningAfterClose] = useState(false)
  const [proxyPaymentNotificationsEnabled, setProxyPaymentNotificationsEnabled] = useState(true)
  const [paymentReminderDaysBefore, setPaymentReminderDaysBefore] = useState('5')
  const [saving, setSaving] = useState(false)
  const [checkingUpdates, setCheckingUpdates] = useState(false)
  const [message, setMessage] = useState('')
  const [messageTone, setMessageTone] = useState<'success' | 'warning'>('success')

  useEffect(() => {
    if (!settings) return
    setLaunchAtLogin(settings.system.launchAtLogin)
    setAlwaysOnTop(settings.system.alwaysOnTop)
    setKeepProxyRunningAfterClose(settings.system.keepProxyRunningAfterClose)
    setProxyPaymentNotificationsEnabled(settings.system.proxyPaymentNotificationsEnabled)
    setPaymentReminderDaysBefore(String(settings.system.paymentReminderDaysBefore))
  }, [settings])

  const buildDraft = (patch: Partial<AppSettings['system']> = {}): Partial<AppSettings['system']> => ({
    launchAtLogin,
    alwaysOnTop,
    backgroundRecordingEnabled: settings?.system.backgroundRecordingEnabled ?? true,
    keepProxyRunningAfterClose,
    proxyPaymentNotificationsEnabled,
    clipSuccessNotificationsEnabled: settings?.system.clipSuccessNotificationsEnabled ?? true,
    paymentReminderDaysBefore: Number.isFinite(Number(paymentReminderDaysBefore))
      ? Number(paymentReminderDaysBefore)
      : settings?.system.paymentReminderDaysBefore ?? 5,
    ...patch
  })

  const saveDraft = async (draft: Partial<AppSettings['system']>, successMessage = 'Системные настройки сохранены'): Promise<boolean> => {
    setSaving(true)
    setMessage('')
    setMessageTone('success')
    try {
      const updated = await getTradeToolsApi().settings.update({
        system: draft
      })
      onSaved(updated)
      setMessage(successMessage)
      return true
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Не удалось сохранить системные настройки')
      setMessageTone('warning')
      return false
    } finally {
      setSaving(false)
    }
  }

  const save = async () => {
    await saveDraft(buildDraft())
  }

  const toggleLaunchAtLogin = async (checked: boolean) => {
    const previous = launchAtLogin
    setLaunchAtLogin(checked)
    const ok = await saveDraft(buildDraft({ launchAtLogin: checked }), checked ? 'Автозапуск включён' : 'Автозапуск выключен')
    if (!ok) setLaunchAtLogin(previous)
  }

  const toggleAlwaysOnTop = async (checked: boolean) => {
    const previous = alwaysOnTop
    setAlwaysOnTop(checked)
    const ok = await saveDraft(buildDraft({ alwaysOnTop: checked }), checked ? 'Окно закреплено поверх остальных' : 'Окно больше не закреплено')
    if (!ok) setAlwaysOnTop(previous)
  }

  const toggleKeepProxyRunningAfterClose = async (checked: boolean) => {
    const previous = keepProxyRunningAfterClose
    setKeepProxyRunningAfterClose(checked)
    const ok = await saveDraft(buildDraft({ keepProxyRunningAfterClose: checked }), checked ? 'Proxy останется включённым после закрытия' : 'Proxy будет выключаться при закрытии')
    if (!ok) setKeepProxyRunningAfterClose(previous)
  }

  const toggleProxyPaymentNotifications = async (checked: boolean) => {
    const previous = proxyPaymentNotificationsEnabled
    setProxyPaymentNotificationsEnabled(checked)
    const ok = await saveDraft(buildDraft({ proxyPaymentNotificationsEnabled: checked }), checked ? 'Напоминания об оплате включены' : 'Напоминания об оплате выключены')
    if (!ok) setProxyPaymentNotificationsEnabled(previous)
  }

  const checkUpdates = async () => {
    setCheckingUpdates(true)
    setMessage('')
    setMessageTone('success')
    try {
      const status = await getTradeToolsApi().updates.check()
      setMessage(status.message)
      setMessageTone(status.status === 'error' ? 'warning' : 'success')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Не удалось проверить обновления')
      setMessageTone('warning')
    } finally {
      setCheckingUpdates(false)
    }
  }

  return (
    <Card>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="m-0 text-lg font-semibold tracking-[-0.015em] text-[var(--text)]">Прокси-уведомления</h2>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">Автозапуск TradeTools, закрепление окна и системные напоминания о сроках оплаты серверов.</p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <Button variant="secondary" onClick={() => void checkUpdates()} disabled={checkingUpdates}>
            <RefreshCw size={15} className="mr-2" />{checkingUpdates ? 'Проверяем...' : 'Проверить обновления'}
          </Button>
          <Button onClick={save} disabled={saving}><Save size={15} className="mr-2" />{saving ? 'Сохраняем...' : 'Сохранить'}</Button>
        </div>
      </div>

      <div className="mt-5 grid gap-3 lg:grid-cols-2">
        <label className={toggleCardClass}>
          <input className="mt-1 h-4 w-4 shrink-0" checked={launchAtLogin} disabled={saving} onChange={(event) => void toggleLaunchAtLogin(event.target.checked)} type="checkbox" />
          <span>
            <span className="flex items-center gap-2 font-medium text-[var(--text)]"><Power className="text-[var(--text-muted)]" size={15} />Автозапуск</span>
            <span className="mt-0.5 block text-xs leading-5 text-[var(--text-muted)]">TradeTools будет стартовать при входе в систему.</span>
          </span>
        </label>
        <label className={toggleCardClass}>
          <input className="mt-1 h-4 w-4 shrink-0" checked={alwaysOnTop} disabled={saving} onChange={(event) => void toggleAlwaysOnTop(event.target.checked)} type="checkbox" />
          <span>
            <span className="flex items-center gap-2 font-medium text-[var(--text)]"><Pin className="text-[var(--text-muted)]" size={15} />Поверх окон</span>
            <span className="mt-0.5 block text-xs leading-5 text-[var(--text-muted)]">Окно TradeTools будет оставаться выше других приложений.</span>
          </span>
        </label>
        <label className={toggleCardClass}>
          <input className="mt-1 h-4 w-4 shrink-0" checked={proxyPaymentNotificationsEnabled} disabled={saving} onChange={(event) => void toggleProxyPaymentNotifications(event.target.checked)} type="checkbox" />
          <span>
            <span className="flex items-center gap-2 font-medium text-[var(--text)]"><Bell className="text-[var(--text-muted)]" size={15} />Оплата серверов</span>
            <span className="mt-0.5 block text-xs leading-5 text-[var(--text-muted)]">Напоминания по датам оплаты из хранилища прокси.</span>
          </span>
        </label>
        <label className={toggleCardClass}>
          <input className="mt-1 h-4 w-4 shrink-0" checked={keepProxyRunningAfterClose} disabled={saving} onChange={(event) => void toggleKeepProxyRunningAfterClose(event.target.checked)} type="checkbox" />
          <span>
            <span className="flex items-center gap-2 font-medium text-[var(--text)]"><Network className="text-[var(--text-muted)]" size={15} />Оставлять proxy после закрытия</span>
            <span className="mt-0.5 block text-xs leading-5 text-[var(--text-muted)]">Следующий запуск переиспользует текущий локальный Xray вместо нового процесса.</span>
          </span>
        </label>
      </div>

      <div className="mt-4 max-w-[240px]">
        <label className="block text-xs font-medium text-[var(--text-secondary)]">
          Напоминать за дней
          <input className={inputClass} value={paymentReminderDaysBefore} onChange={(event) => setPaymentReminderDaysBefore(event.target.value)} inputMode="numeric" />
        </label>
      </div>

      {message && (
        <p className={`mt-4 rounded-[var(--radius-control)] border px-3 py-2 text-sm ${messageTone === 'warning' ? 'border-[var(--warning-border)] bg-[var(--warning-surface)] text-[var(--warning-text)]' : 'border-[var(--success-border)] bg-[var(--success-surface)] text-[var(--success-text)]'}`} role="status">
          {message}
        </p>
      )}
    </Card>
  )
}
