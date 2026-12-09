import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Camera, ChevronDown, Clock3, LoaderCircle, RefreshCw, User } from 'lucide-react'
import { getAttemptEvidence, getDriverAssignmentHistory, getDriverAttempts, getDriverProfile, updateDriverAvailability, type DeliveryAttempt, type DeliveryEvidence, type DriverProfile, type DriverSession } from '@/api/driverApi'
import { Button } from './ui/button'
import { Badge } from './ui/badge'
import { Card, CardAction, CardContent, CardHeader, CardTitle } from './ui/card'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from './ui/collapsible'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from './ui/empty'
import { Alert, AlertDescription } from './ui/alert'
import { Skeleton } from './ui/skeleton'

function formatAttemptTime(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'Time unavailable' : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

function formatEvidenceType(value: string) {
  return value.replace(/([a-z])([A-Z])/g, '$1 $2')
}

export function AttemptTimeline({ attempts }: { attempts: DeliveryAttempt[] }) {
  return <div className="attempt-timeline">{attempts.map(attempt => <AttemptRecord key={attempt.attemptId} attempt={attempt} />)}</div>
}
function AttemptRecord({ attempt }: { attempt: DeliveryAttempt }) {
  const [evidence, setEvidence] = useState<DeliveryEvidence[] | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function viewEvidence() {
    setBusy(true); setError('')
    try { setEvidence(await getAttemptEvidence(attempt.attemptId)) }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Unable to load evidence.') }
    finally { setBusy(false) }
  }
  return <article className="attempt-record">
    <div className="history-attempt-heading">
      <Badge variant={attempt.result === 'Delivered' ? 'success' : 'destructive'}>{attempt.result}</Badge>
      <time dateTime={attempt.capturedAt}>{formatAttemptTime(attempt.capturedAt)}</time>
    </div>
    {attempt.failureReason && <p className="history-note"><span className="text-muted-foreground">Reason: </span>{formatEvidenceType(attempt.failureReason)}</p>}
    {attempt.attemptNote && <p className="history-note" dir="auto">{attempt.attemptNote}</p>}
    <Collapsible>
      <div className="history-attempt-actions">
        {attempt.evidence.length > 0 && <Button variant="outline" onClick={() => void viewEvidence()} disabled={busy}>
          {busy ? <LoaderCircle data-icon="inline-start" className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Camera data-icon="inline-start" aria-hidden="true" />}
          {busy ? 'Loading…' : 'View evidence'}
        </Button>}
        <CollapsibleTrigger render={<Button variant="ghost" />} className="group">
          Attempt details<ChevronDown data-icon="inline-end" className="transition-transform group-data-[panel-open]:rotate-180 motion-reduce:transition-none" aria-hidden="true" />
        </CollapsibleTrigger>
      </div>
      <CollapsibleContent>
        <dl className="history-metadata">
          <div><dt>Received</dt><dd><time dateTime={attempt.receivedAt}>{formatAttemptTime(attempt.receivedAt)}</time></dd></div>
          {attempt.latitude != null && <div><dt>Location</dt><dd>{attempt.latitude}, {attempt.longitude ?? 'Not recorded'}</dd></div>}
        </dl>
      </CollapsibleContent>
    </Collapsible>
    {evidence && <div className="history-evidence" aria-live="polite">
      {evidence.some(item => item.contentHash) ? <ul aria-label="Attempt evidence">
        {evidence.filter(item => item.contentHash).map(item => <li key={item.evidenceId}>
          {item.downloadUrl && item.mediaType.startsWith('image/') ? <figure className="history-evidence-item"><img src={item.downloadUrl} alt={`${formatEvidenceType(item.evidenceType)} for this delivery attempt`} loading="lazy" referrerPolicy="no-referrer" /><figcaption>{formatEvidenceType(item.evidenceType)}</figcaption></figure> : item.downloadUrl && item.mediaType.startsWith('audio/') ? <div className="history-evidence-item"><span>{formatEvidenceType(item.evidenceType)}</span><audio controls preload="none" src={item.downloadUrl}>Audio playback unavailable.</audio></div> : <span className="muted">{formatEvidenceType(item.evidenceType)} unavailable</span>}
        </li>)}
      </ul> : <p className="muted">No verified evidence available</p>}
    </div>}
    {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
  </article>
}
export function DriverHistory({ userId, outcomeFilter }: { userId: string; outcomeFilter?: 'Delivered' }) {
  const [records, setRecords] = useState<{ trackingNumber: string; attempts: DeliveryAttempt[] }[]>([])
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  const [version, setVersion] = useState(0)
  useEffect(() => {
    let active = true
    async function load() {
      setBusy(true); setError('')
      try {
        const closed = await getDriverAssignmentHistory()
        const assignments = [...new Map(closed.map(assignment => [assignment.shipmentId, assignment])).values()]
        const results = await Promise.allSettled(assignments.map(async assignment => ({ trackingNumber: assignment.trackingNumber, attempts: (await getDriverAttempts(assignment.shipmentId)).filter(attempt => attempt.driverId === userId && (!outcomeFilter || attempt.result === outcomeFilter)) })))
        if (!active) return
        setRecords(results.flatMap(result => result.status === 'fulfilled' ? [result.value] : []).filter(record => record.attempts.length))
        if (results.some(result => result.status === 'rejected')) setError('Some delivery histories could not be loaded. Try refreshing.')
      } catch (failure) { if (active) setError(failure instanceof Error ? failure.message : 'Could not load history.') }
      finally { if (active) setBusy(false) }
    }
    void load()
    return () => { active = false }
  }, [userId, version, outcomeFilter])
  return <>
    <header className="row-between">
      <div><h1>{outcomeFilter ? 'Delivered history' : 'Delivery history'}</h1><p className="muted">Past attempts, notes, and evidence</p></div>
      <Button variant="ghost" size="icon" disabled={busy} onClick={() => setVersion(value => value + 1)} aria-label="Refresh history"><RefreshCw /></Button>
    </header>
    {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
    {busy ? <div className="history-list" role="status" aria-label="Loading attempt history" aria-busy="true">
      {[0, 1, 2].map(item => <Card key={item} size="sm" aria-hidden="true"><CardHeader><Skeleton className="h-4 w-1/2" /></CardHeader><CardContent className="flex flex-col gap-docket-sm"><Skeleton className="h-4 w-3/4" /><Skeleton className="h-11 w-1/2" /></CardContent></Card>)}
    </div> : <>
      {!error && !records.length && <Empty><EmptyHeader><EmptyMedia variant="icon"><Clock3 aria-hidden="true" /></EmptyMedia><EmptyTitle>No attempts yet</EmptyTitle><EmptyDescription>Your recorded delivery attempts will appear here</EmptyDescription></EmptyHeader></Empty>}
      {records.length > 0 && <div className="history-list">
        <p className="muted history-count">{records.length} {records.length === 1 ? 'shipment' : 'shipments'} · {records.reduce((sum, record) => sum + record.attempts.length, 0)} attempts</p>
        {records.map(record => <Card key={record.trackingNumber} size="sm">
          <CardHeader className="border-b">
            <CardTitle role="heading" aria-level={2} className="break-all">{record.trackingNumber}</CardTitle>
            <CardAction><span className="history-count text-xs text-muted-foreground">{record.attempts.length} {record.attempts.length === 1 ? 'attempt' : 'attempts'}</span></CardAction>
          </CardHeader>
          <CardContent><AttemptTimeline attempts={[...record.attempts].sort((a, b) => Date.parse(b.capturedAt) - Date.parse(a.capturedAt))} /></CardContent>
        </Card>)}
      </div>}
    </>}
  </>
}
export function DriverProfileScreen({ session, onLogout }: { session: DriverSession; onLogout: () => void }) {
  const [profile, setProfile] = useState<DriverProfile | null>(null)
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  const [version, setVersion] = useState(0)
  useEffect(() => {
    let active = true
    getDriverProfile().then(result => { if (active) { setProfile(result); setError('') } }).catch(failure => { if (active) setError(failure instanceof Error ? failure.message : 'Profile unavailable.') }).finally(() => { if (active) setBusy(false) })
    return () => { active = false }
  }, [version])
  async function changeAvailability() {
    if (!profile) return
    setBusy(true); setError('')
    try { const updated = await updateDriverAvailability(profile.availabilityStatus === 'Available' ? 'Unavailable' : 'Available'); setProfile(updated); toast.success(`Availability set to ${updated.availabilityStatus.toLowerCase()}.`) }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Unable to update availability.') }
    finally { setBusy(false) }
  }
  return <><header className="profile-intro"><h1>My profile</h1><div className="profile-avatar"><User aria-hidden="true" /></div><h2>{session.user.firstName} {session.user.lastName}</h2><p className="muted">{session.user.email}</p><p>{session.user.phoneNumber}</p></header>
    {busy && <p role="status">Loading profile…</p>}{error && <div className="error-panel" role="alert">{error}<Button variant="outline" onClick={() => { setBusy(true); setVersion(value => value + 1) }}>Retry</Button></div>}
    {profile && <><dl className="profile-details">{[['Verification', profile.verificationStatus], ['Availability', profile.availabilityStatus], ['Vehicle', profile.vehicleType], ['Registration', profile.vehicleRegistrationNumber], ['License', profile.licenseNumber]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || 'Not provided'}</dd></div>)}</dl><Button variant="outline" disabled={busy} onClick={() => void changeAvailability()}>Set {profile.availabilityStatus === 'Available' ? 'unavailable' : 'available'}</Button></>}
    <Button variant="outline" onClick={onLogout}>Sign out</Button>
  </>
}
