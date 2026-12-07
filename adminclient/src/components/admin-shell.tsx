import type { ReactNode } from 'react'
import {
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  PackageCheck,
  RefreshCw,
  RotateCcw,
  Search,
  Sliders,
  Truck,
  UserCog,
  Users,
} from 'lucide-react'
import type { AdminUser } from '@/api/admin-api'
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
  SidebarRail,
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
  onOpenProfile,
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
  onOpenProfile?: () => void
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
      <Sidebar collapsible="icon">
        <SidebarHeader className="border-b border-sidebar-border px-3 py-3">
          <div className="flex items-center gap-docket-sm">
            <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <PackageCheck className="size-4" aria-hidden="true" />
            </div>
            <div className="flex min-w-0 flex-col group-data-[collapsible=icon]:hidden">
              <span className="truncate font-heading text-sm font-semibold leading-none text-sidebar-foreground">
                docket
              </span>
              <span className="truncate text-[11px] font-medium text-muted-foreground">
                {isSupportAgent ? 'Support Console' : 'Operations Admin'}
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
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  variant="ghost"
                  className="h-auto w-full justify-start gap-docket-sm px-2 py-2 text-left"
                />
              }
            >
              <Avatar className="size-8 shrink-0">
                <AvatarFallback className="bg-secondary text-xs font-semibold text-secondary-foreground">
                  {initials}
                </AvatarFallback>
              </Avatar>
              <div className="flex min-w-0 flex-1 flex-col group-data-[collapsible=icon]:hidden">
                <span className="truncate text-sm font-medium text-foreground">
                  {user.firstName} {user.lastName}
                </span>
                <span className="truncate text-xs text-muted-foreground">
                  {user.email}
                </span>
              </div>
            </DropdownMenuTrigger>
            <DropdownMenuContent side="top" align="start" className="w-56">
              <DropdownMenuLabel className="flex flex-col">
                <span className="text-sm font-medium">
                  {user.firstName} {user.lastName}
                </span>
                <span className="text-xs font-normal text-muted-foreground">
                  {user.role}
                </span>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                {onOpenProfile && (
                  <DropdownMenuItem onClick={onOpenProfile}>
                    <UserCog aria-hidden="true" />
                    <span>Account &amp; profile</span>
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem onClick={onSignOut} disabled={busy}>
                  <LogOut aria-hidden="true" />
                  <span>Sign out</span>
                </DropdownMenuItem>
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </SidebarFooter>
        <SidebarRail />
      </Sidebar>

      <SidebarInset className="min-w-0 bg-page-background">
        <header className="sticky top-0 z-10 flex min-h-16 shrink-0 items-center justify-between gap-docket-md border-b border-border bg-card/95 px-docket-md backdrop-blur-xs sm:px-docket-lg">
          <div className="flex min-w-0 items-center gap-docket-sm">
            <SidebarTrigger />
            <Separator orientation="vertical" className="h-5" />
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
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={onSignOut}
            >
              <LogOut data-icon="inline-start" aria-hidden="true" />
              <span className="hidden sm:inline">Sign out</span>
            </Button>
          </div>
        </header>

        <div className="flex flex-1 flex-col gap-docket-lg p-docket-md sm:p-docket-lg">
          {children}
        </div>
      </SidebarInset>
    </SidebarProvider>
  )
}
