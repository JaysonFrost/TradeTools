import { clsx } from 'clsx'

export type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger'
  size?: 'md' | 'sm'
}

const variantClasses = {
  primary: 'border-[var(--action)] bg-[var(--action)] text-[var(--action-foreground)] hover:border-[var(--action-hover)] hover:bg-[var(--action-hover)]',
  secondary: 'border-[var(--border-strong)] bg-[var(--surface-elevated)] text-[var(--text)] hover:border-[#414854] hover:bg-[#242830]',
  ghost: 'border-[var(--border)] bg-transparent text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text)]',
  danger: 'border-[var(--danger-border)] bg-[var(--danger-surface)] text-[var(--danger-text)] hover:bg-[rgba(240,105,114,0.18)]'
}

const sizeClasses = {
  md: 'min-h-9 px-3.5 py-2 text-sm',
  sm: 'min-h-8 px-2.5 py-1.5 text-[13px]'
}

export const Button = ({ className, variant = 'primary', size = 'md', style, ...props }: ButtonProps) => (
  <button
    className={clsx(
      'inline-flex min-w-0 cursor-pointer items-center justify-center rounded-[var(--radius-control)] border font-medium leading-tight transition-colors duration-150 ease-out focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--action)] disabled:cursor-not-allowed disabled:opacity-50',
      variantClasses[variant],
      sizeClasses[size],
      className
    )}
    style={style}
    {...props}
  />
)
