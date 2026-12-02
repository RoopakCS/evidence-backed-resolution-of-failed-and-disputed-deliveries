import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { ReactNode } from 'react';
import { Bell, ChevronRight, ChevronsUpDown, LogOut, Menu, Package, PanelLeftClose, PanelLeftOpen, Search, ShieldCheck, Sparkles, UserRound } from 'lucide-react';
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
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from './ui/tooltip';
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

function Brand({ collapsed = false }: { collapsed?: boolean }) {
  return (
    <Link
      to="/shipments"
      aria-label={collapsed ? 'Docket home' : undefined}
      className={cn(
        'flex items-center gap-docket-sm rounded-lg focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
        collapsed && 'justify-center',
      )}
    >
      <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary font-display text-xl font-bold text-primary-foreground" aria-hidden="true">D</span>
      {!collapsed && <span className="font-display text-xl font-bold tracking-tight">Docket</span>}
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

function ProfileMenu({ session, collapsed = false, onNavigate, onRequestSignOut }: {
  session: LoginResponse;
  collapsed?: boolean;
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
          title={collapsed ? (fullName || session.user.email) : undefined}
          className={cn(
            'flex w-full items-center gap-docket-sm rounded-lg p-docket-sm text-left outline-none hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 data-[state=open]:bg-muted',
            collapsed && 'justify-center px-0',
          )}
        >
          <UserAvatar session={session} />
          {!collapsed && (
            <>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm font-semibold" title={fullName}>{fullName}</span>
                <span className="truncate text-xs text-muted-foreground" title={session.user.email}>{session.user.email}</span>
              </span>
              <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            </>
          )}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side={collapsed ? 'right' : 'top'}
        align={collapsed ? 'end' : 'start'}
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

const SIDEBAR_STORAGE_KEY = 'docket_portal_sidebar_collapsed';

function readSidebarCollapsed(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

// Retain the shared entry point used by the existing portal pages.
export function PortalHeader({ session, activePage, onSignOut, mobileActions }: PortalHeaderProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [desktopCollapsed, setDesktopCollapsed] = useState(readSidebarCollapsed);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const returnFocusRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    document.documentElement.style.setProperty(
      '--portal-sidebar-width',
      desktopCollapsed ? '76px' : '280px',
    );
    try {
      localStorage.setItem(SIDEBAR_STORAGE_KEY, String(desktopCollapsed));
    } catch { /* Optional preference persistence. */ }
  }, [desktopCollapsed]);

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

  const renderSidebarContent = (collapsed: boolean, showDesktopToggle: boolean) => (
    <>
      <div
        className={cn(
          'flex items-center pt-docket-xl',
          collapsed ? 'justify-center px-docket-sm' : 'justify-between gap-docket-sm px-docket-lg',
        )}
      >
        {collapsed && showDesktopToggle ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                aria-label="Expand sidebar"
                aria-expanded={false}
                onClick={() => setDesktopCollapsed(false)}
                className="group/expand grid size-10 shrink-0 place-items-center rounded-lg bg-primary font-display text-xl font-bold text-primary-foreground transition-colors hover:bg-secondary hover:text-primary focus-visible:bg-secondary focus-visible:text-primary focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
              >
                <span className="group-hover/expand:hidden group-focus-visible/expand:hidden" aria-hidden="true">D</span>
                <PanelLeftOpen className="hidden size-5 group-hover/expand:block group-focus-visible/expand:block" aria-hidden="true" />
              </button>
            </TooltipTrigger>
            <TooltipContent side="right">Expand sidebar</TooltipContent>
          </Tooltip>
        ) : (
          <>
            <Brand collapsed={collapsed} />
            {showDesktopToggle && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Collapse sidebar"
                    aria-expanded={true}
                    onClick={() => setDesktopCollapsed(true)}
                    className="shrink-0 text-muted-foreground hover:text-foreground"
                  >
                    <PanelLeftClose aria-hidden="true" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="right">Collapse sidebar</TooltipContent>
              </Tooltip>
            )}
          </>
        )}
      </div>
      <nav
        aria-label="Portal navigation"
        className={cn(
          'mt-docket-2xl flex flex-col gap-docket-sm',
          collapsed ? 'items-center px-docket-sm' : 'px-docket-md',
        )}
      >
        {navigationItems.map(({ page, label, to, icon: Icon }) => {
          const linkButton = (
            <Button
              key={page}
              asChild
              variant={activePage === page ? 'subtle' : 'ghost'}
              size={collapsed ? 'icon' : 'default'}
              className={collapsed ? 'size-11' : 'justify-start gap-docket-sm'}
            >
              <Link
                to={to}
                aria-label={collapsed ? label : undefined}
                aria-current={activePage === page ? 'page' : undefined}
                onClick={() => setMobileOpen(false)}
              >
                <Icon data-icon={collapsed ? undefined : 'inline-start'} aria-hidden="true" />
                {!collapsed && label}
              </Link>
            </Button>
          );

          if (!collapsed) return linkButton;

          return (
            <Tooltip key={page}>
              <TooltipTrigger asChild>{linkButton}</TooltipTrigger>
              <TooltipContent side="right">{label}</TooltipContent>
            </Tooltip>
          );
        })}
      </nav>
      <div className={cn('mt-auto', collapsed ? 'p-docket-sm' : 'p-docket-md')}>
        <Separator className="mb-docket-md" />
        <ProfileMenu
          session={session}
          collapsed={collapsed}
          onNavigate={() => setMobileOpen(false)}
          onRequestSignOut={requestSignOut}
        />
      </div>
    </>
  );

  return (
    <TooltipProvider delayDuration={300}>
      <aside
        aria-label="Customer portal"
        className={cn(
          'fixed inset-y-0 left-0 z-20 hidden flex-col overflow-x-hidden overflow-y-auto border-r border-border bg-background transition-[width] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none lg:flex',
          desktopCollapsed ? 'w-[76px]' : 'w-[280px]',
        )}
      >
        {renderSidebarContent(desktopCollapsed, true)}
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
            {renderSidebarContent(false, false)}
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
    </TooltipProvider>
  );
}
