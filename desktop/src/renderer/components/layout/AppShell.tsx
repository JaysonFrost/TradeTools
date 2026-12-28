import { useEffect, useState } from 'react'
import type { AppUpdateStatus } from '../../../main/services/updates/appUpdateService'
import { Dashboard } from '../../routes/Dashboard'
import type { AppPage } from '../../lib/navigation'
import { getTradeToolsApi } from '../../lib/tradeToolsApi'
import { UpdateBanner } from '../updates/UpdateBanner'
import { Sidebar } from './Sidebar'

export const AppShell = () => {
  const [activePage, setActivePage] = useState<AppPage>('video')
  const [updateStatus, setUpdateStatus] = useState<AppUpdateStatus>()

  useEffect(() => {
    let unsubscribe: (() => void) | undefined
    try {
      const api = getTradeToolsApi()
      void api.updates.getStatus().then(setUpdateStatus)
      unsubscribe = api.updates.onStatus(setUpdateStatus)
    } catch {
      // Dashboard already surfaces missing Electron API errors.
    }

    return () => unsubscribe?.()
  }, [])

  const runUpdateAction = async (action: () => Promise<AppUpdateStatus> | AppUpdateStatus) => {
    try {
      setUpdateStatus(await action())
    } catch (error) {
      setUpdateStatus({
        status: 'error',
        currentVersion: updateStatus?.currentVersion ?? '',
        message: error instanceof Error ? error.message : 'Не удалось выполнить действие обновления'
      })
    }
  }

  return (
    <div className="flex h-full min-h-[100dvh] max-h-[100dvh] flex-col overflow-hidden bg-[var(--bg)] text-[var(--text)] lg:flex-row">
      <Sidebar activePage={activePage} onNavigate={setActivePage} />
      <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-[var(--bg)]">
        <div className="app-scroll min-h-0 flex-1 overflow-auto">
          <div className="mx-auto w-full max-w-[1240px] px-5 py-5 lg:px-7 lg:py-6">
            <UpdateBanner
              status={updateStatus}
              onCheck={() => void runUpdateAction(() => getTradeToolsApi().updates.check())}
              onDownload={() => void runUpdateAction(() => getTradeToolsApi().updates.download())}
              onInstall={() => void runUpdateAction(() => getTradeToolsApi().updates.install())}
            />
            <Dashboard activePage={activePage} />
          </div>
        </div>
      </main>
    </div>
  )
}
