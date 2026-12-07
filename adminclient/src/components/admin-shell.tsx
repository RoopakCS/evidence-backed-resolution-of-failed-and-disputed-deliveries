import type { ReactNode } from 'react'
import {
  ChevronsUpDown,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  RefreshCw,
  RotateCcw,
  Search,
  Sliders,
  Truck,
  UserCog,
  Users,
} from 'lucide-react'
import type { AdminUser } from '@/api/admin-api'
import { DocketLogo } from '@/components/docket-logo'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Separator } from '@/components/ui/separator'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from '@/components/ui/sidebar'
import { Spinner } from '@/components/ui/spinner'

export type AdminViewId =
  | 'overview'
  | 'dispatch'
  | 'hub-returns'
  | 'drivers'
  | 'tickets'
  | 'rules'
  | 'tracking'
  | 'account'

interface NavItem {
  id: AdminViewId
  label: string
  icon: typeof LayoutDashboard
  badge?: number
}

const viewTitles: Record<AdminViewId, { group: string; title: string }> = {
  overview: { group: 'Operations', title: 'Overview' },
  dispatch: { group: 'Operations', title: 'Dispatch & Shipments' },
  'hub-returns': { group: 'Operations', title: 'Hub Returns' },
  drivers: { group: 'Operations', title: 'Drivers' },
  tickets: { group: 'Support & Rules', title: 'Support Tickets' },
  rules: { group: 'Support & Rules', title: 'Exception Rules' },
  tracking: { group: 'Tools', title: 'Tracking Lookup' },
  account: { group: 'Account', title: 'Account & Profile' },
}

function NavMenuItem({
  item,
  isActive,
  onSelect,
}: {
  item: NavItem
  isActive: boolean
  onSelect: (id: AdminViewId) => void
}) {
  const { isMobile, setOpenMobile } = useSidebar()
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        isActive={isActive}
        tooltip={item.label}
        className="hover:bg-docket-surface-hover hover:text-sidebar-foreground data-active:hover:bg-sidebar-accent data-active:hover:text-sidebar-accent-foreground"
        onClick={() => {
          onSelect(item.id)
          if (isMobile) setOpenMobile(false)
        }}
      >
        <item.icon aria-hidden="true" />
        <span>{item.label}</span>
      </SidebarMenuButton>
      {item.badge !== undefined && (
        <SidebarMenuBadge>{item.badge}</SidebarMenuBadge>
      )}
    </SidebarMenuItem>
  )
}

