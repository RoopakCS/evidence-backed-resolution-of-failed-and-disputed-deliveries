import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  LifeBuoy,
  MapPin,
  RefreshCw,
  Search,
  ShieldAlert,
} from 'lucide-react'
import { mutateAdminJson, type ShipmentDetail } from '@/api/admin-api'
import {
  getAttemptProof,
  getChatbotTranscript,
  getTicket,
  getTicketShipment,
  listTickets,
  updateTicketStatus,
  type ChatTranscript,
  type Proof,
  type Ticket,
} from '@/api/ticket-api'
import { SeverityBadge, StatusBadge } from '@/components/status-badge'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
} from '@/components/ui/card'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty'
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import {
  NativeSelect,
  NativeSelectOption,
} from '@/components/ui/native-select'
import { Separator } from '@/components/ui/separator'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { Spinner } from '@/components/ui/spinner'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'

export function TicketWorkspace({
  onTicketsLoaded,
}: {
  onTicketsLoaded?: (tickets: Ticket[]) => void
}) {
  const [tickets, setTickets] = useState<Ticket[]>([])
  const [selected, setSelected] = useState<Ticket | null>(null)
  const [address, setAddress] = useState<ShipmentDetail | null>(null)
  const [notice, setNotice] = useState('')
  const [proof, setProof] = useState<Proof[]>([])
  const [transcript, setTranscript] = useState<ChatTranscript | null>(null)
  const [proofError, setProofError] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [page, setPage] = useState(1)
  const [pages, setPages] = useState(1)
  const [version, refresh] = useState(0)

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('All')
  const [severityFilter, setSeverityFilter] = useState('All')

  useEffect(() => {
    let active = true
    listTickets(page, 20, { status: statusFilter, severity: severityFilter, search })
      .then((data) => {
        if (active) {
          setTickets(data.items)
          setPages(data.totalPages)
          onTicketsLoaded?.(data.items)
        }
      })
      .catch((e) => {
        if (active) setError(e instanceof Error ? e.message : 'Unable to load tickets.')
      })
    return () => {
      active = false
    }
  }, [page, version, statusFilter, severityFilter, search, onTicketsLoaded])

  const filteredTickets = useMemo(() => {
    const q = search.trim().toLowerCase()
    return tickets.filter((t) => {
      if (statusFilter !== 'All' && t.status !== statusFilter) return false
      if (severityFilter !== 'All' && t.severity !== severityFilter) return false
      if (!q) return true
      return (
        (t.ticketNumber ?? '').toLowerCase().includes(q) ||
        (t.title ?? '').toLowerCase().includes(q) ||
        (t.description ?? '').toLowerCase().includes(q)
      )
    })
  }, [tickets, search, statusFilter, severityFilter])

  async function openCase(id: string) {
    setBusy(true)
    setError('')
    try {
      const ticket = await getTicket(id)
      setSelected(ticket)
      setProof([])
      setTranscript(null)
      setProofError('')
      setAddress(null)
      setNotice('')

      void getChatbotTranscript(ticket.shipmentId).then(setTranscript)

      try {
        setAddress(await getTicketShipment(ticket.shipmentId))
      } catch {
        setNotice('Shipment address could not be loaded. Reopen this case to retry.')
      }

      try {
        const records = await Promise.all(
          (ticket.linkedAttemptIds ?? []).map((attemptId) =>
            getAttemptProof(attemptId).catch(() => {
              setProofError(
                'Media could not be loaded. Check evidence storage and reopen the case to retry.',
              )
              return null
            }),
          ),
        )
        setProof(records.filter((r): r is Proof => r !== null))
      } catch {
        setProofError(
          'Some attempt evidence could not be loaded. Check Delivery Attempt Service and refresh the case before deciding.',
        )
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to load the case.')
    } finally {
      setBusy(false)
    }
  }

  async function escalate() {
    if (!selected || busy) return
    setBusy(true)
    setError('')
    try {
      await updateTicketStatus(selected.ticketId, {
        targetStatus: 'Escalated',
        resolution: 'Escalated by support agent for further review.',
        nextAction: null,
      })
      setSelected(null)
      toast.success('Ticket escalated.')
      refresh((v) => v + 1)
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Unable to escalate ticket.'
      setError(msg)
      toast.error(msg)
    } finally {
      setBusy(false)
    }
  }

  async function resolve(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selected || busy) return
    const fields = new FormData(event.currentTarget)
    setBusy(true)
    setError('')
    try {
      await updateTicketStatus(selected.ticketId, {
        targetStatus: 'Resolved',
        resolution: String(fields.get('resolution')),
        nextAction: selected.blocksDelivery
          ? String(fields.get('nextAction') ?? '') || null
          : null,
      })
      setSelected(null)
      toast.success('Ticket resolved.')
      refresh((v) => v + 1)
    } catch (e) {
      const msg =
        e instanceof Error
          ? e.message
          : 'Unable to resolve ticket. Delivery remains held.'
      setError(msg)
      toast.error(msg)
    } finally {
      setBusy(false)
    }
  }

  async function saveAddress(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!address || busy) return
    const fields = new FormData(event.currentTarget)
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const changes = Object.fromEntries(
        ['addressLine1', 'addressLine2', 'city', 'state', 'postalCode', 'country'].map(
          (key) => [key, String(fields.get(key) ?? '').trim()],
        ),
      )
      const latitude = String(fields.get('latitude') ?? '').trim()
      const longitude = String(fields.get('longitude') ?? '').trim()
      if (Boolean(latitude) !== Boolean(longitude)) {
        throw new Error('Provide both destination coordinates, or leave both empty.')
      }
      setAddress(
        await mutateAdminJson<ShipmentDetail>(`/api/shipments/${address.id}`, 'PUT', {
          ...changes,
          ...(latitude
            ? { latitude: Number(latitude), longitude: Number(longitude) }
            : {}),
        }),
      )
      toast.success(
        'Delivery address saved. The ticket remains open until you record a resolution and next action.',
      )
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Unable to update the address.'
      setError(msg)
      toast.error(msg)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-docket-lg">
      <div className="flex flex-wrap items-start justify-between gap-docket-md">
        <div className="flex flex-col gap-docket-xs">
          <h1 className="font-heading text-2xl font-semibold tracking-tight text-foreground">
            Delivery support tickets
          </h1>
          <p className="text-sm text-muted-foreground">
            Review attempt evidence, correct address issues, and record a resolution. Retries still require hub intake and driver assignment.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={() => refresh((v) => v + 1)}
        >
          {busy ? (
            <Spinner data-icon="inline-start" aria-hidden="true" />
          ) : (
            <RefreshCw data-icon="inline-start" aria-hidden="true" />
          )}
          <span>Refresh tickets</span>
        </Button>
      </div>

      {error && (
        <Alert variant="destructive" role="alert">
          <AlertTitle>Ticket request failed</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {notice && (
        <Alert role="status">
          <AlertTitle>Case updated</AlertTitle>
          <AlertDescription>{notice}</AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader className="gap-docket-md">
          <div className="grid gap-docket-sm sm:grid-cols-3">
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                type="search"
                aria-label="Search tickets"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search ticket # or title…"
                className="pl-9"
              />
            </div>

            <NativeSelect
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <NativeSelectOption value="All">All statuses</NativeSelectOption>
              <NativeSelectOption value="Open">Open</NativeSelectOption>
              <NativeSelectOption value="UnderReview">Under Review</NativeSelectOption>
              <NativeSelectOption value="AwaitingCustomer">Awaiting Customer</NativeSelectOption>
              <NativeSelectOption value="AwaitingDriver">Awaiting Driver</NativeSelectOption>
              <NativeSelectOption value="Escalated">Escalated</NativeSelectOption>
              <NativeSelectOption value="Resolved">Resolved</NativeSelectOption>
              <NativeSelectOption value="Closed">Closed</NativeSelectOption>
              <NativeSelectOption value="Reopened">Reopened</NativeSelectOption>
            </NativeSelect>

            <NativeSelect
              aria-label="Filter by severity"
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value)}
            >
              <NativeSelectOption value="All">All severities</NativeSelectOption>
              <NativeSelectOption value="Low">Low</NativeSelectOption>
              <NativeSelectOption value="Medium">Medium</NativeSelectOption>
              <NativeSelectOption value="High">High</NativeSelectOption>
              <NativeSelectOption value="Critical">Critical</NativeSelectOption>
            </NativeSelect>
          </div>
        </CardHeader>

        <CardContent>
          {!filteredTickets.length ? (
            <Empty className="min-h-56 border">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <LifeBuoy aria-hidden="true" />
                </EmptyMedia>
                <EmptyTitle>No tickets match the current filters</EmptyTitle>
                <EmptyDescription>
                  Adjust the search, status, or severity filters to view other cases.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-border">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/60">
                    <TableHead>Case</TableHead>
                    <TableHead>Status &amp; Severity</TableHead>
                    <TableHead>Delivery Hold</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredTickets.map((t) => (
                    <TableRow key={t.ticketId}>
                      <TableCell>
                        <div className="font-semibold text-foreground">
                          {t.ticketNumber}
                        </div>
                        <div className="text-xs text-muted-foreground">{t.title}</div>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap items-center gap-docket-xs">
                          <StatusBadge status={t.status} />
                          <SeverityBadge severity={t.severity} />
                        </div>
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {t.blocksDelivery
                          ? t.status === 'Resolved' || t.status === 'Closed'
                            ? t.nextAction === 'RetryDelivery'
                              ? 'Retry permitted by this ticket'
                              : 'Return parcel'
                            : 'On hold'
                          : 'No delivery hold'}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          type="button"
                          size="sm"
                          disabled={busy}
                          onClick={() => void openCase(t.ticketId)}
                          className="min-h-9"
                        >
                          Review case
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>

        <CardFooter className="flex items-center justify-between gap-docket-md border-t border-border pt-docket-md">
          <Button
            type="button"
            variant="outline"
            disabled={page <= 1 || busy}
            onClick={() => setPage((p) => p - 1)}
          >
            <ChevronLeft data-icon="inline-start" aria-hidden="true" />
            <span>Previous</span>
          </Button>
          <span className="text-sm text-muted-foreground">
            Page {page} of {Math.max(1, pages)}
          </span>
          <Button
            type="button"
            variant="outline"
            disabled={page >= pages || busy}
            onClick={() => setPage((p) => p + 1)}
          >
            <span>Next</span>
            <ChevronRight data-icon="inline-end" aria-hidden="true" />
          </Button>
        </CardFooter>
      </Card>

      {/* Evidence-First Case Review Sheet */}
      <Sheet
        open={selected !== null}
        onOpenChange={(open) => {
          if (!open) setSelected(null)
        }}
      >
        <SheetContent className="flex flex-col sm:max-w-2xl">
          {selected && (
            <>
              <SheetHeader className="border-b border-border pb-docket-md">
                <div className="flex flex-wrap items-center gap-docket-xs">
                  <StatusBadge status={selected.status} />
                  <SeverityBadge severity={selected.severity} />
                </div>
                <SheetTitle className="font-heading text-xl">
                  {selected.ticketNumber}: {selected.title}
                </SheetTitle>
                <SheetDescription>{selected.description}</SheetDescription>
              </SheetHeader>

              <div className="flex flex-1 flex-col gap-docket-lg overflow-y-auto px-4 py-4">
                {selected.blocksDelivery &&
                  selected.status !== 'Resolved' &&
                  selected.status !== 'Closed' && (
                    <Alert variant="destructive">
                      <ShieldAlert aria-hidden="true" />
                      <AlertTitle>Delivery on hold</AlertTitle>
                      <AlertDescription>
                        This ticket blocks delivery until resolved with a confirmed next action.
                      </AlertDescription>
                    </Alert>
                  )}

                {/* 1. Delivery Attempt Evidence (before transcript per AGENTS.md) */}
                <section className="flex flex-col gap-docket-sm">
                  <div className="flex items-center justify-between">
                    <h3 className="font-heading text-sm font-semibold text-foreground">
                      Delivery attempt evidence
                    </h3>
                    <span className="text-xs text-muted-foreground">
                      Attempts: {selected.linkedAttemptIds?.length ?? 0} · Evidence:{' '}
                      {selected.linkedEvidenceIds?.length ?? 0}
                    </span>
                  </div>

                  {proofError && (
                    <Alert variant="destructive">
                      <AlertTitle>Evidence unavailable</AlertTitle>
                      <AlertDescription>{proofError}</AlertDescription>
                    </Alert>
                  )}

                  {proof.length === 0 ? (
                    <p className="rounded-xl border border-border bg-muted/30 p-docket-md text-xs text-muted-foreground">
                      No attempt proof records linked to this ticket.
                    </p>
                  ) : (
                    <div className="flex flex-col gap-docket-sm">
                      {proof.map((p) => (
                        <div
                          key={p.attemptId}
                          className="flex flex-col gap-docket-xs rounded-xl border border-border bg-card p-docket-md text-sm"
                        >
                          <div className="font-semibold text-foreground">
                            {p.failureReason}: {p.failureSubReason}
                          </div>
                          {p.attemptNote && (
                            <p className="text-muted-foreground">{p.attemptNote}</p>
                          )}
                          <div className="flex flex-wrap items-center gap-docket-md text-xs text-muted-foreground">
                            <span>{new Date(p.capturedAt).toLocaleString()}</span>
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="size-3.5" aria-hidden="true" />
                              GPS: {p.latitude ?? 'Unavailable'}, {p.longitude ?? 'Unavailable'}
                            </span>
                          </div>
                          <div className="mt-1 flex flex-wrap gap-docket-xs">
                            {p.media.map((m) =>
                              m.downloadUrl ? (
                                <a
                                  key={m.evidenceId}
                                  href={m.downloadUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-border bg-background px-3 text-xs font-medium text-primary hover:bg-secondary"
                                >
                                  <ExternalLink className="size-3.5" aria-hidden="true" />
                                  <span>
                                    Open{' '}
                                    {m.mediaType.startsWith('image/')
                                      ? 'photo or signature'
                                      : m.mediaType.startsWith('audio/')
                                        ? 'audio note'
                                        : 'evidence'}
                                  </span>
                                </a>
                              ) : (
                                <span
                                  key={m.evidenceId}
                                  className="text-xs text-muted-foreground"
                                >
                                  Evidence download unavailable
                                </span>
                              ),
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                {/* 2. Delivery Address Correction */}
                {address && (
                  <details className="rounded-xl border border-border bg-card p-docket-md">
                    <summary className="cursor-pointer text-sm font-semibold text-foreground">
                      Review or correct delivery address ({address.trackingNumber} ·{' '}
                      {address.recipientName})
                    </summary>
                    <form
                      key={address.id}
                      onSubmit={(e) => void saveAddress(e)}
                      className="mt-docket-md"
                    >
                      <fieldset
                        disabled={
                          busy ||
                          selected.status === 'Resolved' ||
                          selected.status === 'Closed'
                        }
                      >
                        <FieldGroup className="grid gap-docket-sm sm:grid-cols-2">
                          <Field>
                            <FieldLabel htmlFor="ticket-addr-1">Address line 1</FieldLabel>
                            <Input
                              id="ticket-addr-1"
                              name="addressLine1"
                              defaultValue={address.addressLine1}
                              required
                              maxLength={200}
                            />
                          </Field>
                          <Field>
                            <FieldLabel htmlFor="ticket-addr-2">Address line 2</FieldLabel>
                            <Input
                              id="ticket-addr-2"
                              name="addressLine2"
                              defaultValue={address.addressLine2 ?? ''}
                              maxLength={200}
                            />
                          </Field>
                          <Field>
                            <FieldLabel htmlFor="ticket-city">City</FieldLabel>
                            <Input
                              id="ticket-city"
                              name="city"
                              defaultValue={address.city}
                              required
                              maxLength={100}
                            />
                          </Field>
                          <Field>
                            <FieldLabel htmlFor="ticket-state">State</FieldLabel>
                            <Input
                              id="ticket-state"
                              name="state"
                              defaultValue={address.state}
                              required
                              maxLength={100}
                            />
                          </Field>
                          <Field>
                            <FieldLabel htmlFor="ticket-postal">Postal code</FieldLabel>
                            <Input
                              id="ticket-postal"
                              name="postalCode"
                              defaultValue={address.postalCode}
                              required
                              maxLength={20}
                            />
                          </Field>
                          <Field>
                            <FieldLabel htmlFor="ticket-country">Country</FieldLabel>
                            <Input
                              id="ticket-country"
                              name="country"
                              defaultValue={address.country}
                              required
                              maxLength={100}
                            />
                          </Field>
                          <Field>
                            <FieldLabel htmlFor="ticket-lat">Destination latitude</FieldLabel>
                            <Input
                              id="ticket-lat"
                              name="latitude"
                              type="number"
                              step="any"
                              min={-90}
                              max={90}
                              defaultValue={address.latitude ?? ''}
                            />
                          </Field>
                          <Field>
                            <FieldLabel htmlFor="ticket-lng">Destination longitude</FieldLabel>
                            <Input
                              id="ticket-lng"
                              name="longitude"
                              type="number"
                              step="any"
                              min={-180}
                              max={180}
                              defaultValue={address.longitude ?? ''}
                            />
                          </Field>
                          <div className="sm:col-span-2">
                            <Button type="submit">
                              Save corrected address
                            </Button>
                          </div>
                        </FieldGroup>
                      </fieldset>
                    </form>
                  </details>
                )}

                {/* 3. Case Timeline */}
                <section className="flex flex-col gap-docket-xs">
                  <h3 className="font-heading text-sm font-semibold text-foreground">
                    Case timeline
                  </h3>
                  <ol className="flex flex-col gap-1.5 border-l-2 border-border pl-4 text-xs text-muted-foreground">
                    {selected.events?.map((e) => (
                      <li key={e.eventId}>
                        <span className="font-medium text-foreground">
                          {new Date(e.createdAt).toLocaleString()}
                        </span>{' '}
                        — {e.description}
                      </li>
                    ))}
                  </ol>
                </section>

                {/* 4. Customer Assistant Transcript */}
                {transcript && (
                  <section className="flex flex-col gap-docket-sm rounded-xl border border-border bg-card p-docket-md">
                    <h3 className="font-heading text-sm font-semibold text-foreground">
                      Customer assistant transcript
                    </h3>
                    {transcript.summary && (
                      <p className="rounded-xl bg-secondary px-3 py-2 text-xs text-foreground">
                        <strong>Handoff summary:</strong> {transcript.summary}
                      </p>
                    )}
                    <div className="flex max-h-48 flex-col gap-docket-xs overflow-y-auto text-xs">
                      {transcript.messages.map((m) => (
                        <div
                          key={m.id}
                          className="rounded-xl border border-border bg-background px-3 py-2"
                        >
                          <span className="font-semibold text-foreground">{m.sender}</span>{' '}
                          <span className="text-muted-foreground">
                            ({new Date(m.createdAt).toLocaleString()})
                          </span>
                          <p className="mt-0.5 text-foreground">{m.content}</p>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                <Separator />

                {/* 5. Resolution / Escalation */}
                {selected.status !== 'Resolved' && selected.status !== 'Closed' ? (
                  <form
                    onSubmit={(e) => void resolve(e)}
                    className="rounded-xl border border-border bg-card p-docket-md"
                  >
                    <fieldset disabled={busy}>
                      <FieldGroup className="gap-docket-md">
                        {selected.blocksDelivery && (
                          <Field>
                            <FieldLabel htmlFor="ticket-next-action">Next action</FieldLabel>
                            <NativeSelect id="ticket-next-action" name="nextAction" required>
                              <NativeSelectOption value="">Choose an action</NativeSelectOption>
                              <NativeSelectOption value="RetryDelivery">
                                Retry delivery
                              </NativeSelectOption>
                              <NativeSelectOption value="ReturnParcel">
                                Return parcel
                              </NativeSelectOption>
                            </NativeSelect>
                          </Field>
                        )}

                        <Field>
                          <FieldLabel htmlFor="ticket-resolution">
                            Resolution explanation
                          </FieldLabel>
                          <Textarea
                            id="ticket-resolution"
                            name="resolution"
                            required
                            maxLength={4000}
                            rows={3}
                            placeholder="Describe the correction or the customer's confirmed decision."
                          />
                        </Field>

                        <div className="flex flex-wrap gap-docket-sm">
                          <Button type="submit" disabled={busy}>
                            Resolve ticket
                          </Button>
                          {selected.status !== 'Escalated' && (
                            <Button
                              type="button"
                              variant="destructive"
                              disabled={busy}
                              onClick={() => void escalate()}
                            >
                              Escalate ticket
                            </Button>
                          )}
                        </div>
                      </FieldGroup>
                    </fieldset>
                  </form>
                ) : (
                  <Alert>
                    <AlertTitle>Resolution recorded</AlertTitle>
                    <AlertDescription>{selected.resolution}</AlertDescription>
                  </Alert>
                )}
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  )
}
