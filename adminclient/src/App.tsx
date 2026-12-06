import { TicketWorkspace } from '@/components/ticket-workspace'
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { ApiError, clearAdminSession, getAdminJson, getAdminSession, loginAdmin, mutateAdminJson, revokeAdminSession, type AdminSession, type DriverAssignment, type ShipmentDetail } from '@/api/admin-api'
import { canAssign, loadDispatch, newActionKey, type DispatchRecord } from '@/api/dispatch-api'
import { CreateDriverForm } from '@/components/create-driver-form'
import './App.css'

const human = (value: string) => value.replace(/([a-z])([A-Z])/g, '$1 $2')
const message = (error: unknown) => error instanceof Error ? error.message : 'Request failed. Please retry.'
type DispatchData = Awaited<ReturnType<typeof loadDispatch>>

function Login({ onLogin, notice }: { onLogin: (session: AdminSession) => void; notice: string }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError('')
    const form = new FormData(event.currentTarget)
    try { onLogin(await loginAdmin(String(form.get('identifier')).trim(), String(form.get('password')))) }
    catch (error) { setError(message(error)) }
    finally { setBusy(false) }
  }
  return <main className="dispatch-app login"><h1>Docket Admin</h1><p>Sign in to assign deliveries.</p>
    {notice && <p role="status">{notice}</p>}
    <form onSubmit={event => void signIn(event)}><fieldset disabled={busy}>
      <label>Email or phone<input name="identifier" autoComplete="username" required /></label>
      <label>Password<input name="password" type="password" autoComplete="current-password" required /></label>
      <button type="submit">{busy ? 'Signing in…' : 'Sign in'}</button>
    </fieldset></form>{error && <p role="alert" className="error">{error}</p>}
  </main>
}

