import * as React from 'react';
import { cn } from '../../lib/utils';

export type TextareaProps = React.TextareaHTMLAttributes<HTMLTextAreaElement>;

export function Textarea({ className, ...props }: TextareaProps) {
  return (
    <textarea
      className={cn(
        'flex min-h-24 w-full min-w-0 resize-y rounded-xl border border-input bg-background px-4 py-3 text-base text-foreground shadow-[0_1px_2px_rgba(16,24,40,0.02)] transition-[border-color,box-shadow] placeholder:text-docket-silver focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/15 disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-70 aria-invalid:border-destructive aria-invalid:focus-visible:ring-destructive/15',
        className,
      )}
      {...props}
    />
  );
}
