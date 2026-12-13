import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { LocationInput } from '@/components/location-input'
import { Textarea } from '@/components/ui/textarea'
import { NativeSelect } from '@/components/ui/native-select'
import { Skeleton } from '@/components/ui/skeleton'
import './ticket-workspace.css'
import { useEffect, useState, type FormEvent } from 'react'
import { getAdminJson, mutateAdminJson, type ShipmentDetail } from '@/api/admin-api'

interface Ticket {
  ticketId: string; shipmentId: string; ticketNumber: string; title: string; description: string; severity: string; status: string
  blocksDelivery: boolean; nextAction: string | null; resolution: string | null
  linkedAttemptIds?: string[]; linkedEvidenceIds?: string[]
  events?: { eventId: string; description: string; createdAt: string }[]
}

interface Proof { attemptId: string; failureReason: string; failureSubReason: string; attemptNote: string;
  capturedAt: string; latitude: number | null; longitude: number | null;
  media: { evidenceId: string; mediaType: string; downloadUrl: string | null }[] }

interface TicketWorkspaceProps{
  onTicketsLoaded?: (tickets: Ticket[]) => void;
}

export function TicketWorkspace({ onTicketsLoaded }: TicketWorkspaceProps) {
  const [tickets, setTickets] = useState<Ticket[]>([])
  const [loading, setLoading] = useState(true)
  const [statusFilter, setStatusFilter] = useState('all')
  const [severityFilter, setSeverityFilter] = useState('all')
  const [sortOrder, setSortOrder] = useState<'newest' | 'severity' | 'number'>('newest')
  const [selected, setSelected] = useState<Ticket | null>(null)
  const [address, setAddress] = useState<ShipmentDetail | null>(null)
  const [addressCountry, setAddressCountry] = useState('')
  const [addressState, setAddressState] = useState('')
  useEffect(() => {
    setAddressCountry(address?.country ?? '')
    setAddressState(address?.state ?? '')
  }, [address?.country, address?.state])
  const [notice, setNotice] = useState('')
  const [proof, setProof] = useState<Proof[]>([])
  const [proofError, setProofError] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [page, setPage] = useState(1)
  const [pages, setPages] = useState(1)
  const [version, refresh] = useState(0)
  useEffect(() => {
    let active = true
    getAdminJson<{ items: Ticket[]; totalPages: number }>(`/api/v1/tickets?page=${page}&pageSize=20`).then(data => {
      if (!Array.isArray(data.items)) throw new Error('Ticket service returned an unexpected response. Check the ticket API proxy.')
      if (active) { setError(''); setTickets(data.items); setPages(data.totalPages); onTicketsLoaded?.(data.items); }
    }).catch(e => { if (active) setError(e instanceof Error ? e.message : 'Unable to load tickets.') }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [page, version])
  const visibleTickets = tickets.filter(ticket => (statusFilter === 'all' || ticket.status === statusFilter) && (severityFilter === 'all' || ticket.severity === severityFilter)).sort((a,b) => sortOrder === 'number' ? a.ticketNumber.localeCompare(b.ticketNumber) : sortOrder === 'severity' ? ['Critical','High','Medium','Low'].indexOf(a.severity)-['Critical','High','Medium','Low'].indexOf(b.severity) : b.ticketNumber.localeCompare(a.ticketNumber))
  async function open(id: string) {
    setBusy(true); setError('')
    try {
      const ticket = await getAdminJson<Ticket>(`/api/v1/tickets/${id}`)
      setSelected(ticket); setProof([]); setProofError(''); setAddress(null); setNotice('')
      try { setAddress(await getAdminJson<ShipmentDetail>(`/api/shipments/${ticket.shipmentId}`)) }
      catch { setNotice('Shipment address could not be loaded. Reopen this case to retry.') }
      try {
        const records = await Promise.all((ticket.linkedAttemptIds ?? []).map(async attemptId => {
          const attempt = await getAdminJson<Omit<Proof, 'media'>>(`/api/attempts/${attemptId}`)
          const media = await getAdminJson<Proof['media']>(`/api/evidence/attempt/${attemptId}`).catch(() => { setProofError('Media could not be loaded. Check evidence storage and reopen the case to retry.'); return [] })
          return { ...attempt, media }
        }))
        setProof(records)
      } catch { setProofError('Some attempt evidence could not be loaded. Check Delivery Attempt Service and refresh the case before deciding.') }
    }
    catch (e) { setError(e instanceof Error ? e.message : 'Unable to load the case.') }
    finally { setBusy(false) }
  }
  async function resolve(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selected || busy) return
    const fields = new FormData(event.currentTarget)
    setBusy(true); setError('')
    try {
      await mutateAdminJson(`/api/v1/tickets/${selected.ticketId}/status`, 'PUT', {
        targetStatus: 'Resolved', resolution: String(fields.get('resolution')),
        nextAction: selected.blocksDelivery ? fields.get('nextAction') : null,
      })
      setSelected(null); refresh(v => v + 1)
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to resolve ticket. Delivery remains held.') }
    finally { setBusy(false) }
  }
  async function saveAddress(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!address || busy) return
    const fields = new FormData(event.currentTarget)
    setBusy(true); setError(''); setNotice('')
    try {
      const changes = Object.fromEntries(['addressLine1', 'addressLine2', 'city', 'state', 'postalCode', 'country'].map(key => [key, String(fields.get(key) ?? '').trim()]))
      const latitude = String(fields.get('latitude') ?? '').trim()
      const longitude = String(fields.get('longitude') ?? '').trim()
      if (Boolean(latitude) !== Boolean(longitude)) throw new Error('Provide both destination coordinates, or leave both empty.')
      setAddress(await mutateAdminJson<ShipmentDetail>(`/api/shipments/${address.id}`, 'PUT', {
        ...changes, ...(latitude ? { latitude: Number(latitude), longitude: Number(longitude) } : {}),
      }))
      setNotice('Delivery address saved. The ticket remains open until you record a resolution and next action.')
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to update the address.') }
    finally { setBusy(false) }
  }
  return <section className="ticket-workspace" aria-labelledby="tickets-heading">
    <header className="ticket-workspace-header"><div>
    <h2 id="tickets-heading">Delivery support tickets</h2>
    <p>Review the failure evidence, correct the issue, then record the next action. Retry still requires hub processing and driver assignment.</p></div>
    <Button variant="outline" type="button" disabled={busy} onClick={() => refresh(v => v + 1)}>Refresh tickets</Button></header>
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    <div className="flex flex-wrap gap-docket-sm py-docket-sm">
      <label className="grid gap-docket-xs text-sm">Status<NativeSelect value={statusFilter} onChange={e => setStatusFilter(e.target.value)}><option value="all">All statuses on this page</option>{[...new Set(tickets.map(item => item.status))].map(value => <option key={value} value={value}>{value}</option>)}</NativeSelect></label>
      <label className="grid gap-docket-xs text-sm">Severity<NativeSelect value={severityFilter} onChange={e => setSeverityFilter(e.target.value)}><option value="all">All severities on this page</option>{[...new Set(tickets.map(item => item.severity))].map(value => <option key={value} value={value}>{value}</option>)}</NativeSelect></label>
      <label className="grid gap-docket-xs text-sm">Sort this page<NativeSelect value={sortOrder} onChange={e => setSortOrder(e.target.value as typeof sortOrder)}><option value="newest">Newest ticket</option><option value="severity">Highest severity</option><option value="number">Ticket number</option></NativeSelect></label>
    </div>
    <div className="table-scroll"><table><thead><tr><th>Case</th><th>Status</th><th>Delivery</th><th>Action</th></tr></thead><tbody>
      {loading ? [0,1,2].map(index => <tr key={index} aria-hidden="true">{[0,1,2,3].map(cell => <td key={cell}><Skeleton className="h-5 w-24" /></td>)}</tr>) : visibleTickets.map(t => <tr key={t.ticketId}><td><strong>{t.ticketNumber}</strong><small>{t.title}</small></td><td>{t.status} · {t.severity}</td>
        <td>{t.blocksDelivery ? t.status === 'Resolved' || t.status === 'Closed' ? t.nextAction === 'RetryDelivery' ? 'Retry permitted by this ticket' : 'Return parcel' : 'On hold' : 'No delivery hold'}</td>
        <td><Button variant="outline" type="button" disabled={busy} onClick={() => void open(t.ticketId)}>Review case</Button></td></tr>)}
      {!loading && !visibleTickets.length && <tr><td colSpan={4}>No tickets on this page.</td></tr>}
    </tbody></table></div>
    <div className="actions"><Button variant="outline" disabled={page <= 1 || busy} onClick={() => setPage(p => p - 1)}>Previous</Button><span>Page {page} of {Math.max(1, pages)}</span><Button variant="outline" disabled={page >= pages || busy} onClick={() => setPage(p => p + 1)}>Next</Button></div>
    {selected && <article><h3>{selected.ticketNumber}: {selected.title}</h3><p>{selected.description}</p>
      {address && <details><summary>Review or correct delivery address</summary><p>{address.trackingNumber} · {address.recipientName}</p>
        <form className="ticket-address-form" key={address.id} onSubmit={e => void saveAddress(e)}><fieldset disabled={busy || selected.status === 'Resolved' || selected.status === 'Closed'}>
          <label>Address line 1<Input name="addressLine1" defaultValue={address.addressLine1} required maxLength={200} /></label>
          <label>Address line 2<Input name="addressLine2" defaultValue={address.addressLine2 ?? ''} maxLength={200} /></label>
          <label>City<LocationInput name="city" kind="city" country={addressCountry} state={addressState} defaultValue={address.city} required maxLength={100} /></label>
          <label>State<LocationInput name="state" kind="state" country={addressCountry} value={addressState} onValueChange={setAddressState} required maxLength={100} /></label>
          <label>Postal code<Input name="postalCode" defaultValue={address.postalCode} required maxLength={20} /></label>
          <label>Country<LocationInput name="country" kind="country" value={addressCountry} onValueChange={setAddressCountry} required maxLength={100} /></label>
          <label>Destination latitude<Input name="latitude" type="number" step="any" min={-90} max={90} defaultValue={address.latitude ?? ''} /></label>
          <label>Destination longitude<Input name="longitude" type="number" step="any" min={-180} max={180} defaultValue={address.longitude ?? ''} /></label>
          <Button type="submit">Save corrected address</Button>
        </fieldset></form>
      </details>}
      <p>Linked attempts: {selected.linkedAttemptIds?.length ?? 0} · Evidence records: {selected.linkedEvidenceIds?.length ?? 0}</p>
      <h4>Delivery attempt evidence</h4>
      {proofError && <p role="alert">{proofError}</p>}
      {proof.map(p => <div key={p.attemptId}><p><strong>{p.failureReason}: {p.failureSubReason}</strong><br />{p.attemptNote}<br />{new Date(p.capturedAt).toLocaleString()} · GPS: {p.latitude ?? 'Unavailable'}, {p.longitude ?? 'Unavailable'}</p>
        {p.media.map(m => m.downloadUrl ? <p key={m.evidenceId}><a href={m.downloadUrl} target="_blank" rel="noreferrer">Open {m.mediaType.startsWith('image/') ? 'photo or signature' : m.mediaType.startsWith('audio/') ? 'audio note' : 'evidence'}</a></p> : <p key={m.evidenceId}>Evidence download unavailable</p>)}
      </div>)}
      <h4>Case timeline</h4><ol>{selected.events?.map(e => <li key={e.eventId}>{new Date(e.createdAt).toLocaleString()} – {e.description}</li>)}</ol>
      {selected.status !== 'Resolved' && selected.status !== 'Closed' ? <form onSubmit={e => void resolve(e)}><fieldset disabled={busy}>
        {selected.blocksDelivery && <label>Next action<NativeSelect name="nextAction" required><option value="">Choose an action</option><option value="RetryDelivery">Retry delivery</option><option value="ReturnParcel">Return parcel</option></NativeSelect></label>}
        <label>Resolution explanation<Textarea name="resolution" required maxLength={4000} placeholder="Describe the correction or the customer's confirmed decision." /></label>
        <Button type="submit">Resolve ticket</Button>
      </fieldset></form> : <p>Resolution: {selected.resolution}</p>}
      <Button variant="outline" type="button" disabled={busy} onClick={() => setSelected(null)}>Close case view</Button>
    </article>}
  </section>
}
