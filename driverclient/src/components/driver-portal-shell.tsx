import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  CheckCircle2,
  ChevronsUpDown,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  RotateCcw,
  Route,
  Truck,
} from 'lucide-react'
import type { DriverUser } from '@/api/driverApi'
import { Alert, AlertDescription } from '@/components/ui/alert'
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Separator } from '@/components/ui/separator'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'

export type RouteFilter = 'all' | 'remaining' | 'failed' | 'delivered'

interface DriverPortalShellProps {
  user: DriverUser
  activeFilter: RouteFilter
  counts: {
    all: number
    remaining: number
    failed: number
    delivered: number
  }
  onSelectFilter: (filter: RouteFilter) => void
  onSignOut: () => Promise<void> | void
  mobileActions?: ReactNode
  children: ReactNode
}

const SIDEBAR_STORAGE_KEY = 'docket_driver_sidebar_collapsed'

function readSidebarCollapsed(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_STORAGE_KEY) === 'true'
  } catch {
    return false
  }
}

function Brand({
  collapsed = false,
  onClick,
}: {
  collapsed?: boolean
  onClick?: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={collapsed ? 'Docket Driver route' : undefined}
      className={cn(
        'flex items-center gap-docket-sm rounded-lg text-left focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
        collapsed && 'justify-center',
      )}
    >
      <span
        className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary font-display text-xl font-bold text-primary-foreground"
        aria-hidden="true"
      >
        D
      </span>
      {!collapsed && (
        <span className="flex items-center gap-2">
          <span className="font-display text-xl font-bold tracking-tight text-foreground">
            Docket
          </span>
          <Badge variant="outline">Driver</Badge>
        </span>
      )}
    </button>
  )
}

function UserAvatar({
  user,
  large = false,
}: {
  user: DriverUser
  large?: boolean
}) {
  const initials =
    [user.firstName, user.lastName]
      .map((name) => Array.from(name.trim())[0] ?? '')
      .join('')
      .toLocaleUpperCase() ||
    Array.from(user.email)[0]?.toLocaleUpperCase() ||
    '?'

  return (
    <Avatar
      className={cn('shrink-0', large ? 'size-12' : 'size-10')}
      aria-hidden="true"
    >
      <AvatarFallback>{initials}</AvatarFallback>
    </Avatar>
  )
}

