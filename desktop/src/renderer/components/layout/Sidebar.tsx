import { Clapperboard, Heart, Network } from 'lucide-react'
import { clsx } from 'clsx'
import type { AppPage } from '../../lib/navigation'
import { getTradeToolsApi } from '../../lib/tradeToolsApi'

export type SidebarProps = {
  activePage: AppPage
  onNavigate: (page: AppPage) => void
}

const items: Array<{ page: AppPage, label: string, description: string, icon: typeof Clapperboard }> = [
  { page: 'video', label: 'Видео', description: 'Запись, сделки, клипы', icon: Clapperboard },
  { page: 'proxy', label: 'Прокси', description: 'Серверы, оплаты, цепочки', icon: Network }
]

const supportItem = { page: 'support' as const, label: 'Сказать спасибо', description: 'USDT TRC20, TON, BSC', icon: Heart }
const tradecoreUrl = 'https://t.me/tradekorr'

const navButtonBase = 'flex w-full cursor-pointer items-center gap-3 rounded-[var(--radius-control)] border px-2.5 py-2.5 text-left transition-colors duration-150 ease-out focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--action)]'
const navButtonActive = 'border-[var(--border-strong)] bg-[var(--surface-elevated)] text-[var(--text)]'
const navButtonInactive = 'border-transparent bg-transparent text-[var(--text-secondary)] hover:bg-[var(--surface)] hover:text-[var(--text)]'

export const Sidebar = ({ activePage, onNavigate }: SidebarProps) => (
  <aside className="flex shrink-0 flex-col border-b border-[var(--border)] bg-[var(--rail)] p-3 lg:h-full lg:w-[252px] lg:border-b-0 lg:border-r lg:p-4">
    <div className="mb-3 flex items-center gap-3 border-b border-[var(--border)] px-1 pb-3 lg:mb-5 lg:pb-4">
      <svg width="36" height="36" viewBox="0 0 1024 1024" fill="none" className="shrink-0" aria-hidden="true">
        <rect x="32" y="32" width="960" height="960" rx="224" fill="#181b21" stroke="#323741" stroke-width="32" />
        <rect x="200" y="268" width="624" height="488" rx="92" stroke="#f2f4f7" stroke-width="58" />
        <path d="M444 416C444 398 463 387 478 396L622 488C636 497 636 517 622 526L478 618C463 627 444 616 444 598V416Z" fill="#e5a038" />
        <circle cx="704" cy="382" r="44" fill="#22c55e" />
      </svg>
      <div className="min-w-0">
        <div className="text-[15px] font-semibold leading-tight tracking-[-0.015em] text-[var(--text)]">TradeTools</div>
        <button
          type="button"
          className="mt-0.5 block text-[11px] leading-tight text-[var(--text-muted)] transition-colors duration-150 hover:text-[var(--action)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--action)]"
          title="Открыть Telegram-канал tradecore"
          aria-label="Открыть Telegram-канал tradecore"
          onClick={() => void getTradeToolsApi().links.openExternal(tradecoreUrl)}
        >
          by tradecore
        </button>
      </div>
    </div>

    <nav className="grid grid-cols-2 gap-1.5 lg:block lg:space-y-1.5" aria-label="Основные разделы">
      {items.map((item) => {
        const Icon = item.icon
        const active = item.page === activePage
        return (
          <button
            type="button"
            key={item.page}
            onClick={() => onNavigate(item.page)}
            aria-current={active ? 'page' : undefined}
            className={clsx(navButtonBase, active ? navButtonActive : navButtonInactive)}
          >
            <Icon className={clsx('shrink-0', active ? 'text-[var(--action)]' : 'text-[var(--text-muted)]')} size={18} strokeWidth={1.75} aria-hidden="true" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium leading-tight">{item.label}</span>
              <span className="mt-0.5 hidden truncate text-xs text-[var(--text-muted)] lg:block">{item.description}</span>
            </span>
          </button>
        )
      })}
    </nav>

    <div className="mt-3 border-t border-[var(--border)] pt-3 lg:mt-auto">
      <button
        type="button"
        onClick={() => onNavigate(supportItem.page)}
        aria-current={activePage === supportItem.page ? 'page' : undefined}
        className={clsx(navButtonBase, activePage === supportItem.page ? navButtonActive : navButtonInactive)}
      >
        <Heart className="shrink-0 text-[var(--action)]" size={17} strokeWidth={1.75} aria-hidden="true" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium leading-tight">{supportItem.label}</span>
          <span className="mt-0.5 hidden truncate text-xs text-[var(--text-muted)] lg:block">{supportItem.description}</span>
        </span>
      </button>
    </div>
  </aside>
)