export default function App() {
  const [session, setSession] = useState(getAdminSession)
  const [notice, setNotice] = useState('')
  const [data, setData] = useState<DispatchData>({ shipments: [], drivers: [], driverAccounts: [], dispatch: [] })
  const [loading, setLoading] = useState(false)
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [search, setSearch] = useState('')
  const [onlyReady, setOnlyReady] = useState(true)
  const [shipmentId, setShipmentId] = useState('')
  const [loadedDetail, setDetail] = useState<ShipmentDetail>()
  const detail = loadedDetail?.id === shipmentId ? loadedDetail : undefined
  const [detailError, setDetailError] = useState('')
  const [driverId, setDriverId] = useState('')
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10))
  const actionLock = useRef(false)
  const keys = useRef(new Map<string, string>())
  const loadVersion = useRef(0)
  const keyFor = (fingerprint: string) => {
    let key = keys.current.get(fingerprint)
    if (!key) { key = newActionKey(); keys.current.set(fingerprint, key) }
    return key
  }
  const fail = useCallback((error: unknown) => {
    if (error instanceof ApiError && error.statusCode === 401) {
      clearAdminSession(); setSession(null); setNotice('Your session expired. Sign in again.')
    } else setError(message(error))
  }, [])
  const refresh = useCallback(async () => {
    if (!session || session.user.role === 'SupportAgent') return
    const version = ++loadVersion.current
    setLoading(true); setReady(false); setError('')
    try {
      const next = await loadDispatch()
      if (version === loadVersion.current) { setData(next); setReady(true) }
    } catch (error) { if (version === loadVersion.current) fail(error) }
    finally { if (version === loadVersion.current) setLoading(false) }
  }, [session, fail])
  const invalidateLoads = useCallback(() => { loadVersion.current++ }, [])
  useEffect(() => {
    let current = true
    queueMicrotask(() => { if (current) void refresh() })
    return () => { current = false; invalidateLoads() }
  }, [refresh, invalidateLoads])
  useEffect(() => {
    let current = true
    queueMicrotask(() => {
      if (!current) return
      setDetail(undefined); setDetailError('')
      if (!shipmentId || !session) return
      getAdminJson<ShipmentDetail>('/api/shipments/' + encodeURIComponent(shipmentId)).then(value => {
        if (current) setDetail(value)
      }).catch(error => { if (current) { setDetailError(message(error)); fail(error) } })
    })
    return () => { current = false }
  }, [shipmentId, session, data, fail])
  const dispatchByShipment = new Map(data.dispatch.map(item => [item.shipmentId, item]))
  const available = data.shipments.filter(shipment => canAssign(shipment, dispatchByShipment.get(shipment.id)))
  const visible = data.shipments.filter(shipment => (!onlyReady || canAssign(shipment, dispatchByShipment.get(shipment.id))) &&
    (shipment.trackingNumber + ' ' + shipment.recipientName + ' ' + shipment.city).toLowerCase().includes(search.toLowerCase()))
  const selected = data.shipments.find(item => item.id === shipmentId)
  const worker = data.drivers.find(item => item.id === driverId)
  const assignable = selected && canAssign(selected, dispatchByShipment.get(selected.id))
  const hubReturns = data.dispatch.filter(item => item.stage === 'AwaitingReturn' || item.stage === 'ReturnedToHub')
  async function assign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (actionLock.current || !ready || !detail || !worker || !assignable || !date) return
    actionLock.current = true; setBusy(true); setError(''); setSuccess('')
    const fingerprint = JSON.stringify({ shipmentId: detail.id, driverId, date })
    try {
      // Recheck availability immediately before creating work, including long-open pages.
      const current = await getAdminJson<{ verificationStatus: string; availabilityStatus: string }>('/api/drivers/' + encodeURIComponent(driverId))
      if (current.verificationStatus !== 'Verified' || current.availabilityStatus !== 'Available') throw new Error('This driver is no longer available and verified. Refresh and choose another driver.')
      const body = {
        shipmentId: detail.id, driverId, customerId: detail.customerId, trackingNumber: detail.trackingNumber,
        recipientName: detail.recipientName, recipientPhone: detail.recipientPhone, addressLine1: detail.addressLine1,
        addressLine2: detail.addressLine2, city: detail.city, state: detail.state, postalCode: detail.postalCode,
        country: detail.country, latitude: detail.latitude, longitude: detail.longitude,
        scheduledDate: date + 'T00:00:00Z', idempotencyKey: keyFor(fingerprint),
      }
      await mutateAdminJson<DriverAssignment>('/api/driver/assignments', 'POST', body)
      keys.current.delete(fingerprint)
      setSuccess('Assigned ' + detail.trackingNumber + ' to ' + worker.firstName + ' ' + worker.lastName + '.')
      setShipmentId(''); await refresh()
    } catch (error) { fail(error) }
    finally { actionLock.current = false; setBusy(false) }
  }
  async function hubAction(record: DispatchRecord) {
    if (actionLock.current || !ready) return
    actionLock.current = true; setBusy(true); setError(''); setSuccess('')
    const action = record.stage === 'AwaitingReturn' ? 'confirm-return' : 'ready-for-reassignment'
    const fingerprint = record.shipmentId + ':' + record.latestAssignmentId + ':' + action
    try {
      await mutateAdminJson('/api/dispatch/shipments/' + record.shipmentId + '/' + action, 'POST', { assignmentId: record.latestAssignmentId, idempotencyKey: keyFor(fingerprint) })
      keys.current.delete(fingerprint)
      setSuccess(record.trackingNumber + (action === 'confirm-return' ? ' received at hub.' : ' is ready for a new assignment.'))
      await refresh()
    } catch (error) { fail(error) }
    finally { actionLock.current = false; setBusy(false) }
  }
  async function verifyDriver(userId: string) {
    if (actionLock.current || busy || !ready) return
    actionLock.current = true; setBusy(true); setError(''); setSuccess('')
    try {
      await mutateAdminJson('/api/drivers/' + encodeURIComponent(userId) + '/verify', 'PUT', { verificationStatus: 'Verified' })
      setSuccess('Driver verified. They can now set themselves Available in the Driver app.')
      await refresh()
    } catch (error) { fail(error) }
    finally { actionLock.current = false; setBusy(false) }
  }
  async function signOut() {
    if (busy) return
    loadVersion.current++
    const warning = await revokeAdminSession()
    setSession(null); setShipmentId(''); setDriverId(''); setData({ shipments: [], drivers: [], driverAccounts: [], dispatch: [] }); keys.current.clear()
    setNotice(warning ?? '')
  }
  if (!session) return <Login notice={notice} onLogin={value => { setNotice(''); setSession(value) }} />
  if (session.user.role === 'SupportAgent') return <main className="dispatch-app"><header><h1>Docket Support</h1><button onClick={() => void signOut()}>Sign out</button></header><TicketWorkspace /></main>
  return <main className="dispatch-app">
    <header><div><h1>Docket Dispatch</h1><p>Assign shipments to available drivers.</p></div><div className="actions"><span>{session.user.email}</span><button type="button" disabled={loading || busy} onClick={() => void refresh()}>Refresh</button><button type="button" disabled={busy} onClick={() => void signOut()}>Sign out</button></div></header>
    {error && <p role="alert" className="error">{error} <button type="button" disabled={loading || busy} onClick={() => void refresh()}>Retry refresh</button></p>}
    {success && <p role="status" className="success">{success}</p>}
    {loading && <p role="status">Loading shipments and drivers…</p>}
    <details className="driver-accounts"><summary>Create driver / Manage drivers ({data.driverAccounts.length})</summary>
      <CreateDriverForm disabled={busy || loading} onBusyChange={value => { setBusy(value); if (value) { setError(''); setSuccess('') } }} onError={fail} onCreated={async user => {
        setSuccess('Driver account created for ' + user.email + '. An activation email has been queued. The driver must use the email link to set their password before signing in. Review and verify their details before they can set themselves Available.')
        await refresh()
      }} />
      <h2>Driver accounts</h2><p>Review licence and vehicle details before marking a driver verified.</p>
      <div className="table-scroll"><table><thead><tr><th>Driver</th><th>Licence / Vehicle</th><th>Status</th><th>Action</th></tr></thead><tbody>
        {data.driverAccounts.map(account => <tr key={account.id}><td><strong>{account.firstName} {account.lastName}</strong><small>{account.email}</small></td><td>{account.profile ? <>{account.profile.licenseNumber}<small>{account.profile.vehicleType} · {account.profile.vehicleRegistrationNumber}</small></> : 'Profile missing'}</td><td>{account.profile ? <>{account.profile.verificationStatus}<small>{account.profile.availabilityStatus}</small></> : 'Not ready'}</td><td>{account.profile && account.profile.verificationStatus !== 'Verified' ? <button type="button" disabled={busy || !ready} onClick={() => void verifyDriver(account.id)}>Verify reviewed driver</button> : account.profile ? 'Verified' : 'Driver must complete their profile'}</td></tr>)}
        {!data.driverAccounts.length && <tr><td colSpan={4}>No driver accounts loaded.</td></tr>}
      </tbody></table></div>
    </details>
    <div className="dispatch-columns">
      <section aria-labelledby="shipments-heading"><h2 id="shipments-heading">Shipments ({available.length} ready)</h2>
        <label>Find shipment<input type="search" placeholder="Tracking number, recipient or city" value={search} onChange={event => setSearch(event.target.value)} /></label>
        <label className="check"><input type="checkbox" checked={onlyReady} onChange={event => setOnlyReady(event.target.checked)} />Show only shipments ready to assign</label>
        <div className="table-scroll"><table><thead><tr><th>Shipment</th><th>Status</th><th>Action</th></tr></thead><tbody>
          {visible.map(shipment => { const record = dispatchByShipment.get(shipment.id); const eligible = canAssign(shipment, record); return <tr key={shipment.id} aria-selected={shipment.id === shipmentId}>
            <td><strong>{shipment.trackingNumber}</strong><small>{shipment.recipientName} · {shipment.city}</small></td>
            <td>{human(record?.stage ?? shipment.status)}{record?.deliveryHeld && <small>Delivery held for ticket resolution</small>}</td>
            <td><button type="button" disabled={!ready || busy || !eligible} onClick={() => { setShipmentId(shipment.id); setSuccess(''); setError('') }}>{shipment.id === shipmentId ? 'Selected' : eligible ? 'Select' : 'Unavailable'}</button></td>
          </tr> })}
          {!visible.length && <tr><td colSpan={3}>{loading ? 'Loading…' : !ready ? 'Refresh to load shipments.' : onlyReady ? 'No shipments are ready to assign.' : 'No matching shipments.'}</td></tr>}
        </tbody></table></div>
      </section>
      <section aria-labelledby="assignment-heading"><h2 id="assignment-heading">Assign delivery</h2>
        {!selected ? <p>Select a shipment from the list.</p> : <form onSubmit={event => void assign(event)}>
          <p><strong>{selected.trackingNumber}</strong><br />{selected.recipientName}</p>
          {!detail && <p>{detailError || 'Loading shipment details…'}</p>}
          {detail && <><p>{[detail.addressLine1, detail.addressLine2, detail.city, detail.postalCode].filter(Boolean).join(', ')}</p><p>Signature: <strong>{detail.requireRecipientSignature ? 'Required' : 'Not required'}</strong><br />ID verification: <strong>{detail.requireRecipientIdVerification ? 'Required' : 'Not required'}</strong></p></>}
          <fieldset disabled={busy || !ready}><label>Available driver<select required value={driverId} onChange={event => setDriverId(event.target.value)}><option value="">Choose a driver</option>{data.drivers.map(driver => <option key={driver.id} value={driver.id}>{driver.firstName} {driver.lastName} — {driver.email}</option>)}</select></label>
            {!data.drivers.length && <p>No available, verified drivers. Drivers can mark themselves Available under Profile in the Driver app, then refresh here.</p>}
            {worker && <small>{worker.vehicleType} · {worker.vehicleRegistrationNumber}</small>}
            <label>Delivery date (UTC)<input type="date" required value={date} onChange={event => setDate(event.target.value)} /></label>
            <button className="primary" type="submit" disabled={!detail || !worker || !assignable || !date}>{busy ? 'Assigning…' : 'Assign shipment'}</button>
          </fieldset>
          {!assignable && <p>This shipment is no longer ready to assign. Refresh to see its current status.</p>}
        </form>}
      </section>
    </div>
    <details><summary>Hub returns ({hubReturns.length})</summary><p>Confirm receipt only after the parcel physically arrives at the hub. Release it for dispatch next, then select it above to create a new assignment.</p>
      {hubReturns.map(record => <div className="hub-row" key={record.shipmentId}><div><strong>{record.trackingNumber}</strong><small>{human(record.stage)}</small></div><button type="button" disabled={!ready || busy} onClick={() => void hubAction(record)}>{record.stage === 'AwaitingReturn' ? 'Confirm parcel received at hub' : 'Release for reassignment'}</button></div>)}
      {!hubReturns.length && <p>No parcels awaiting hub processing.</p>}
    </details>
    <div className="mt-6">
      <TicketWorkspace />
    </div>
  </main>
}
