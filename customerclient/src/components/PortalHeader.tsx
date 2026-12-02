import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { ReactNode } from 'react';
import { Bell, ChevronRight, ChevronsUpDown, LogOut, Menu, Package, Search, ShieldCheck, Sparkles, UserRound } from 'lucide-react';
import { Alert } from './ui/alert';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from './ui/alert-dialog';
import { Avatar, AvatarFallback } from './ui/avatar';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from './ui/dropdown-menu';
import { Separator } from './ui/separator';
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from './ui/sheet';
import type { LoginResponse } from '../types/auth';
import { cn } from '../lib/utils';

interface PortalHeaderProps {
  session: LoginResponse;
  activePage: 'shipments' | 'profile' | 'track' | 'assistant';
  onSignOut: () => Promise<void>;
  mobileActions?: ReactNode;
}

const navigationItems = [
  { page: 'shipments', label: 'My Shipments', to: '/shipments', icon: Package },
  { page: 'track', label: 'Track Shipment', to: '/track', icon: Search },
  { page: 'assistant', label: 'AI Assistant', to: '/assistant', icon: Sparkles },
] as const;

function Brand() {
  return (
    <Link to="/shipments" className="flex items-center gap-docket-sm rounded-lg focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
      <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary font-display text-xl font-bold text-primary-foreground" aria-hidden="true">D</span>
      <span className="font-display text-xl font-bold tracking-tight">Docket</span>
    </Link>
  );
}

function UserAvatar({ session, large = false }: { session: LoginResponse; large?: boolean }) {
  const initials = [session.user.firstName, session.user.lastName]
    .map((name) => Array.from(name.trim())[0] ?? '')
    .join('')
    .toLocaleUpperCase() || Array.from(session.user.email)[0]?.toLocaleUpperCase() || '?';

  // The authenticated user contract currently has no profile-image field.
  return (
    <Avatar className={cn('shrink-0', large ? 'size-12' : 'size-10')} aria-hidden="true">
      <AvatarFallback>{initials}</AvatarFallback>
    </Avatar>
  );
}

