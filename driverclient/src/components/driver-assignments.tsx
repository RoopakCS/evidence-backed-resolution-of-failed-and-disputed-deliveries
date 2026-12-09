import { useEffect, useState } from 'react'
import { ArrowLeft, ArrowRight, ChevronRight, Clock3, MapPin, Package, Phone, RefreshCw, Search, Truck, User, WifiOff } from 'lucide-react'
import { getDriverAssignmentHistory, getDriverInstructions, type DriverAssignment, type DriverSession } from '@/api/driverApi'
import { loadDraft, type AttemptDraft } from '@/lib/attempt-draft'
import { Button } from './ui/button'
import { Badge } from './ui/badge'
import { Input } from './ui/input'
import { DeliveryWorkflow } from './delivery-workflow'
import { DocketLogo } from './docket-logo'
import { DeliveryInstructions } from './delivery-instructions'
import { DriverHistory, DriverProfileScreen } from './driver-records'
import { formatLocalDate, localDateKey } from '@/lib/date'
import { Skeleton } from './ui/skeleton'
import { useDriverNavigation } from '@/lib/driver-navigation'

const delivered = (assignment: DriverAssignment) => assignment.deliveryState.toLowerCase() === 'delivered'
const address = (assignment: DriverAssignment) => [assignment.addressLine1, assignment.addressLine2, assignment.city, assignment.state, assignment.postalCode, assignment.country].filter(Boolean).join(', ')
function Status({ assignment }: { assignment: DriverAssignment }) {
  return <Badge variant={delivered(assignment) ? 'success' : 'outline'}>{delivered(assignment) ? 'Delivered' : 'To deliver'}</Badge>
}
export function DriverAssignments({ assignments, session, error, isLoading, onLogout, onRefresh }: {
  assignments: DriverAssignment[]; session: DriverSession; error: string | null; isLoading: boolean
  onLogout: () => void; onRefresh: () => void; onSessionExpired: () => void
}) {
  const { tab, outcome: historyOutcome, filter, navigate } = useDriverNavigation()
  const [deliveredToday, setDeliveredToday] = useState<number | null>(null)
  const [query, setQuery] = useState('')
  const [sortOrder, setSortOrder] = useState<'tracking' | 'recipient' | 'city'>('tracking')
  const [selected, setSelected] = useState<DriverAssignment | null>(null)
  const [workflow, setWorkflow] = useState(false)
  const [instructionError, setInstructionError] = useState('')
  const [pending, setPending] = useState<AttemptDraft>()
  const [draftError, setDraftError] = useState('')
  const [online, setOnline] = useState(navigator.onLine)
  useEffect(() => {
    const update = () => setOnline(navigator.onLine)
    window.addEventListener('online', update); window.addEventListener('offline', update)
    return () => { window.removeEventListener('online', update); window.removeEventListener('offline', update) }
  }, [])
  useEffect(() => {
    let active = true
    loadDraft(session.user.id).then(draft => { if (active) setPending(draft) }).catch(() => { if (active) setDraftError('Local storage is unavailable. Submission will remain blocked until this browser allows device storage.') })
    return () => { active = false }
  }, [session.user.id, workflow])
  useEffect(() => {
    let active = true
    getDriverAssignmentHistory().then(history => {
      if (active) setDeliveredToday(history.filter(item => item.closureReason === 'Delivered' && item.closedAt && localDateKey(new Date(item.closedAt)) === localDateKey()).length)
    }).catch(() => { if (active) setDeliveredToday(null) })
    return () => { active = false }
  }, [assignments])
  const selectedShipmentId = selected?.shipmentId
  useEffect(() => {
    if (!selectedShipmentId) return
    const controller = new AbortController()
    getDriverInstructions(selectedShipmentId, controller.signal).then(instructions => {
      if (!controller.signal.aborted) {
        setInstructionError('')
        setSelected(current => current?.shipmentId === selectedShipmentId ? { ...current, instructions } : current)
      }
    }).catch(() => {
      if (!controller.signal.aborted) setInstructionError('Could not refresh customer instructions. Showing the saved assignment; media may need a connection.')
    })
    return () => controller.abort()
  }, [selectedShipmentId, online, assignments])
  const currentSelection = assignments.find(item => item.assignmentId === selected?.assignmentId)
  const activeSelection = currentSelection && selected ? { ...currentSelection, instructions: selected.instructions } : null
  const completeCount = deliveredToday ?? 0
  const visible = assignments.filter(item => (filter === 'all' || !delivered(item)) && `${item.trackingNumber} ${item.recipientName} ${address(item)}`.toLowerCase().includes(query.toLowerCase())).sort((a, b) => (sortOrder === 'recipient' ? a.recipientName.localeCompare(b.recipientName) : sortOrder === 'city' ? a.city.localeCompare(b.city) : a.trackingNumber.localeCompare(b.trackingNumber)))
  if (workflow && selected) return <DeliveryWorkflow key={selected.assignmentId} assignment={selected} userId={session.user.id} restored={pending?.assignment.assignmentId === selected.assignmentId ? pending : undefined} onBack={() => { setWorkflow(false); setSelected(null); void loadDraft(session.user.id).then(setPending).catch(() => setDraftError('Could not reload saved work. Refresh before starting another attempt.')) }} onAssignmentClosed={onRefresh} onComplete={() => { setPending(undefined) }} />
  return <div className="driver-shell"><header className="brand-bar"><div className="brand"><span><DocketLogo className="size-7" /></span><strong>Docket Driver</strong></div><Button variant="ghost" size="icon" onClick={onRefresh} disabled={isLoading} aria-label="Refresh deliveries"><RefreshCw /></Button></header>
    <main className="driver-page" id="main-content">
      {!online && <div className="offline-banner" role="status"><WifiOff />You're offline. Captured submissions stay on this device until you retry.</div>}
      {draftError && <p className="error-panel" role="alert">{draftError}</p>}
      {selected && instructionError && <p className="error-panel" role="status">{instructionError}</p>}
      {pending && !selected && <div className="pending-banner"><strong>Submission needs attention</strong><p>{pending.assignment.trackingNumber} · Your photos and progress are saved.</p><Button onClick={() => { setSelected(pending.assignment); setWorkflow(true) }}>Resume submission</Button></div>}
      {tab === 'profile' ? <DriverProfileScreen session={session} onLogout={onLogout} /> : tab === 'history' ? <DriverHistory userId={session.user.id} outcomeFilter={historyOutcome} /> : activeSelection ? <DeliveryDetails key={activeSelection.assignmentId} assignment={activeSelection} onBack={() => setSelected(null)} onAttempt={() => setWorkflow(true)} blocked={Boolean(pending && pending.assignment.assignmentId !== activeSelection.assignmentId)} /> : <>
        <section className="greeting"><h1>My deliveries</h1><p className="muted">{session.user.firstName} {session.user.lastName}</p><p className="route-date">{formatLocalDate()} <span>(local time)</span></p></section>
        <section className="delivery-stats" aria-label="Delivery statistics"><div><strong>{isLoading && !assignments.length ? '–' : assignments.length}</strong><span>Assigned</span></div><div><strong>{isLoading && !assignments.length ? '–' : deliveredToday ?? '–'}</strong><span>Delivered</span></div></section>
        <div className="row-between"><h2>Assigned deliveries</h2><span className="muted">{visible.length} {visible.length === 1 ? 'stop' : 'stops'}</span></div>
        <label className="search-field"><Search aria-hidden="true" /><span className="sr-only">Search deliveries by recipient, tracking number or city</span><Input type="search" placeholder="Recipient, tracking number or city" value={query} onChange={event => setQuery(event.target.value)} /></label>
        <div className="delivery-filters" role="group" aria-label="Filter deliveries">{[['all', 'All'], ['remaining', 'To deliver'], ['delivered', 'Delivered']].map(([value, label]) => <Button key={value} variant={filter === value ? 'default' : 'outline'} aria-pressed={filter === value} onClick={() => { if (value === 'delivered') navigate('history', { outcome: 'Delivered' }); else navigate('deliveries', { filter: value }) }}>{label} ({value === 'all' ? assignments.length : value === 'delivered' ? completeCount : assignments.length})</Button>)}</div>
        <label className="form-label">Sort deliveries<select value={sortOrder} onChange={event => setSortOrder(event.target.value as typeof sortOrder)}><option value="tracking">Tracking number</option><option value="recipient">Recipient name</option><option value="city">City</option></select></label>
        {error && <div className="error-panel" role="alert">{error}<Button variant="outline" onClick={onRefresh}>Try again</Button></div>}
        {isLoading && !assignments.length && <div role="status" aria-label="Loading deliveries" className="delivery-list">{[0, 1, 2].map(item => <div key={item} className="delivery-card" aria-hidden="true"><Skeleton className="h-5 w-2/3" /><Skeleton className="mt-docket-sm h-4 w-1/2" /><Skeleton className="mt-docket-md h-4 w-full" /></div>)}</div>}
        {!isLoading && !visible.length && <div className="empty-state"><Package /><h2>{assignments.length ? 'No matching deliveries' : 'No deliveries assigned today'}</h2><p>{assignments.length ? 'Try a different search or filter.' : 'Refresh when your next deliveries are ready.'}</p></div>}
        <div className="delivery-list">{visible.map(item => <button className="delivery-card" key={item.shipmentId} onClick={() => setSelected(item)}><div className="row-between"><strong>{item.trackingNumber}</strong><Status assignment={item} /></div><p>{item.recipientName}</p><div className="row-between"><span className="card-address"><MapPin aria-hidden="true" />{address(item)}</span><ChevronRight aria-hidden="true" /></div></button>)}</div>
      </>}
    </main>
    <nav className="bottom-nav" aria-label="Main navigation">{([{ id: 'deliveries', label: 'Deliveries', icon: Truck }, { id: 'history', label: 'History', icon: Clock3 }, { id: 'profile', label: 'Profile', icon: User }] as const).map(item => <button key={item.id} aria-current={tab === item.id ? 'page' : undefined} onClick={() => { navigate(item.id); setSelected(null) }}><item.icon aria-hidden="true" />{item.label}</button>)}</nav>
  </div>
}
function DeliveryDetails({ assignment, onBack, onAttempt, blocked }: { assignment: DriverAssignment; onBack: () => void; onAttempt: () => void; blocked: boolean }) {
  return <><header className="screen-heading"><Button variant="ghost" size="icon" onClick={onBack} aria-label="Back to deliveries"><ArrowLeft /></Button><h1>Delivery details</h1></header><Status assignment={assignment} /><h2 className="tracking-heading">{assignment.trackingNumber}</h2>
    <div className="recipient-details"><p><User aria-hidden="true" />{assignment.recipientName}</p><p><MapPin aria-hidden="true" />{address(assignment)}</p>{assignment.recipientPhone ? <a href={`tel:${assignment.recipientPhone}`}><Phone aria-hidden="true" />{assignment.recipientPhone}</a> : <p>Phone not provided</p>}</div>
    <section className="delivery-instruction-section" aria-label="Delivery instructions"><h2>Delivery instructions</h2><DeliveryInstructions instructions={assignment.instructions} /></section>
    {blocked && <p className="error-panel">Finish your saved submission before starting another delivery.</p>}
    {!delivered(assignment) && <div className="detail-action"><Button className="w-full" disabled={blocked} onClick={onAttempt}>Attempt Delivery <ArrowRight /></Button></div>}
  </>
}
