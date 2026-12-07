import { PackageCheck, RotateCcw } from 'lucide-react'
import type { DispatchRecord } from '@/api/dispatch-api'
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
import { Spinner } from '@/components/ui/spinner'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'

export function HubReturnsView({
  hubReturns,
  ready,
  busy,
  onHubAction,
}: {
  hubReturns: DispatchRecord[]
  ready: boolean
  busy: boolean
  onHubAction: (record: DispatchRecord) => void
}) {
  return (
    <div className="flex flex-col gap-docket-lg">
      <div className="flex flex-col gap-docket-xs">
        <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground">
          Hub returns ({hubReturns.length})
        </h1>
        <p className="text-sm text-muted-foreground">
          Confirm receipt only after the parcel physically arrives at the hub, then release it for dispatch reassignment.
        </p>
      </div>

      <Card className="rounded-2xl shadow-card">
        <CardHeader>
          <CardTitle className="font-heading text-lg font-semibold">
            Return processing queue
          </CardTitle>
          <CardDescription>
            Parcels in Awaiting Return must be checked in before they can be released for a new driver assignment.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {hubReturns.length === 0 ? (
            <Empty className="min-h-56 border">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <PackageCheck aria-hidden="true" />
                </EmptyMedia>
                <EmptyTitle>No parcels awaiting hub processing</EmptyTitle>
                <EmptyDescription>
                  Failed or returned parcels requiring hub intake will appear here.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-border">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/60">
                    <TableHead>Tracking number</TableHead>
                    <TableHead>Recipient</TableHead>
                    <TableHead>Stage</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {hubReturns.map((record) => (
                    <TableRow key={record.shipmentId}>
                      <TableCell className="font-semibold text-foreground">
                        {record.trackingNumber}
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {record.recipientName}
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={record.stage} />
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          type="button"
                          variant={
                            record.stage === 'AwaitingReturn' ? 'default' : 'outline'
                          }
                          size="sm"
                          disabled={!ready || busy}
                          onClick={() => onHubAction(record)}
                          className="min-h-10"
                        >
                          {busy ? (
                            <Spinner data-icon="inline-start" aria-hidden="true" />
                          ) : (
                            <RotateCcw data-icon="inline-start" aria-hidden="true" />
                          )}
                          <span>
                            {record.stage === 'AwaitingReturn'
                              ? 'Confirm parcel received at hub'
                              : 'Release for reassignment'}
                          </span>
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
