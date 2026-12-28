import { clsx } from 'clsx'

export type CardProps = React.HTMLAttributes<HTMLDivElement>

export const Card = ({ className, style, ...props }: CardProps) => (
  <div
    className={clsx('rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface)] p-5', className)}
    style={style}
    {...props}
  />
)
