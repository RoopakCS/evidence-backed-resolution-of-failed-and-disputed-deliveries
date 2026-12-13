import type { SVGProps } from 'react';
import { cn } from '@/lib/utils';

// Stroked parcel mark shared with the admin and driver clients.
export function DocketLogo({ className, ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={cn('size-6 shrink-0 text-primary', className)}
      {...props}
    >
      <path d="M12 2.5 20 7.1v9.8L12 21.5 4 16.9V7.1z" />
      <path d="M12 12 20 7.1M12 12v9.5M12 12 4 7.1" />
      <path d="M8 4.8 16 9.55" />
    </svg>
  );
}
