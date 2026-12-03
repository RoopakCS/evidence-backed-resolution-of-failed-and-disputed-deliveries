import { useEffect, useState } from 'react'
import { Camera, Clock3, RefreshCw, User } from 'lucide-react'
import { getAttemptEvidence, getDriverAssignmentHistory, getDriverAttempts, getDriverProfile, updateDriverAvailability, type DeliveryAttempt, type DeliveryEvidence, type DriverProfile, type DriverSession } from '@/api/driverApi'
import { Button } from './ui/button'
import { Badge } from './ui/badge'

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
  return <article className="attempt-record"><div className="row-between"><strong><Clock3 aria-hidden="true" />{new Date(attempt.capturedAt).toLocaleString()}</strong><Badge variant={attempt.result === 'Delivered' ? 'success' : 'destructive'}>{attempt.result}</Badge></div>
    {attempt.failureReason && <p>{attempt.failureReason.replace(/([a-z])([A-Z])/g, '$1 $2')}</p>}{attempt.attemptNote && <p>{attempt.attemptNote}</p>}
    <p className="muted">Received {new Date(attempt.receivedAt).toLocaleString()}</p>
    {attempt.latitude != null && <p className="muted">Location: {attempt.latitude}, {attempt.longitude}</p>}
    {attempt.evidence.length > 0 && <Button variant="outline" onClick={() => void viewEvidence()} disabled={busy}><Camera />{busy ? 'Loading evidence…' : 'View evidence'}</Button>}
    {evidence && <ul className="evidence-links">{evidence.filter(item => item.contentHash).map(item => <li key={item.evidenceId}>{item.downloadUrl ? <a href={item.downloadUrl} target="_blank" rel="noreferrer">Open {item.evidenceType}</a> : 'Evidence unavailable'}</li>)}</ul>}
    {error && <p role="alert" className="error-panel">{error}</p>}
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
  return <><div className="row-between"><div><p className="eyebrow">YOUR DELIVERY RECORD</p><h1>Attempt History</h1></div><Button variant="ghost" size="icon" disabled={busy} onClick={() => setVersion(value => value + 1)} aria-label="Refresh history"><RefreshCw /></Button></div>
    <p className="muted">Your own recorded attempts from closed assignments, across all route dates.</p>
    {busy && <p role="status">Loading attempt history…</p>}{error && <p role="alert" className="error-panel">{error}</p>}
    {!busy && !error && !records.length && <div className="empty-state"><Clock3 /><h2>No attempts yet</h2><p>Your recorded delivery attempts will appear here.</p></div>}
    {records.map(record => <section key={record.trackingNumber}><h2>{record.trackingNumber}</h2><AttemptTimeline attempts={[...record.attempts].sort((a, b) => Date.parse(b.capturedAt) - Date.parse(a.capturedAt))} /></section>)}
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
    try { setProfile(await updateDriverAvailability(profile.availabilityStatus === 'Available' ? 'Unavailable' : 'Available')) }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Unable to update availability.') }
    finally { setBusy(false) }
  }
  return <><p className="eyebrow">YOUR ACCOUNT</p><h1>My Profile</h1><div className="profile-avatar"><User /></div><h2>{session.user.firstName} {session.user.lastName}</h2><p className="muted">{session.user.email}</p><p>{session.user.phoneNumber}</p>
    {busy && <p role="status">Loading profile…</p>}{error && <div className="error-panel" role="alert">{error}<Button variant="outline" onClick={() => { setBusy(true); setVersion(value => value + 1) }}>Retry</Button></div>}
    {profile && <><dl className="profile-details">{[['Verification', profile.verificationStatus], ['Availability', profile.availabilityStatus], ['Vehicle', profile.vehicleType], ['Registration', profile.vehicleRegistrationNumber], ['License', profile.licenseNumber]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || 'Not provided'}</dd></div>)}</dl><Button variant="outline" disabled={busy} onClick={() => void changeAvailability()}>Set {profile.availabilityStatus === 'Available' ? 'unavailable' : 'available'}</Button></>}
    <Button variant="outline" onClick={onLogout}>Sign out</Button>
  </>
}