export function AdminShell({
  user,
  activeView,
  onSelectView,
  onRefresh,
  onSignOut,
  loading,
  busy,
  counts,
  children,
}: {
  user: AdminUser
  activeView: AdminViewId
  onSelectView: (view: AdminViewId) => void
  onRefresh?: () => void
  onSignOut: () => void
  loading?: boolean
  busy?: boolean
  counts: {
    readyShipments: number
    hubReturns: number
    pendingDrivers: number
    openTickets: number
  }
  children: ReactNode
}) {
  const isSupportAgent = user.role === 'SupportAgent'

  const opsItems: NavItem[] = isSupportAgent
    ? []
    : [
        { id: 'overview', label: 'Overview', icon: LayoutDashboard },
        {
          id: 'dispatch',
          label: 'Dispatch & Shipments',
          icon: Truck,
          badge: counts.readyShipments > 0 ? counts.readyShipments : undefined,
        },
        {
          id: 'hub-returns',
          label: 'Hub Returns',
          icon: RotateCcw,
          badge: counts.hubReturns > 0 ? counts.hubReturns : undefined,
        },
        {
          id: 'drivers',
          label: 'Drivers',
          icon: Users,
          badge: counts.pendingDrivers > 0 ? counts.pendingDrivers : undefined,
        },
      ]

  const supportItems: NavItem[] = isSupportAgent
    ? [
        {
          id: 'tickets',
          label: 'Support Tickets',
          icon: LifeBuoy,
          badge: counts.openTickets > 0 ? counts.openTickets : undefined,
        },
      ]
    : [
        {
          id: 'tickets',
          label: 'Support Tickets',
          icon: LifeBuoy,
          badge: counts.openTickets > 0 ? counts.openTickets : undefined,
        },
        { id: 'rules', label: 'Exception Rules', icon: Sliders },
      ]

  const toolItems: NavItem[] = [
    { id: 'tracking', label: 'Tracking Lookup', icon: Search },
  ]

  const initials =
    `${user.firstName?.[0] ?? ''}${user.lastName?.[0] ?? ''}`.toUpperCase() || 'AD'
  const currentMeta = viewTitles[activeView]

  return (
    <SidebarProvider>
      <Sidebar>
        <SidebarHeader className="border-b border-sidebar-border px-3 py-3">
          <div className="flex items-center gap-docket-sm">
            <DocketLogo className="size-7" />
            <div className="flex min-w-0 flex-col group-data-[collapsible=icon]:hidden">
              <span className="truncate font-heading text-sm font-semibold leading-none text-sidebar-foreground">
                {isSupportAgent ? 'Docket Support' : 'Docket Admin'}
              </span>
            </div>
          </div>
        </SidebarHeader>

        <SidebarContent>
          {opsItems.length > 0 && (
            <SidebarGroup>
              <SidebarGroupLabel>Operations</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu className="gap-1">
                  {opsItems.map((item) => (
                    <NavMenuItem
                      key={item.id}
                      item={item}
                      isActive={activeView === item.id}
                      onSelect={onSelectView}
                    />
                  ))}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          )}

          <SidebarGroup>
            <SidebarGroupLabel>Support &amp; Rules</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu className="gap-1">
                {supportItems.map((item) => (
                  <NavMenuItem
                    key={item.id}
                    item={item}
                    isActive={activeView === item.id}
                    onSelect={onSelectView}
                  />
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>

          <SidebarGroup>
            <SidebarGroupLabel>Tools</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu className="gap-1">
                {toolItems.map((item) => (
                  <NavMenuItem
                    key={item.id}
                    item={item}
                    isActive={activeView === item.id}
                    onSelect={onSelectView}
                  />
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>

        <SidebarFooter className="border-t border-sidebar-border p-2">
          <SidebarMenu>
            <SidebarMenuItem>
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <SidebarMenuButton
                      size="lg"
                      className="data-open:bg-sidebar-accent data-open:text-sidebar-accent-foreground"
                    />
                  }
                >
                  <Avatar className="size-8 shrink-0 rounded-lg">
                    <AvatarFallback className="rounded-lg bg-secondary text-xs font-semibold text-secondary-foreground">
                      {initials}
                    </AvatarFallback>
                  </Avatar>
                  <div className="grid min-w-0 flex-1 text-left text-sm leading-tight group-data-[collapsible=icon]:hidden">
                    <span className="truncate font-medium text-foreground">
                      {user.firstName} {user.lastName}
                    </span>
                    <span className="truncate text-xs text-muted-foreground">
                      {user.email}
                    </span>
                  </div>
                  <ChevronsUpDown className="ml-auto size-4 shrink-0 text-muted-foreground group-data-[collapsible=icon]:hidden" aria-hidden="true" />
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  side="top"
                  align="end"
                  sideOffset={4}
                  className="w-(--anchor-width) min-w-56 rounded-lg"
                >
                  <DropdownMenuGroup>
                    <DropdownMenuLabel className="p-0 font-normal">
                      <div className="flex items-center gap-2 px-1.5 py-1.5 text-left text-sm">
                        <Avatar className="size-8 shrink-0 rounded-lg">
                          <AvatarFallback className="rounded-lg bg-secondary text-xs font-semibold text-secondary-foreground">
                            {initials}
                          </AvatarFallback>
                        </Avatar>
                        <div className="grid min-w-0 flex-1 text-left text-sm leading-tight">
                          <span className="truncate font-medium text-foreground">
                            {user.firstName} {user.lastName}
                          </span>
                          <span className="truncate text-xs text-muted-foreground">
                            {user.email}
                          </span>
                        </div>
                      </div>
                    </DropdownMenuLabel>
                  </DropdownMenuGroup>
                  <DropdownMenuSeparator />
                  <DropdownMenuGroup>
                    <DropdownMenuItem onClick={() => onSelectView('account')}>
                      <UserCog aria-hidden="true" />
                      <span>Account &amp; profile</span>
                    </DropdownMenuItem>
                  </DropdownMenuGroup>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={onSignOut} disabled={busy}>
                    <LogOut aria-hidden="true" />
                    <span>Sign out</span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarFooter>
      </Sidebar>

      <SidebarInset className="min-w-0 bg-page-background">
        <header className="sticky top-0 z-10 flex min-h-16 shrink-0 items-center justify-between gap-docket-md border-b border-border bg-card/95 px-docket-md backdrop-blur-xs sm:px-docket-lg">
          <div className="flex min-w-0 items-center gap-docket-sm">
            <SidebarTrigger className="md:hidden" />
            <Separator orientation="vertical" className="h-5 md:hidden" />
            <Breadcrumb>
              <BreadcrumbList>
                <BreadcrumbItem className="hidden sm:inline-flex">
                  <span className="text-muted-foreground">{currentMeta.group}</span>
                </BreadcrumbItem>
                <BreadcrumbSeparator className="hidden sm:inline-flex" />
                <BreadcrumbItem>
                  <BreadcrumbPage className="font-heading font-semibold">
                    {currentMeta.title}
                  </BreadcrumbPage>
                </BreadcrumbItem>
              </BreadcrumbList>
            </Breadcrumb>
          </div>

          <div className="flex items-center gap-docket-sm">
            {onRefresh && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={loading || busy}
                onClick={onRefresh}
              >
                {loading ? (
                  <Spinner data-icon="inline-start" aria-hidden="true" />
                ) : (
                  <RefreshCw data-icon="inline-start" aria-hidden="true" />
                )}
                <span>Refresh</span>
              </Button>
            )}
          </div>
        </header>

        <div className="flex flex-1 flex-col gap-docket-lg p-docket-md sm:p-docket-lg">
          {children}
        </div>
      </SidebarInset>
    </SidebarProvider>
  )
}
