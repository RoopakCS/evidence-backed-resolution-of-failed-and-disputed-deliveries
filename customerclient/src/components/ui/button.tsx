import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../../lib/utils';

const buttonVariants = cva(
  'inline-flex min-h-11 items-center justify-center gap-2 whitespace-nowrap rounded-xl text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/20 disabled:pointer-events-none disabled:opacity-55 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default: 'bg-primary text-primary-foreground hover:bg-docket-accent active:bg-docket-active',
        outline:
          'border border-docket-accent bg-card text-docket-accent shadow-[0_1px_4px_rgba(16,24,40,0.04)] hover:bg-secondary',
        secondary: 'bg-muted text-foreground hover:bg-docket-surface-hover',
        subtle: 'bg-secondary text-secondary-foreground hover:bg-docket-subtle-hover',
        ghost: 'text-foreground hover:bg-muted',
      },
      size: {
        default: 'px-4 py-2.5',
        sm: 'min-h-9 rounded-lg px-3',
        icon: 'size-11 min-h-11 shrink-0 p-0',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export function Button({
  asChild = false,
  className,
  size,
  variant,
  ...props
}: ButtonProps) {
  const Comp = asChild ? Slot : 'button';

  return <Comp className={cn(buttonVariants({ className, size, variant }))} {...props} />;
}
