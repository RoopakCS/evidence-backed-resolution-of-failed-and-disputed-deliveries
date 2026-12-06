import { useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  FileText,
  MapPin,
  RefreshCw,
  Search,
  ShieldAlert,
  X,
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

function StatusBadge({ status }: { status: string }) {
  const isResolved = status === 'Resolved' || status === 'Closed'
  const isEscalated = status === 'Escalated'
  const Icon = isResolved ? CheckCircle2 : isEscalated ? ShieldAlert : Clock
  const tone = isResolved
    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
    : isEscalated
      ? 'bg-red-50 text-red-800 border-red-200'
      : 'bg-amber-50 text-amber-800 border-amber-200'

  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${tone}`}>
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      <span>{status}</span>
    </span>
  )
}

function SeverityBadge({ severity }: { severity: string }) {
  const high = severity === 'High' || severity === 'Critical'
  const Icon = high ? AlertCircle : FileText
  const tone = high
    ? 'bg-red-50 text-red-800 border-red-200'
    : 'bg-secondary text-foreground border-border'

  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${tone}`}>
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      <span>{severity}</span>
    </span>
  )
}

export function TicketWorkspace() {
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
      .then(data => {
        if (active) {
          setTickets(data.items)
          setPages(data.totalPages)
        }
      })
      .catch(e => {
        if (active) setError(e instanceof Error ? e.message : 'Unable to load tickets.')
      })
    return () => {
      active = false
    }
  }, [page, version, statusFilter, severityFilter, search])

  const filteredTickets = useMemo(() => {
    const q = search.trim().toLowerCase()
    return tickets.filter(t => {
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

  async function open(id: string) {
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
          (ticket.linkedAttemptIds ?? []).map(attemptId =>
            getAttemptProof(attemptId).catch(() => {
              setProofError('Media could not be loaded. Check evidence storage and reopen the case to retry.')
              return null
            })
          )
        )
        setProof(records.filter((r): r is Proof => r !== null))
      } catch {
        setProofError('Some attempt evidence could not be loaded. Check Delivery Attempt Service and refresh the case before deciding.')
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
      refresh(v => v + 1)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to escalate ticket.')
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
        nextAction: selected.blocksDelivery ? String(fields.get('nextAction') ?? '') || null : null,
      })
      setSelected(null)
      refresh(v => v + 1)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to resolve ticket. Delivery remains held.')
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
        ['addressLine1', 'addressLine2', 'city', 'state', 'postalCode', 'country'].map(key => [
          key,
          String(fields.get(key) ?? '').trim(),
        ])
      )
      const latitude = String(fields.get('latitude') ?? '').trim()
      const longitude = String(fields.get('longitude') ?? '').trim()
      if (Boolean(latitude) !== Boolean(longitude)) {
        throw new Error('Provide both destination coordinates, or leave both empty.')
      }
      setAddress(
        await mutateAdminJson<ShipmentDetail>(`/api/shipments/${address.id}`, 'PUT', {
          ...changes,
          ...(latitude ? { latitude: Number(latitude), longitude: Number(longitude) } : {}),
        })
      )
      setNotice('Delivery address saved. The ticket remains open until you record a resolution and next action.')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to update the address.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-labelledby="tickets-heading" className="space-y-6 rounded-[16px] border border-border bg-card p-6 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 id="tickets-heading" className="text-xl font-semibold text-foreground">
            Delivery support tickets
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Review the failure evidence, correct the issue, then record the next action. Retry still requires hub processing and driver assignment.
          </p>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={() => refresh(v => v + 1)}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-[12px] border border-border bg-background px-4 text-sm font-medium text-foreground hover:bg-secondary disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${busy ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>Refresh tickets</span>
        </button>
      </div>

      {error && (
        <div role="alert" className="flex items-center gap-2 rounded-[12px] border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div role="status" className="flex items-center gap-2 rounded-[12px] border border-border bg-secondary px-4 py-3 text-sm text-foreground">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          <span>{notice}</span>
        </div>
      )}

      {/* Filters */}
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="relative !block !mb-0">
          <span className="sr-only">Search tickets</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search ticket # or title..."
            className="min-h-[44px] w-full rounded-[12px] border border-border bg-background !pl-9 !pr-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </label>
        <label className="!block !mb-0">
          <span className="sr-only">Filter by status</span>
          <select
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value)}
            className="min-h-[44px] w-full rounded-[12px] border border-border bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          >
            <option value="All">All statuses</option>
            <option value="Open">Open</option>
            <option value="UnderReview">Under Review</option>
            <option value="AwaitingCustomer">Awaiting Customer</option>
            <option value="AwaitingDriver">Awaiting Driver</option>
            <option value="Escalated">Escalated</option>
            <option value="Resolved">Resolved</option>
            <option value="Closed">Closed</option>
            <option value="Reopened">Reopened</option>
          </select>
        </label>
        <label className="!block !mb-0">
          <span className="sr-only">Filter by severity</span>
          <select
            value={severityFilter}
            onChange={e => setSeverityFilter(e.target.value)}
            className="min-h-[44px] w-full rounded-[12px] border border-border bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          >
            <option value="All">All severities</option>
            <option value="Low">Low</option>
            <option value="Medium">Medium</option>
            <option value="High">High</option>
            <option value="Critical">Critical</option>
          </select>
        </label>
      </div>

      {/* Ticket Table */}
      <div className="overflow-x-auto rounded-[12px] border border-border">
        <table className="w-full border-collapse text-left text-sm">
          <thead className="border-b border-border bg-secondary/60 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-4 py-3">Case</th>
              <th className="px-4 py-3">Status & Severity</th>
              <th className="px-4 py-3">Delivery Hold</th>
              <th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border bg-card">
            {filteredTickets.map(t => (
              <tr key={t.ticketId} className="hover:bg-secondary/30">
                <td className="px-4 py-3">
                  <div className="font-semibold text-foreground">{t.ticketNumber}</div>
                  <div className="text-xs text-muted-foreground">{t.title}</div>
                </td>
                <td className="px-4 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={t.status} />
                    <SeverityBadge severity={t.severity} />
                  </div>
                </td>
                <td className="px-4 py-3 text-muted-foreground">
                  {t.blocksDelivery
                    ? t.status === 'Resolved' || t.status === 'Closed'
                      ? t.nextAction === 'RetryDelivery'
                        ? 'Retry permitted by this ticket'
                        : 'Return parcel'
                      : 'On hold'
                    : 'No delivery hold'}
                </td>
                <td className="px-4 py-3 text-right">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void open(t.ticketId)}
                    className="inline-flex min-h-[36px] items-center rounded-[12px] bg-primary px-3 text-xs font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
                  >
                    Review case
                  </button>
                </td>
              </tr>
            ))}
            {!filteredTickets.length && (
              <tr>
                <td colSpan={4} className="px-4 py-8 text-center text-sm text-muted-foreground">
                  No tickets match the current filters on this page.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      <div className="flex items-center justify-between gap-4">
        <button
          type="button"
          disabled={page <= 1 || busy}
          onClick={() => setPage(p => p - 1)}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] border border-border bg-background px-4 text-sm font-medium text-foreground hover:bg-secondary disabled:opacity-50"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          <span>Previous</span>
        </button>
        <span className="text-sm text-muted-foreground">
          Page {page} of {Math.max(1, pages)}
        </span>
        <button
          type="button"
          disabled={page >= pages || busy}
          onClick={() => setPage(p => p + 1)}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] border border-border bg-background px-4 text-sm font-medium text-foreground hover:bg-secondary disabled:opacity-50"
        >
          <span>Next</span>
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {/* Case Detail Panel */}
      {selected && (
        <article className="space-y-6 rounded-[16px] border border-border bg-background p-6">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-lg font-semibold text-foreground">
                  {selected.ticketNumber}: {selected.title}
                </h3>
                <StatusBadge status={selected.status} />
                <SeverityBadge severity={selected.severity} />
              </div>
              <p className="text-sm text-muted-foreground">{selected.description}</p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => setSelected(null)}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] border border-border bg-card px-3 text-sm font-medium text-foreground hover:bg-secondary disabled:opacity-50"
            >
              <X className="h-4 w-4" aria-hidden="true" />
              <span>Close case view</span>
            </button>
          </div>

          {address && (
            <details className="rounded-[12px] border border-border bg-card p-4">
              <summary className="cursor-pointer text-sm font-semibold text-foreground">
                Review or correct delivery address ({address.trackingNumber} · {address.recipientName})
              </summary>
              <form key={address.id} onSubmit={e => void saveAddress(e)} className="mt-4">
                <fieldset disabled={busy || selected.status === 'Resolved' || selected.status === 'Closed'} className="grid gap-3 sm:grid-cols-2">
                  <label className="block text-xs font-medium text-muted-foreground">
                    Address line 1
                    <input name="addressLine1" defaultValue={address.addressLine1} required maxLength={200} className="mt-1 min-h-[44px] w-full rounded-[12px] border border-border bg-background px-3 text-sm text-foreground" />
                  </label>
                  <label className="block text-xs font-medium text-muted-foreground">
                    Address line 2
                    <input name="addressLine2" defaultValue={address.addressLine2 ?? ''} maxLength={200} className="mt-1 min-h-[44px] w-full rounded-[12px] border border-border bg-background px-3 text-sm text-foreground" />
                  </label>
                  <label className="block text-xs font-medium text-muted-foreground">
                    City
                    <input name="city" defaultValue={address.city} required maxLength={100} className="mt-1 min-h-[44px] w-full rounded-[12px] border border-border bg-background px-3 text-sm text-foreground" />
                  </label>
                  <label className="block text-xs font-medium text-muted-foreground">
                    State
                    <input name="state" defaultValue={address.state} required maxLength={100} className="mt-1 min-h-[44px] w-full rounded-[12px] border border-border bg-background px-3 text-sm text-foreground" />
                  </label>
                  <label className="block text-xs font-medium text-muted-foreground">
                    Postal code
                    <input name="postalCode" defaultValue={address.postalCode} required maxLength={20} className="mt-1 min-h-[44px] w-full rounded-[12px] border border-border bg-background px-3 text-sm text-foreground" />
                  </label>
                  <label className="block text-xs font-medium text-muted-foreground">
                    Country
                    <input name="country" defaultValue={address.country} required maxLength={100} className="mt-1 min-h-[44px] w-full rounded-[12px] border border-border bg-background px-3 text-sm text-foreground" />
                  </label>
                  <label className="block text-xs font-medium text-muted-foreground">
                    Destination latitude
                    <input name="latitude" type="number" step="any" min={-90} max={90} defaultValue={address.latitude ?? ''} className="mt-1 min-h-[44px] w-full rounded-[12px] border border-border bg-background px-3 text-sm text-foreground" />
                  </label>
                  <label className="block text-xs font-medium text-muted-foreground">
                    Destination longitude
                    <input name="longitude" type="number" step="any" min={-180} max={180} defaultValue={address.longitude ?? ''} className="mt-1 min-h-[44px] w-full rounded-[12px] border border-border bg-background px-3 text-sm text-foreground" />
                  </label>
                  <div className="sm:col-span-2">
                    <button type="submit" className="min-h-[44px] rounded-[12px] bg-primary px-4 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50">
                      Save corrected address
                    </button>
                  </div>
                </fieldset>
              </form>
            </details>
          )}

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-semibold text-foreground">Delivery attempt evidence</h4>
              <span className="text-xs text-muted-foreground">
                Linked attempts: {selected.linkedAttemptIds?.length ?? 0} · Evidence records: {selected.linkedEvidenceIds?.length ?? 0}
              </span>
            </div>
            {proofError && (
              <p role="alert" className="rounded-[12px] border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                {proofError}
              </p>
            )}
            <div className="grid gap-3">
              {proof.map(p => (
                <div key={p.attemptId} className="rounded-[12px] border border-border bg-card p-4 text-sm">
                  <div className="font-semibold text-foreground">
                    {p.failureReason}: {p.failureSubReason}
                  </div>
                  {p.attemptNote && <p className="mt-1 text-muted-foreground">{p.attemptNote}</p>}
                  <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                    <span>{new Date(p.capturedAt).toLocaleString()}</span>
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                      GPS: {p.latitude ?? 'Unavailable'}, {p.longitude ?? 'Unavailable'}
                    </span>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {p.media.map(m =>
                      m.downloadUrl ? (
                        <a
                          key={m.evidenceId}
                          href={m.downloadUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[12px] border border-border bg-background px-3 text-xs font-medium text-primary hover:bg-secondary"
                        >
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>
                            Open {m.mediaType.startsWith('image/') ? 'photo or signature' : m.mediaType.startsWith('audio/') ? 'audio note' : 'evidence'}
                          </span>
                        </a>
                      ) : (
                        <span key={m.evidenceId} className="text-xs text-muted-foreground">
                          Evidence download unavailable
                        </span>
                      )
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <h4 className="text-sm font-semibold text-foreground">Case timeline</h4>
            <ol className="space-y-1.5 border-l-2 border-border pl-4 text-xs text-muted-foreground">
              {selected.events?.map(e => (
                <li key={e.eventId}>
                  <span className="font-medium text-foreground">{new Date(e.createdAt).toLocaleString()}</span> — {e.description}
                </li>
              ))}
            </ol>
          </div>

          {transcript && (
            <div className="space-y-2 rounded-[12px] border border-border bg-card p-4">
              <h4 className="text-sm font-semibold text-foreground">Customer assistant transcript</h4>
              {transcript.summary && (
                <p className="rounded-[12px] bg-secondary px-3 py-2 text-xs text-foreground">
                  <strong>Handoff summary:</strong> {transcript.summary}
                </p>
              )}
              <div className="max-h-48 space-y-2 overflow-y-auto text-xs">
                {transcript.messages.map(m => (
                  <div key={m.id} className="rounded-[12px] border border-border bg-background px-3 py-2">
                    <span className="font-semibold text-foreground">{m.sender}</span>{' '}
                    <span className="text-muted-foreground">({new Date(m.createdAt).toLocaleString()})</span>
                    <p className="mt-0.5 text-foreground">{m.content}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {selected.status !== 'Resolved' && selected.status !== 'Closed' ? (
            <form onSubmit={e => void resolve(e)} className="rounded-[12px] border border-border bg-card p-4">
              <fieldset disabled={busy} className="space-y-4">
                {selected.blocksDelivery && (
                  <label className="block text-xs font-medium text-muted-foreground">
                    Next action
                    <select
                      name="nextAction"
                      required
                      className="mt-1 min-h-[44px] w-full rounded-[12px] border border-border bg-background px-3 text-sm text-foreground"
                    >
                      <option value="">Choose an action</option>
                      <option value="RetryDelivery">Retry delivery</option>
                      <option value="ReturnParcel">Return parcel</option>
                    </select>
                  </label>
                )}
                <label className="block text-xs font-medium text-muted-foreground">
                  Resolution explanation
                  <textarea
                    name="resolution"
                    required
                    maxLength={4000}
                    rows={3}
                    placeholder="Describe the correction or the customer's confirmed decision."
                    className="mt-1 w-full rounded-[12px] border border-border bg-background p-3 text-sm text-foreground placeholder:text-muted-foreground"
                  />
                </label>
                <div className="flex flex-wrap gap-3">
                  <button
                    type="submit"
                    className="min-h-[44px] rounded-[12px] bg-primary px-5 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
                  >
                    Resolve ticket
                  </button>
                  {selected.status !== 'Escalated' && (
                    <button
                      type="button"
                      onClick={() => void escalate()}
                      className="min-h-[44px] rounded-[12px] border border-red-200 bg-red-50 px-5 text-sm font-medium text-red-800 hover:bg-red-100 disabled:opacity-50"
                    >
                      Escalate ticket
                    </button>
                  )}
                </div>
              </fieldset>
            </form>
          ) : (
            <div className="rounded-[12px] border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
              <strong>Resolution:</strong> {selected.resolution}
            </div>
          )}
        </article>
      )}
    </section>
  )
}
