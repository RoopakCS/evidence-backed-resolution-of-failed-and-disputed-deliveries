import { useMemo, useState } from 'react'
import { Search, ShieldCheck, UserPlus, Users } from 'lucide-react'
import type { DriverProfile, UserProfile } from '@/api/admin-api'
import { CreateDriverForm } from '@/components/create-driver-form'
import { StatusBadge } from '@/components/status-badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty'
import { Input } from '@/components/ui/input'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'

export function DriversView({
  driverAccounts,
  ready,
  loading,
  busy,
  onBusyChange,
  onCreated,
  onVerifyDriver,
  onError,
}: {
  driverAccounts: Array<UserProfile & { profile?: DriverProfile }>
  ready: boolean
  loading: boolean
  busy: boolean
  onBusyChange: (busy: boolean) => void
  onCreated: (user: UserProfile) => Promise<void>
  onVerifyDriver: (userId: string) => void
  onError: (error: unknown) => void
}) {
  const [search, setSearch] = useState('')
  const [createOpen, setCreateOpen] = useState(false)

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return driverAccounts
    return driverAccounts.filter((account) => {
      const text = [
        account.firstName,
        account.lastName,
        account.email,
        account.profile?.licenseNumber,
        account.profile?.vehicleRegistrationNumber,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
      return text.includes(q)
    })
  }, [driverAccounts, search])

  return (
    <div className="flex flex-col gap-docket-lg">
      <div className="flex flex-wrap items-start justify-between gap-docket-md">
        <div className="flex flex-col gap-docket-xs">
          <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground">
            Drivers ({driverAccounts.length})
          </h1>
          <p className="text-sm text-muted-foreground">
            Provision driver accounts, review licence and vehicle details, and verify drivers for dispatch.
          </p>
        </div>

        <Button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="min-h-11"
        >
          <UserPlus data-icon="inline-start" aria-hidden="true" />
          <span>Create driver account</span>
        </Button>
      </div>

      <Card className="rounded-2xl shadow-card">
        <CardHeader className="gap-docket-md">
          <div className="flex flex-wrap items-center justify-between gap-docket-md">
            <div>
              <CardTitle className="font-heading text-lg font-semibold">
                Driver accounts
              </CardTitle>
              <CardDescription>
                Review licence and vehicle details before marking a driver verified.
              </CardDescription>
            </div>
            <div className="relative w-full sm:w-72">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                type="search"
                aria-label="Filter drivers"
                placeholder="Search name, email, or plate…"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                className="min-h-11 pl-9"
              />
            </div>
          </div>
        </CardHeader>

        <CardContent>
          {filtered.length === 0 ? (
            <Empty className="min-h-56 border">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <Users aria-hidden="true" />
                </EmptyMedia>
                <EmptyTitle>
                  {loading ? 'Loading drivers…' : 'No driver accounts found'}
                </EmptyTitle>
                <EmptyDescription>
                  {search
                    ? 'Try clearing your search query.'
                    : 'Create a driver account to send an activation invitation.'}
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-border">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/60">
                    <TableHead>Driver</TableHead>
                    <TableHead>Licence &amp; Vehicle</TableHead>
                    <TableHead>Verification &amp; Availability</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((account) => (
                    <TableRow key={account.id}>
                      <TableCell>
                        <div className="font-semibold text-foreground">
                          {account.firstName} {account.lastName}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {account.email}
                        </div>
                      </TableCell>
                      <TableCell>
                        {account.profile ? (
                          <div>
                            <div className="font-medium text-foreground">
                              {account.profile.licenseNumber}
                            </div>
                            <div className="text-xs text-muted-foreground">
                              {account.profile.vehicleType} ·{' '}
                              {account.profile.vehicleRegistrationNumber}
                            </div>
                          </div>
                        ) : (
                          <span className="text-xs text-muted-foreground">
                            Profile missing
                          </span>
                        )}
                      </TableCell>
                      <TableCell>
                        {account.profile ? (
                          <div className="flex flex-wrap items-center gap-docket-xs">
                            <StatusBadge status={account.profile.verificationStatus} />
                            <StatusBadge status={account.profile.availabilityStatus} />
                          </div>
                        ) : (
                          <StatusBadge status="Pending" />
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        {account.profile &&
                        account.profile.verificationStatus !== 'Verified' ? (
                          <Button
                            type="button"
                            size="sm"
                            disabled={busy || !ready}
                            onClick={() => onVerifyDriver(account.id)}
                            className="min-h-10"
                          >
                            <ShieldCheck data-icon="inline-start" aria-hidden="true" />
                            <span>Verify reviewed driver</span>
                          </Button>
                        ) : account.profile ? (
                          <span className="text-xs font-medium text-muted-foreground">
                            Verified
                          </span>
                        ) : (
                          <span className="text-xs text-muted-foreground">
                            Driver must complete profile
                          </span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <Sheet open={createOpen} onOpenChange={setCreateOpen}>
        <SheetContent className="flex flex-col sm:max-w-lg">
          <SheetHeader>
            <SheetTitle>Create driver account</SheetTitle>
            <SheetDescription>
              Create a driver login with licence and vehicle details. Review the account in the list before verifying it.
            </SheetDescription>
          </SheetHeader>
          <div className="flex-1 overflow-y-auto px-4 pb-4">
            <CreateDriverForm
              disabled={busy || loading}
              onBusyChange={onBusyChange}
              onError={onError}
              onCreated={async (user) => {
                setCreateOpen(false)
                await onCreated(user)
              }}
            />
          </div>
        </SheetContent>
      </Sheet>
    </div>
  )
}
