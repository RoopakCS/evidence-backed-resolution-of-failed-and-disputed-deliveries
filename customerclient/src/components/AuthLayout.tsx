import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Button } from './ui/button';

interface AuthLayoutProps {
  children: ReactNode;
  heroImage: string;
}

export function AuthLayout({ children, heroImage }: AuthLayoutProps) {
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
