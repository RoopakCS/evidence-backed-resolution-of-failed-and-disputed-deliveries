import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Button } from './ui/button';
import { ArrowLeft, Package } from 'lucide-react';
import { cn } from '../lib/utils';
import { DocketLogo } from './DocketLogo';

interface AuthLayoutProps {
  children: ReactNode;
  heroImage: string;
  login?: boolean;
  registration?: boolean;
}

export function AuthLayout({ children, heroImage, login = false, registration = false }: AuthLayoutProps) {
  if (login || registration) return (
    <div className="min-h-svh bg-page-background p-docket-sm sm:p-docket-md">
      <a href="#main-content" className="sr-only focus:not-sr-only">Skip to content</a>
      <div className={cn('mx-auto grid min-h-[calc(100svh-2rem)] max-w-7xl overflow-hidden rounded-xl border border-border bg-background', registration ? 'md:grid-cols-[34fr_66fr]' : 'md:grid-cols-[2fr_3fr]')}>
        <aside className="hidden flex-col justify-between border-r border-border p-docket-xl md:flex lg:p-docket-2xl">
          <div className="flex flex-col gap-docket-xl">
            <Link to="/" className="flex items-center gap-docket-sm font-display text-xl font-semibold"><DocketLogo className="size-6" />Docket</Link>
            <div className="flex flex-col gap-docket-md">
              <h2 className="font-display text-3xl leading-tight font-medium">Every delivery<br />has a story</h2>
              <p className="text-sm leading-relaxed text-muted-foreground">Your instructions, delivery updates, and proof. Together in one case.</p>
            </div>
          </div>
          <img src={heroImage} alt="" className="my-docket-xl h-auto w-full object-contain" />
          <p className="border-l-2 border-primary pl-docket-md text-sm text-muted-foreground">Track what happened.<br />Resolve it with evidence.</p>
        </aside>
        <div className="flex min-w-0 flex-col">
          <div className={cn('flex items-center justify-between gap-docket-sm', registration ? 'px-docket-md py-docket-sm' : 'p-docket-md lg:p-docket-lg')}>
            {registration ? <Button asChild variant="ghost"><Link to="/login"><ArrowLeft data-icon="inline-start" aria-hidden="true" />Sign in</Link></Button> : <span />}
            <Button asChild variant="outline"><Link to="/track"><Package data-icon="inline-start" aria-hidden="true" />Track a shipment</Link></Button>
          </div>
          <main id="main-content" className={cn('flex flex-1 items-center justify-center px-docket-md sm:px-docket-xl lg:px-docket-2xl', registration ? 'py-docket-sm' : 'py-docket-xl')}>
            <div className="w-full max-w-[448px]">{children}</div>
          </main>
        </div>
      </div>
    </div>
  );
  return (
    <div className="min-h-svh bg-background lg:grid lg:grid-cols-[1fr_1fr]">
      <a
        href="#main-content"
        className="sr-only z-50 rounded-xl bg-background px-4 py-3 font-semibold text-foreground focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:ring-[3px] focus:ring-ring/20"
      >
        Skip to content
      </a>

      {/* Left: image inside a rounded container, inset from the panel edges */}
      <aside className="hidden p-5 lg:flex lg:items-stretch xl:p-6">
        <div className="relative w-full overflow-hidden rounded-xl">
          <img
            src={heroImage}
            alt=""
            aria-hidden="true"
            className="absolute inset-0 h-full w-full object-cover"
          />
        </div>
      </aside>

      {/* Right: plain form, no card wrapper */}
      <div className="flex min-h-svh flex-col">
        <div className="flex justify-end px-4 pt-4 sm:px-8 lg:px-12">
          <Button asChild variant="ghost">
            <Link to="/track">Track a shipment</Link>
          </Button>
        </div>
        <main
          id="main-content"
          className="flex flex-1 items-center justify-center px-4 py-8 sm:px-8 lg:px-12"
        >
          <div className="w-full max-w-[480px]">{children}</div>
        </main>
      </div>
    </div>
  );
}
