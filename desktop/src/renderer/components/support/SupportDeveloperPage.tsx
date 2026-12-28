import QRCode from 'react-qr-code'
import { CheckCircle2, Copy, ShieldCheck } from 'lucide-react'
import { useState } from 'react'
import { Badge } from '../ui/Badge'
import { Button } from '../ui/Button'
import { Card } from '../ui/Card'
import { getTradeToolsApi } from '../../lib/tradeToolsApi'

type DonationWalletId = 'usdt-trc20' | 'ton' | 'bsc'

type DonationWallet = {
  id: DonationWalletId
  asset: string
  network: string
  address: string
  hint: string
  badgeTone: 'success' | 'info' | 'warning'
}

const donationWallets: DonationWallet[] = [
  {
    id: 'usdt-trc20',
    asset: 'USDT',
    network: 'TRC20',
    address: 'TQZ8mz9op6xagjTfqSY91QMXtiBibUJ94r',
    hint: 'USDT в сети Tron',
    badgeTone: 'success'
  },
  {
    id: 'ton',
    asset: 'USDT',
    network: 'TON',
    address: 'UQA_cTGdBPjPe8oXyQ8pLGI-tTCMzwPuyDIV0tcrnSeN9sUm',
    hint: 'USDT в сети The Open Network',
    badgeTone: 'info'
  },
  {
    id: 'bsc',
    asset: 'USDT',
    network: 'BSC',
    address: '0x83e7c66a1c3f92c4676333fc3cb9446d194a8f7b',
    hint: 'USDT в сети BNB Smart Chain (BEP20)',
    badgeTone: 'warning'
  }
]

const writeClipboard = async (text: string): Promise<void> => {
  try {
    await getTradeToolsApi().clipboard.writeText(text)
    return
  } catch {
    await navigator.clipboard.writeText(text)
  }
}

export const SupportDeveloperPage = () => {
  const [copiedWalletId, setCopiedWalletId] = useState<DonationWalletId>()
  const [message, setMessage] = useState('')

  const copyAddress = async (wallet: DonationWallet) => {
    try {
      await writeClipboard(wallet.address)
      setCopiedWalletId(wallet.id)
      setMessage(`${wallet.asset} ${wallet.network}: адрес скопирован`)
    } catch {
      setMessage('Не удалось скопировать адрес')
    }
  }

  return (
    <div className="mt-5 space-y-5 pb-10">
      <div className="flex flex-col gap-3 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3.5 lg:flex-row lg:items-center lg:justify-between">
        <p className="max-w-2xl text-sm leading-relaxed text-[var(--text-secondary)]">
          USDT-донаты помогают держать проект бесплатным, чинить запись сделок и быстрее добавлять удобные инструменты для торговли.
        </p>
        <div className="flex shrink-0 items-center gap-2 rounded-[var(--radius-control)] border border-[var(--warning-border)] bg-[var(--warning-surface)] px-3 py-2 text-xs text-[var(--warning-text)]">
          <ShieldCheck className="shrink-0" size={15} aria-hidden="true" />
          <span>Перед отправкой проверьте сеть кошелька. Перевод в другой сети может не дойти.</span>
        </div>
      </div>

      <section className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {donationWallets.map((wallet) => {
          const copied = copiedWalletId === wallet.id

          return (
            <Card key={wallet.id} className="flex flex-col gap-4 p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="m-0 text-base font-semibold text-[var(--text)]">{wallet.asset} {wallet.network}</h3>
                    <Badge tone={wallet.badgeTone}>{wallet.network}</Badge>
                  </div>
                  <p className="mt-1 text-xs text-[var(--text-muted)]">{wallet.hint}</p>
                </div>
              </div>

              <div className="flex items-center justify-center rounded-[10px] bg-[#f5f6f8] p-4" role="img" aria-label={`QR ${wallet.asset} ${wallet.network}`}>
                <QRCode
                  bgColor="#f5f6f8"
                  fgColor="#101215"
                  level="M"
                  size={192}
                  style={{ height: 'auto', maxWidth: '192px', width: '100%' }}
                  value={wallet.address}
                />
              </div>

              <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-recessed)] p-3">
                <div className="mb-1 text-xs font-medium text-[var(--text-muted)]">Адрес</div>
                <div className="mono min-h-[3.25rem] break-all text-xs leading-5 text-[var(--text)]">{wallet.address}</div>
              </div>

              <Button variant={copied ? 'secondary' : 'primary'} className="mt-auto w-full" onClick={() => void copyAddress(wallet)}>
                {copied ? <CheckCircle2 size={16} className="mr-2 text-[var(--success)]" /> : <Copy size={16} className="mr-2" />}
                {copied ? 'Скопировано' : 'Скопировать адрес'}
              </Button>
            </Card>
          )
        })}
      </section>

      {message && (
        <div className="rounded-[var(--radius-control)] border border-[var(--info-border)] bg-[var(--info-surface)] px-4 py-3 text-sm text-[var(--info-text)]" role="status">
          {message}
        </div>
      )}
    </div>
  )
}
