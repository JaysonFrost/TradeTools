import { clsx } from 'clsx'

const toneClasses = {
  success: 'border-[var(--success-border)] bg-[var(--success-surface)] text-[var(--success-text)]',
  warning: 'border-[var(--warning-border)] bg-[var(--warning-surface)] text-[var(--warning-text)]',
  danger: 'border-[var(--danger-border)] bg-[var(--danger-surface)] text-[var(--danger-text)]',
  info: 'border-[var(--info-border)] bg-[var(--info-surface)] text-[var(--info-text)]',
  purple: 'border-[var(--info-border)] bg-[var(--info-surface)] text-[var(--info-text)]',
  neutral: 'border-[var(--border-strong)] bg-[var(--surface-recessed)] text-[var(--text-secondary)]'
}

export type BadgeProps = {
  children: React.ReactNode
  tone?: keyof typeof toneClasses
  className?: string
}

export const Badge = ({ children, tone = 'neutral', className }: BadgeProps) => (
  <span className={clsx('inline-flex items-center whitespace-nowrap rounded-[var(--radius-badge)] border px-2 py-0.5 text-[11px] font-medium leading-4', toneClasses[tone], className)}>
    {children}
  </span>
)
