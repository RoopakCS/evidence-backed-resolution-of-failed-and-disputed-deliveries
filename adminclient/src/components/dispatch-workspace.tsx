import { useState, type FormEvent } from 'react'
import {
  Eye,
  Package,
  PackagePlus,
  Search,
  ShieldAlert,
  Truck,
} from 'lucide-react'
import type { Shipment, ShipmentDetail } from '@/api/admin-api'
import type { AvailableDriver, DispatchRecord } from '@/api/dispatch-api'
import { CreateShipmentSheet } from '@/components/create-shipment-sheet'
import { ShipmentWorkspaceSheet } from '@/components/shipment-workspace-sheet'
import { StatusBadge } from '@/components/status-badge'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty'
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  NativeSelect,
  NativeSelectOption,
} from '@/components/ui/native-select'
import { Separator } from '@/components/ui/separator'
import { Spinner } from '@/components/ui/spinner'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { cn } from 'cn'

export function DispatchWorkspace({
  shipments,
  available,
  visible,
  dispatchByShipment,
  drivers,
  search,
  onSearchChange,
  onlyReady,
  onOnlyReadyChange,
  shipmentId,
  onSelectShipment,
  selected,
  detail,
  detailError,
  assignable,
  driverId,
  onDriverChange,
  worker,
  date,
  onDateChange,
  ready,
  loading,
  busy,
  onAssign,
  onRefresh,
  onUnauthorized,
}: {
  shipments: Shipment[]
  available: Shipment[]
  visible: Shipment[]
  dispatchByShipment: Map<string, DispatchRecord>
  drivers: AvailableDriver[]
  search: string
  onSearchChange: (value: string) => void
  onlyReady: boolean
  onOnlyReadyChange: (value: boolean) => void
  shipmentId: string
  onSelectShipment: (id: string) => void
  selected?: Shipment
  detail?: ShipmentDetail
  detailError: string
  assignable?: boolean
  driverId: string
  onDriverChange: (id: string) => void
  worker?: AvailableDriver
  date: string
  onDateChange: (value: string) => void
  ready: boolean
  loading: boolean
  busy: boolean
  onAssign: (event: FormEvent<HTMLFormElement>) => void
  onRefresh: () => Promise<void>
  onUnauthorized: () => void
}) {
  const [createOpen, setCreateOpen] = useState(false)
  const [inspectShipment, setInspectShipment] = useState<Shipment | null>(null)

  return (
    <div className="flex flex-col gap-docket-lg">
      <div className="flex flex-wrap items-start justify-between gap-docket-md">
        <div className="flex flex-col gap-docket-xs">
          <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground">
            Dispatch &amp; shipments
          </h1>
          <p className="text-sm text-muted-foreground">
            Select an eligible shipment, review customer requirements, and assign an available verified driver.
          </p>
        </div>
        <Button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="min-h-11"
        >
          <PackagePlus data-icon="inline-start" aria-hidden="true" />
          <span>Create shipment</span>
        </Button>
      </div>

      <div className="grid gap-docket-lg lg:grid-cols-12">
        {/* Shipments Table */}
        <Card className="rounded-2xl shadow-card lg:col-span-7 xl:col-span-8">
          <CardHeader className="gap-docket-md">
            <div className="flex flex-wrap items-center justify-between gap-docket-sm">
              <div>
                <CardTitle className="font-heading text-lg font-semibold">
                  Shipments ({available.length} ready)
                </CardTitle>
                <CardDescription>
                  {shipments.length} total shipments loaded across all stages.
                </CardDescription>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-docket-md">
              <div className="relative min-w-60 flex-1">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  type="search"
                  aria-label="Find shipment"
                  placeholder="Tracking number, recipient or city"
                  value={search}
                  onChange={(event) => onSearchChange(event.target.value)}
                  className="min-h-11 pl-9"
                />
              </div>

              <Label
                htmlFor="only-ready-shipments"
                className="flex min-h-11 cursor-pointer items-center gap-docket-sm rounded-xl border border-border bg-background px-3 text-sm font-medium text-foreground"
              >
                <Checkbox
                  id="only-ready-shipments"
                  checked={onlyReady}
                  onCheckedChange={(checked) => onOnlyReadyChange(checked === true)}
                />
                <span>Show only shipments ready to assign</span>
              </Label>
            </div>
          </CardHeader>

          <CardContent>
            {visible.length === 0 ? (
              <Empty className="min-h-56 border">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <Package aria-hidden="true" />
                  </EmptyMedia>
                  <EmptyTitle>
                    {loading
                      ? 'Loading shipments…'
                      : !ready
                        ? 'Shipments not loaded'
                        : onlyReady
                          ? 'No shipments are ready to assign'
                          : 'No matching shipments'}
                  </EmptyTitle>
                  <EmptyDescription>
                    {onlyReady
                      ? 'Uncheck the ready filter to inspect active, delivered, or held shipments.'
                      : 'Try clearing your search filter or create a new shipment.'}
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-border">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/60">
                      <TableHead>Shipment</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {visible.map((shipment) => {
                      const record = dispatchByShipment.get(shipment.id)
                      const isSelected = shipment.id === shipmentId
                      const eligible =
                        !record?.deliveryHeld &&
                        (record
                          ? record.stage === 'AwaitingReassignment'
                          : ['Created', 'Pending', 'InTransit', 'OutForDelivery', 'Rescheduled'].includes(
                              shipment.status,
                            ))

                      return (
                        <TableRow
                          key={shipment.id}
                          aria-selected={isSelected}
                          className={cn(isSelected && 'bg-secondary/60')}
                        >
                          <TableCell>
                            <div className="font-semibold text-foreground">
                              {shipment.trackingNumber}
                            </div>
                            <div className="text-xs text-muted-foreground">
                              {shipment.recipientName} · {shipment.city}
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="flex flex-col items-start gap-1">
                              <StatusBadge status={record?.stage ?? shipment.status} />
                              {record?.deliveryHeld && (
                                <span className="inline-flex items-center gap-1 text-xs font-medium text-destructive">
                                  <ShieldAlert className="size-3" aria-hidden="true" />
                                  Delivery held for ticket resolution
                                </span>
                              )}
                            </div>
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex items-center justify-end gap-docket-xs">
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => setInspectShipment(shipment)}
                                className="min-h-9"
                                title="Inspect full shipment workspace"
                              >
                                <Eye data-icon="inline-start" aria-hidden="true" />
                                <span>Inspect</span>
                              </Button>
                              <Button
                                type="button"
                                variant={isSelected ? 'default' : 'outline'}
                                size="sm"
                                disabled={!ready || busy || !eligible}
                                onClick={() => onSelectShipment(shipment.id)}
                                className="min-h-9"
                              >
                                {isSelected
                                  ? 'Selected'
                                  : eligible
                                    ? 'Select'
                                    : 'Unavailable'}
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Assignment Panel */}
        <Card className="h-fit rounded-2xl shadow-card lg:sticky lg:top-20 lg:col-span-5 xl:col-span-4">
          <CardHeader>
            <CardTitle className="flex items-center gap-docket-sm font-heading text-lg font-semibold">
              <Truck className="size-5 text-primary" aria-hidden="true" />
              <span>Assign delivery</span>
            </CardTitle>
            <CardDescription>
              Dispatch verified, available drivers with idempotent retry protection.
            </CardDescription>
          </CardHeader>

          <CardContent>
            {!selected ? (
              <Empty className="min-h-48 border">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <Truck aria-hidden="true" />
                  </EmptyMedia>
                  <EmptyTitle>No shipment selected</EmptyTitle>
                  <EmptyDescription>
                    Select a ready shipment from the table to review requirements and assign a driver.
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : (
              <form onSubmit={onAssign} className="flex flex-col gap-docket-md">
                <div className="flex flex-col gap-docket-xs rounded-xl border border-border bg-muted/40 p-docket-md">
                  <div className="flex items-center justify-between gap-docket-sm">
                    <span className="font-heading text-base font-bold text-foreground">
                      {selected.trackingNumber}
                    </span>
                    <StatusBadge status={dispatchByShipment.get(selected.id)?.stage ?? selected.status} />
                  </div>
                  <p className="text-sm font-medium text-foreground">
                    {selected.recipientName}
                  </p>

                  {!detail ? (
                    <p className="text-xs text-muted-foreground">
                      {detailError || 'Loading shipment details…'}
                    </p>
                  ) : (
                    <div className="flex flex-col gap-docket-xs text-xs text-muted-foreground">
                      <p>
                        {[
                          detail.addressLine1,
                          detail.addressLine2,
                          detail.city,
                          detail.postalCode,
                        ]
                          .filter(Boolean)
                          .join(', ')}
                      </p>
                      <Separator className="my-1" />
                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-foreground">
                        <span>
                          Signature:{' '}
                          <strong>
                            {detail.requireRecipientSignature ? 'Required' : 'Not required'}
                          </strong>
                        </span>
                        <span>
                          ID verification:{' '}
                          <strong>
                            {detail.requireRecipientIdVerification ? 'Required' : 'Not required'}
                          </strong>
                        </span>
                      </div>
                      {detail.instructions.length > 0 && (
                        <p className="text-primary">
                          {detail.instructions.length} customer delivery instruction
                          {detail.instructions.length === 1 ? '' : 's'} attached
                        </p>
                      )}
                    </div>
                  )}
                </div>

                <fieldset disabled={busy || !ready} className="flex flex-col gap-docket-md">
                  <FieldGroup className="gap-docket-md">
                    <Field>
                      <FieldLabel htmlFor="assign-driver-select">Available driver</FieldLabel>
                      <NativeSelect
                        id="assign-driver-select"
                        required
                        value={driverId}
                        onChange={(event) => onDriverChange(event.target.value)}
                      >
                        <NativeSelectOption value="">Choose a driver</NativeSelectOption>
                        {drivers.map((driver) => (
                          <NativeSelectOption key={driver.id} value={driver.id}>
                            {driver.firstName} {driver.lastName} — {driver.email}
                          </NativeSelectOption>
                        ))}
                      </NativeSelect>
                      {!drivers.length && (
                        <FieldDescription>
                          No available, verified drivers. Drivers can mark themselves Available in the Driver app.
                        </FieldDescription>
                      )}
                      {worker && (
                        <FieldDescription>
                          {worker.vehicleType} · {worker.vehicleRegistrationNumber}
                        </FieldDescription>
                      )}
                    </Field>

                    <Field>
                      <FieldLabel htmlFor="assign-delivery-date">Delivery date (UTC)</FieldLabel>
                      <Input
                        id="assign-delivery-date"
                        type="date"
                        required
                        value={date}
                        onChange={(event) => onDateChange(event.target.value)}
                        className="min-h-11"
                      />
                    </Field>

                    <Button
                      type="submit"
                      disabled={!detail || !worker || !assignable || !date || busy}
                      className="min-h-11 w-full"
                    >
                      {busy && <Spinner data-icon="inline-start" aria-hidden="true" />}
                      {busy ? 'Assigning…' : 'Assign shipment'}
                    </Button>
                  </FieldGroup>
                </fieldset>

                {!assignable && (
                  <Alert variant="destructive">
                    <AlertTitle>Shipment unavailable</AlertTitle>
                    <AlertDescription>
                      This shipment is no longer ready to assign. Refresh to see its current status.
                    </AlertDescription>
                  </Alert>
                )}
              </form>
            )}
          </CardContent>
        </Card>
      </div>

      <CreateShipmentSheet
        open={createOpen}
        onOpenChange={setCreateOpen}
        onCreated={() => void onRefresh()}
        onUnauthorized={onUnauthorized}
      />

      <ShipmentWorkspaceSheet
        shipment={inspectShipment}
        open={inspectShipment !== null}
        onOpenChange={(open) => {
          if (!open) setInspectShipment(null)
        }}
        onShipmentChanged={() => void onRefresh()}
        onUnauthorized={onUnauthorized}
      />
    </div>
  )
}
