import * as React from 'react';
import { cn } from '../../lib/utils';

export function Alert({
  className,
  variant = 'default',
  ...props
}: React.HTMLAttributes<HTMLDivElement> & { variant?: 'default' | 'destructive' | 'success' }) {
  const variantClasses = {
    default: 'border-border bg-muted text-foreground',
    destructive: 'border-[var(--docket-danger-border)] bg-[var(--docket-danger-bg)] text-destructive',
    success: 'border-transparent bg-[var(--docket-green-bg)] text-success-foreground',
  };

  return (
    <div
      role="alert"
      className={cn('rounded-xl border px-4 py-3 text-sm leading-5', variantClasses[variant], className)}
      {...props}
    />
  );
}