function ProfileMenu({
  user,
  collapsed = false,
  onRequestSignOut,
}: {
  user: DriverUser
  collapsed?: boolean
  onRequestSignOut: (trigger: HTMLButtonElement | null) => void
}) {
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const fullName = `${user.firstName} ${user.lastName}`.trim() || user.email

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger
        ref={triggerRef}
        type="button"
        aria-label={`Account options for ${fullName}`}
        title={collapsed ? fullName : undefined}
        className={cn(
          'flex w-full items-center gap-docket-sm rounded-lg p-docket-sm text-left outline-none hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 data-popup-open:bg-muted',
          collapsed && 'justify-center px-0',
        )}
      >
        <UserAvatar user={user} />
        {!collapsed && (
          <>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-sm font-semibold" title={fullName}>
                {fullName}
              </span>
              <span
                className="truncate text-xs text-muted-foreground"
                title={user.email}
              >
                {user.email}
              </span>
            </span>
            <ChevronsUpDown
              className="size-4 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
          </>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side={collapsed ? 'right' : 'top'}
        align={collapsed ? 'end' : 'start'}
        sideOffset={12}
        className="w-[304px] max-w-[calc(100vw-24px)]"
      >
        <div className="flex items-center gap-docket-md p-docket-sm">
          <UserAvatar user={user} large />
          <div className="flex min-w-0 flex-1 flex-col gap-docket-xs">
            <p className="truncate text-sm font-semibold" title={fullName}>
              {fullName}
            </p>
            <p
              className="truncate text-xs text-muted-foreground"
              title={user.email}
            >
              {user.email}
            </p>
            <Badge>{user.role || 'Driver'}</Badge>
          </div>
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuItem
            variant="destructive"
            onClick={() => {
              setOpen(false)
              onRequestSignOut(triggerRef.current)
            }}
          >
            <LogOut aria-hidden="true" />
            Sign out
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function DriverPortalShell({
  user,
  activeFilter,
  counts,
  onSelectFilter,
  onSignOut,
  mobileActions,
  children,
}: DriverPortalShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false)
  const [desktopCollapsed, setDesktopCollapsed] = useState(readSidebarCollapsed)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [isSigningOut, setIsSigningOut] = useState(false)
  const [signOutError, setSignOutError] = useState<string | null>(null)
  const returnFocusRef = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    document.documentElement.style.setProperty(
      '--portal-sidebar-width',
      desktopCollapsed ? '76px' : '280px',
    )
    try {
      localStorage.setItem(SIDEBAR_STORAGE_KEY, String(desktopCollapsed))
    } catch {
      /* Optional preference persistence. */
    }
  }, [desktopCollapsed])

  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 64rem)')
    const closeMobileOnDesktop = (event: MediaQueryListEvent) => {
      if (event.matches) setMobileOpen(false)
    }
    desktop.addEventListener('change', closeMobileOnDesktop)
    return () => desktop.removeEventListener('change', closeMobileOnDesktop)
  }, [])

  const navItems: {
    id: RouteFilter
    label: string
    count: number
    icon: typeof Route
  }[] = [
    { id: 'all', label: 'All stops', count: counts.all, icon: Route },
    { id: 'remaining', label: 'To deliver', count: counts.remaining, icon: Truck },
    { id: 'failed', label: 'Needs retry', count: counts.failed, icon: RotateCcw },
    {
      id: 'delivered',
      label: 'Delivered',
      count: counts.delivered,
      icon: CheckCircle2,
    },
  ]

  const requestSignOut = (trigger: HTMLButtonElement | null) => {
    returnFocusRef.current = trigger
    setSignOutError(null)
    setConfirmOpen(true)
  }

  async function handleSignOut() {
    setIsSigningOut(true)
    setSignOutError(null)
    try {
      await onSignOut()
      setConfirmOpen(false)
    } catch {
      setSignOutError('Unable to sign out. Please try again.')
    } finally {
      setIsSigningOut(false)
    }
  }

  const renderSidebarContent = (
    collapsed: boolean,
    showDesktopToggle: boolean,
  ) => (
    <>
      <div
        className={cn(
          'flex items-center pt-docket-xl',
          collapsed
            ? 'justify-center px-docket-sm'
            : 'justify-between gap-docket-sm px-docket-lg',
        )}
      >
        {collapsed && showDesktopToggle ? (
          <Tooltip>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  aria-label="Expand sidebar"
                  aria-expanded={false}
                  onClick={() => setDesktopCollapsed(false)}
                  className="group/expand grid size-10 shrink-0 place-items-center rounded-lg bg-primary font-display text-xl font-bold text-primary-foreground transition-colors hover:bg-secondary hover:text-primary focus-visible:bg-secondary focus-visible:text-primary focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                />
              }
            >
              <span
                className="group-hover/expand:hidden group-focus-visible/expand:hidden"
                aria-hidden="true"
              >
                D
              </span>
              <PanelLeftOpen
                className="hidden size-5 group-hover/expand:block group-focus-visible/expand:block"
                aria-hidden="true"
              />
            </TooltipTrigger>
            <TooltipContent side="right">Expand sidebar</TooltipContent>
          </Tooltip>
        ) : (
          <>
            <Brand
              collapsed={collapsed}
              onClick={() => {
                onSelectFilter('all')
                setMobileOpen(false)
              }}
            />
            {showDesktopToggle && (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label="Collapse sidebar"
                      aria-expanded={true}
                      onClick={() => setDesktopCollapsed(true)}
                      className="shrink-0 text-muted-foreground hover:text-foreground"
                    />
                  }
                >
                  <PanelLeftClose aria-hidden="true" />
                </TooltipTrigger>
                <TooltipContent side="right">Collapse sidebar</TooltipContent>
              </Tooltip>
            )}
          </>
        )}
      </div>

      <nav
        aria-label="Route views"
        className={cn(
          'mt-docket-2xl flex flex-col gap-docket-sm',
          collapsed ? 'items-center px-docket-sm' : 'px-docket-md',
        )}
      >
        {navItems.map(({ id, label, count, icon: Icon }) => {
          const isActive = activeFilter === id
          const button = (
            <Button
              key={id}
              type="button"
              variant={isActive ? 'subtle' : 'ghost'}
              size={collapsed ? 'icon' : 'default'}
              aria-label={collapsed ? `${label} (${count})` : undefined}
              aria-current={isActive ? 'page' : undefined}
              onClick={() => {
                onSelectFilter(id)
                setMobileOpen(false)
              }}
              className={cn(
                collapsed
                  ? 'size-11'
                  : 'w-full justify-between gap-docket-sm',
              )}
            >
              <span className="flex items-center gap-docket-sm">
                <Icon
                  data-icon={collapsed ? undefined : 'inline-start'}
                  aria-hidden="true"
                />
                {!collapsed && <span>{label}</span>}
              </span>
              {!collapsed && (
                <span
                  className={cn(
                    'rounded-md px-2 py-0.5 text-xs font-semibold tabular-nums',
                    isActive
                      ? 'bg-background text-secondary-foreground'
                      : 'bg-muted text-muted-foreground',
                  )}
                >
                  {count}
                </span>
              )}
            </Button>
          )

          if (!collapsed) return button

          return (
            <Tooltip key={id}>
              <TooltipTrigger render={button} />
              <TooltipContent side="right">
                {label} ({count})
              </TooltipContent>
            </Tooltip>
          )
        })}
      </nav>

      <div
        className={cn(
          'mt-auto',
          collapsed ? 'p-docket-sm' : 'p-docket-md',
        )}
      >
        <Separator className="mb-docket-md" />
        <ProfileMenu
          user={user}
          collapsed={collapsed}
          onRequestSignOut={requestSignOut}
        />
      </div>
    </>
  )

  return (
    <TooltipProvider delay={300}>
      <div className="min-h-svh bg-page-background portal-shell">
        <a
          href="#main-content"
          className="sr-only z-50 rounded-xl bg-background px-4 py-3 font-semibold text-foreground focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:ring-[3px] focus:ring-ring/20"
        >
          Skip to content
        </a>

        <aside
          aria-label="Driver portal"
          className={cn(
            'fixed inset-y-0 left-0 z-20 hidden flex-col overflow-x-hidden overflow-y-auto border-r border-border bg-background transition-[width] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none lg:flex',
            desktopCollapsed ? 'w-[76px]' : 'w-[280px]',
          )}
        >
          {renderSidebarContent(desktopCollapsed, true)}
        </aside>

        <header className="sticky top-0 z-30 flex shrink-0 items-center gap-docket-sm border-b border-border bg-page-background/90 px-docket-md py-docket-sm backdrop-blur-sm lg:hidden">
          <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
            <SheetTrigger
              render={
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  aria-label="Open navigation"
                />
              }
            >
              <Menu aria-hidden="true" />
            </SheetTrigger>
            <SheetContent
              side="left"
              showCloseButton={false}
              className="flex max-w-[calc(100vw-32px)] flex-col gap-0 overflow-y-auto p-0 data-[side=left]:w-[280px] data-[side=left]:sm:max-w-[280px]"
            >
              <SheetTitle className="sr-only">
                Driver portal navigation
              </SheetTitle>
              <SheetDescription className="sr-only">
                Route filters and driver account options.
              </SheetDescription>
              {renderSidebarContent(false, false)}
            </SheetContent>
          </Sheet>

          <div className="flex items-center gap-2">
            <span
              className="grid size-8 place-items-center rounded-lg bg-primary font-display text-sm font-bold text-primary-foreground"
              aria-hidden="true"
            >
              D
            </span>
            <span className="font-display text-base font-bold tracking-tight text-foreground">
              Docket
            </span>
          </div>

          {mobileActions && (
            <div className="ml-auto min-w-0">{mobileActions}</div>
          )}
        </header>

        {children}

        <AlertDialog
          open={confirmOpen}
          onOpenChange={(open) => {
            if (!isSigningOut) setConfirmOpen(open)
          }}
        >
          <AlertDialogContent finalFocus={returnFocusRef}>
            <AlertDialogHeader>
              <AlertDialogTitle>Sign out?</AlertDialogTitle>
              <AlertDialogDescription>
                Are you sure you want to sign out of your Docket driver account?
              </AlertDialogDescription>
            </AlertDialogHeader>
            {signOutError && (
              <Alert variant="destructive">
                <AlertDescription>{signOutError}</AlertDescription>
              </Alert>
            )}
            <AlertDialogFooter>
              <AlertDialogClose
                render={
                  <Button type="button" variant="outline" disabled={isSigningOut} />
                }
              >
                Cancel
              </AlertDialogClose>
              <Button
                type="button"
                variant="destructive"
                disabled={isSigningOut}
                onClick={() => {
                  void handleSignOut()
                }}
              >
                {isSigningOut ? 'Signing out…' : 'Sign out'}
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </TooltipProvider>
  )
}
