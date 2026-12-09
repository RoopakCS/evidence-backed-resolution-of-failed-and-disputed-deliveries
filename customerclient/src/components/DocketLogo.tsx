import type { SVGProps } from 'react';
import { cn } from '@/lib/utils';

// The solid parcel mark matches the current Docket artwork. All customer
// navigation variants share it, including the collapsed sidebar.
export function DocketLogo({ className, ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor"
      aria-hidden="true" className={cn('size-6 shrink-0 text-primary', className)} {...props}>
      <path d="M12 1.5 22 7.1 12 12.7 2 7.1Z" />
      <path fillRule="evenodd" d="M2 9.4 10.8 14.4V23L2 18ZM4.4 13.2V15.6L8.3 17.8V15.4Z" clipRule="evenodd" />
      <path d="M13.2 14.4 22 9.4V18L13.2 23Z" />
    </svg>
  );
}