function ProfileMenu({ session, onNavigate, onRequestSignOut }: {
  session: LoginResponse;
  onNavigate: () => void;
  onRequestSignOut: (trigger: HTMLButtonElement | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const openingDialog = useRef(false);
  const fullName = `${session.user.firstName} ${session.user.lastName}`.trim();

  return (
    <DropdownMenu open={open} onOpenChange={(nextOpen) => {
      if (nextOpen) openingDialog.current = false;
      setOpen(nextOpen);
    }}>
      <DropdownMenuTrigger asChild>
        <button
          ref={triggerRef}
          type="button"
          aria-label={`Account options for ${fullName || session.user.email}`}
          className="flex w-full items-center gap-docket-sm rounded-lg p-docket-sm text-left outline-none hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 data-[state=open]:bg-muted"
        >
          <UserAvatar session={session} />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-sm font-semibold" title={fullName}>{fullName}</span>
            <span className="truncate text-xs text-muted-foreground" title={session.user.email}>{session.user.email}</span>
          </span>
          <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side="top"
        align="start"
        sideOffset={12}
        collisionPadding={12}
        className="w-[336px] max-w-[calc(100vw-24px)]"
        onCloseAutoFocus={(event) => {
          if (openingDialog.current) event.preventDefault();
        }}
      >
        <div className="flex items-center gap-docket-md p-docket-md">
          <UserAvatar session={session} large />
          <div className="flex min-w-0 flex-1 flex-col gap-docket-xs">
            <p className="truncate text-sm font-semibold" title={fullName}>{fullName}</p>
            <p className="truncate text-xs text-muted-foreground" title={session.user.email}>{session.user.email}</p>
            <Badge>{session.user.role}</Badge>
          </div>
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuGroup aria-label="Account settings">
          <DropdownMenuItem asChild onSelect={() => { setOpen(false); onNavigate(); }}>
            <Link to="/profile">
              <UserRound aria-hidden="true" />
              <span className="flex-1">Account details</span>
              <ChevronRight aria-hidden="true" />
            </Link>
          </DropdownMenuItem>
          {/* These settings have no existing routes or API integration. */}
          <DropdownMenuItem disabled>
            <Bell aria-hidden="true" />
            <span className="flex flex-1 flex-col">
              <span>Notification preferences</span>
              <span className="text-xs">Not available yet</span>
            </span>
            <ChevronRight aria-hidden="true" />
          </DropdownMenuItem>
          <DropdownMenuItem disabled>
            <ShieldCheck aria-hidden="true" />
            <span className="flex flex-1 flex-col">
              <span>Security</span>
              <span className="text-xs">Not available yet</span>
            </span>
            <ChevronRight aria-hidden="true" />
          </DropdownMenuItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuItem variant="destructive" onSelect={() => {
            openingDialog.current = true;
            setOpen(false);
            onRequestSignOut(triggerRef.current);
          }}>
            <LogOut aria-hidden="true" />
            Sign out
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// Retain the shared entry point used by the existing portal pages.
export function PortalHeader({ session, activePage, onSignOut, mobileActions }: PortalHeaderProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const returnFocusRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 64rem)');
    const closeMobileOnDesktop = (event: MediaQueryListEvent) => {
      if (event.matches) setMobileOpen(false);
    };
    desktop.addEventListener('change', closeMobileOnDesktop);
    return () => desktop.removeEventListener('change', closeMobileOnDesktop);
  }, []);

  const requestSignOut = (trigger: HTMLButtonElement | null) => {
    returnFocusRef.current = trigger;
    setSignOutError(null);
    setConfirmOpen(true);
  };

  const handleSignOut = async () => {
    setIsSigningOut(true);
    setSignOutError(null);
    try {
      await onSignOut();
      setConfirmOpen(false);
    } catch {
      setSignOutError('Unable to sign out. Please try again.');
    } finally {
      setIsSigningOut(false);
    }
  };

  const sidebarContent = (
    <>
      <div className="px-docket-lg pt-docket-xl">
        <Brand />
        {/* <p className="mt-docket-sm text-xs text-muted-foreground">Customer portal</p> */}
      </div>
      <nav aria-label="Portal navigation" className="mt-docket-2xl flex flex-col gap-docket-sm px-docket-md">
        {navigationItems.map(({ page, label, to, icon: Icon }) => (
          <Button key={page} asChild variant={activePage === page ? 'subtle' : 'ghost'} className="justify-start gap-docket-sm">
            <Link to={to} aria-current={activePage === page ? 'page' : undefined} onClick={() => setMobileOpen(false)}>
              <Icon data-icon="inline-start" aria-hidden="true" />
              {label}
            </Link>
          </Button>
        ))}
      </nav>
      <div className="mt-auto p-docket-md">
        <Separator className="mb-docket-md" />
        <ProfileMenu session={session} onNavigate={() => setMobileOpen(false)} onRequestSignOut={requestSignOut} />
      </div>
    </>
  );

  return (
    <>
      <aside aria-label="Customer portal" className="fixed inset-y-0 left-0 hidden w-[280px] flex-col overflow-y-auto border-r border-border bg-background lg:flex">
        {sidebarContent}
      </aside>
      <header className={cn('z-30 flex shrink-0 items-center gap-docket-sm px-docket-sm py-docket-sm lg:hidden', mobileActions ? 'relative' : 'sticky top-0')}>
        <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
          <SheetTrigger asChild>
            <Button variant="outline" size="icon" aria-label="Open navigation">
              <Menu aria-hidden="true" />
            </Button>
          </SheetTrigger>
          <SheetContent side="left" className="flex max-w-[calc(100vw-32px)] flex-col gap-0 overflow-y-auto p-0 data-[side=left]:w-[280px] data-[side=left]:sm:max-w-[280px]">
            <SheetTitle className="sr-only">Customer portal navigation</SheetTitle>
            <SheetDescription className="sr-only">Shipments, tracking, and account options.</SheetDescription>
            {sidebarContent}
          </SheetContent>
        </Sheet>
        {mobileActions && <div className="ml-auto min-w-0">{mobileActions}</div>}
      </header>
      <AlertDialog open={confirmOpen} onOpenChange={(open) => { if (!isSigningOut) setConfirmOpen(open); }}>
        <AlertDialogContent onCloseAutoFocus={(event) => {
          event.preventDefault();
          returnFocusRef.current?.focus();
        }}>
          <AlertDialogHeader>
            <AlertDialogTitle>Sign out?</AlertDialogTitle>
            <AlertDialogDescription>Are you sure you want to sign out of your Docket account?</AlertDialogDescription>
          </AlertDialogHeader>
          {signOutError && <Alert variant="destructive">{signOutError}</Alert>}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isSigningOut}>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive" disabled={isSigningOut} onClick={(event) => {
                event.preventDefault();
                void handleSignOut();
              }}>
                {isSigningOut ? 'Signing out…' : 'Sign out'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
