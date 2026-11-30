import { useState } from 'react';
import { Link } from 'react-router-dom';
import { LogOut, Package, Search, UserRound } from 'lucide-react';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import type { LoginResponse } from '../types/auth';

interface PortalHeaderProps {
  session: LoginResponse;
  activePage: 'shipments' | 'profile' | 'track';
  onSignOut: () => Promise<void>;
}

const navigationItems = [
  { page: 'shipments', label: 'My shipments', to: '/shipments', icon: Package },
  { page: 'track', label: 'Track shipment', to: '/track', icon: Search },
  { page: 'profile', label: 'Profile', to: '/profile', icon: UserRound },
] as const;

export function PortalHeader({ session, activePage, onSignOut }: PortalHeaderProps) {
  const [isSigningOut, setIsSigningOut] = useState(false);

  const handleSignOut = async () => {
    setIsSigningOut(true);
    try {
      await onSignOut();
    } finally {
      setIsSigningOut(false);
    }
  };

  return (
    <header className="border-b border-border bg-background">
      <div className="mx-auto flex min-h-[76px] max-w-7xl items-center justify-between gap-2 px-4 sm:gap-3 sm:px-6 lg:px-8">
        <div className="flex min-w-0 items-center gap-3">
          <Link
            to="/shipments"
            className="flex shrink-0 items-center gap-2.5 text-foreground no-underline"
          >
            <span className="grid size-10 place-items-center rounded-xl bg-docket-accent font-display text-lg font-bold text-white">
              D
            </span>
            <span className="font-display text-xl font-bold tracking-tight">Docket</span>
          </Link>
          <Badge variant="muted" className="hidden md:inline-flex">
            Customer portal
          </Badge>
        </div>

        <nav aria-label="Portal navigation" className="flex shrink-0 items-center gap-1">
          {navigationItems.map((item) => {
            const Icon = item.icon;
            const isActive = item.page === activePage;

            return (
              <Button
                key={item.page}
                asChild
                variant={isActive ? 'subtle' : 'ghost'}
                className="min-w-11 px-2 sm:px-3"
              >
                <Link
                  to={item.to}
                  aria-label={item.label}
                  aria-current={isActive ? 'page' : undefined}
                >
                  <Icon data-icon="inline-start" aria-hidden="true" />
                  <span className="hidden sm:inline">{item.label}</span>
                </Link>
              </Button>
            );
          })}
        </nav>

        <div className="flex shrink-0 items-center gap-2 sm:gap-3">
          <div className="hidden min-w-0 items-center gap-3 lg:flex">
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-secondary text-sm font-bold text-secondary-foreground">
              {session.user.firstName.charAt(0)}
              {session.user.lastName.charAt(0)}
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold leading-5">
                {session.user.firstName} {session.user.lastName}
              </p>
              <p className="truncate text-xs leading-5 text-muted-foreground">
                {session.user.email}
              </p>
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={handleSignOut}
            disabled={isSigningOut}
            aria-label={isSigningOut ? 'Signing out' : 'Sign out'}
            className="min-w-11 px-2 sm:px-4"
          >
            <LogOut data-icon="inline-start" aria-hidden="true" />
            <span className="hidden sm:inline">
              {isSigningOut ? 'Signing out' : 'Sign out'}
            </span>
          </Button>
        </div>
      </div>
    </header>
  );
}
