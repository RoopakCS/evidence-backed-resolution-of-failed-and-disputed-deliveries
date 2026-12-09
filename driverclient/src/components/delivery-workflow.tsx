import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Camera, CircleCheck, MapPin, Package } from 'lucide-react'
import { deleteTemporaryEvidence, getEvidencePolicy, getPreparedAttempt, type DriverAssignment, type EvidencePolicy, type FailureReason, type RecordDeliveryAttemptRequest } from '@/api/driverApi'
import { Button } from '@/components/ui/button'
import { createClientId } from '@/lib/client-id'
import { CameraCapture, PhotoPreview } from './camera-capture'
import { SignatureCapture } from './signature-capture'
import { DeliveryInstructions } from './delivery-instructions'
import { SlideConfirm } from './slide-confirm'
import { prepareDraft, saveDraft, submitDraft, type AttemptDraft, type CapturedPhoto } from '@/lib/attempt-draft'

type Step = 'instructions' | 'rejection' | 'outcome' | 'recipient' | 'capture' | 'review' | 'complete'
const human = (value: string) => value.replace(/([a-z])([A-Z])/g, '$1 $2')
export function DeliveryWorkflow({ assignment, userId, restored, onBack, onComplete, onAssignmentClosed }: {
  assignment: DriverAssignment; userId: string; restored?: AttemptDraft; onBack: () => void; onComplete: () => void; onAssignmentClosed: () => void
}) {
  const [step, setStep] = useState<Step>(restored ? 'capture' : 'instructions')
  const [request, setRequest] = useState<RecordDeliveryAttemptRequest>(() => restored?.request ?? {
    assignmentId: assignment.assignmentId, shipmentId: assignment.shipmentId, result: 'Delivered', handover: 'NamedRecipient',
    verificationResult: 'NotPerformed', capturedAt: new Date().toISOString(), idempotencyKey: createClientId(),
  })
  const [canFollow, setCanFollow] = useState(restored?.decisions[0]?.decision !== 'Declined')
  const [explanation, setExplanation] = useState(restored?.decisions[0]?.reason ?? '')
  const [photos, setPhotos] = useState<CapturedPhoto[]>(restored?.photos ?? [])
  const [signature, setSignature] = useState<CapturedPhoto | undefined>(restored?.signature)
  const [policy, setPolicy] = useState<EvidencePolicy>()
  const [policyLoading, setPolicyLoading] = useState(true)
  const [retry, setRetry] = useState(0)
  const [camera, setCamera] = useState(false)
  const [retakeId, setRetakeId] = useState<string>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState('')
  const [draft, setDraft] = useState<AttemptDraft | undefined>(restored)
  const draftRef = useRef<AttemptDraft | undefined>(restored)
  const lock = useRef(false)
  const immutable = Boolean(draft?.submitted)
  const failed = request.result === 'Failed'
  function edit(fields: Partial<RecordDeliveryAttemptRequest>) {
    setRequest(current => ({ ...current, ...fields })); setError('')
    if (draftRef.current) draftRef.current.serverReady = false
  }
  useEffect(() => {
    if (immutable) { setPolicyLoading(false); return }
    let cancelled = false
    setPolicyLoading(true)
    getEvidencePolicy(request).then(value => { if (!cancelled) { setPolicy(value); setPolicyLoading(false) } }).catch(failure => {
      if (!cancelled) { setError(failure.message); setPolicyLoading(false); setPolicy(undefined) }
    })
    return () => { cancelled = true }
    // Policy selection depends only on outcome, situation and handover.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request.assignmentId, request.result, request.failureReason, request.failureSubReason, request.handover, immutable, retry])
  function snapshot(nextPhotos = photos, nextSignature: CapturedPhoto | null = signature ?? null): AttemptDraft {
    const previous = draftRef.current
    const positionedPhoto = nextPhotos.find(photo => photo.latitude !== undefined)
    return { ...previous, userId, assignment, photos: nextPhotos, signature: nextSignature ?? undefined,
      request: { ...request, ...(request.latitude === undefined && positionedPhoto ? { latitude: positionedPhoto.latitude, longitude: positionedPhoto.longitude, capturedAt: positionedPhoto.capturedAt } : {}), signatureStrokeCount: nextSignature?.strokeCount ?? 0 },
      decisionCount: previous?.decisionCount ?? 0, photoCount: 0, serverReady: false,
      decisions: assignment.instructions.map((instruction, index) => ({ instructionId: instruction.id, shipmentId: assignment.shipmentId,
        decision: canFollow ? 'Accepted' : 'Declined', ...(canFollow ? {} : { reason: explanation.trim() }),
        decidedAt: request.capturedAt, idempotencyKey: previous?.decisions[index]?.idempotencyKey ?? createClientId() })),
    }
  }
  async function checkpoint(value: AttemptDraft) {
    draftRef.current = value; setDraft(value)
    try { await saveDraft(value) } catch { setError('Device storage is unavailable. Keep this screen open until confirmation.') }
  }
  useEffect(() => {
    if (immutable || step === 'complete' || step === 'review' || busy) return
    const timer = window.setTimeout(() => { void checkpoint(snapshot()) }, 250)
    return () => window.clearTimeout(timer)
    // Save metadata and device captures locally. Upload and submission remain explicit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request, photos, signature, canFollow, explanation, immutable, step, busy])
  async function deleteCapture(capture: CapturedPhoto) {
    let evidenceId = capture.evidenceId
    if (!evidenceId && draftRef.current?.attemptId) {
      const current = await getPreparedAttempt(draftRef.current.attemptId)
      if (current.submitted) {
        draftRef.current.submitted = true; await checkpoint(draftRef.current)
        throw new Error('This attempt is submitted. Its evidence cannot be changed.')
      }
      evidenceId = current.evidence.find(item => item.captureId === capture.id)?.id
    }
    if (evidenceId) await deleteTemporaryEvidence(evidenceId)
  }
  async function remove(capture: CapturedPhoto, isSignature = false) {
    if (immutable || busy) return
    setBusy(true); setError('')
    try {
      await deleteCapture(capture)
      const next = photos.filter(item => item.id !== capture.id)
      if (isSignature) setSignature(undefined); else setPhotos(next)
      await checkpoint(snapshot(isSignature ? photos : next, isSignature ? null : signature ?? null))
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Deletion failed. Your capture is retained.') }
    finally { setBusy(false) }
  }
  async function captured(photo: CapturedPhoto) {
    setCamera(false); setBusy(true)
    const next = [...photos, photo]; setPhotos(next); await checkpoint(snapshot(next))
    if (retakeId) {
      const old = photos.find(item => item.id === retakeId); setRetakeId(undefined)
      if (old) {
        try { await deleteCapture(old); const retained = next.filter(item => item.id !== old.id); setPhotos(retained); await checkpoint(snapshot(retained)) }
        catch { setError('Replacement saved. Original deletion failed; use its Delete photo button to retry.') }
      }
    }
    if (photo.latitude !== undefined) edit({ latitude: photo.latitude, longitude: photo.longitude, capturedAt: photo.capturedAt })
    setBusy(false)
  }
  async function locate() {
    setBusy(true); setError('')
    try {
      if (!navigator.geolocation) throw new Error('GPS unavailable')
      const position = await new Promise<GeolocationPosition>((resolve, reject) => navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }))
      edit({ latitude: position.coords.latitude, longitude: position.coords.longitude, capturedAt: new Date(position.timestamp).toISOString() })
    } catch { setError('GPS could not be captured. Enable location permission and retry. Required coordinates cannot be skipped.') }
    finally { setBusy(false) }
  }
  async function review() {
    if (lock.current || (!policy && !immutable)) return
    lock.current = true; setBusy(true); setError('')
    const value = immutable ? draftRef.current! : snapshot()
    draftRef.current = value; setDraft(value)
    try { await prepareDraft(value, setProgress); setDraft({ ...value }); setStep('review') }
    catch (failure) { setDraft({ ...value }); setError(failure instanceof Error ? failure.message : 'Evidence verification failed. Retry when connected.') }
    finally { lock.current = false; setBusy(false); setProgress('') }
  }
  async function submit() {
    const value = draftRef.current
    if (lock.current || !value?.serverReady) return
    lock.current = true; setBusy(true); setError('')
    try { await submitDraft(value, setProgress, onAssignmentClosed); setStep('complete'); onComplete() }
    catch (failure) { setDraft({ ...value }); setError(failure instanceof Error ? failure.message : 'Submission failed. Retry the same attempt.') }
    finally { lock.current = false; setBusy(false); setProgress('') }
  }
  const group = policy?.failureReasons.find(item => item.code === request.failureReason)
  const outcomeValid = !failed || Boolean(request.failureSubReason && request.attemptNote?.trim() && (!policy?.requireContactAttempt || request.contactAttemptMethod && request.contactAttemptOutcome))
  const recipientNeeded = Boolean(policy?.requireIdentityVerification || policy?.requireSignature || request.handover === 'AlternateRecipient')
  const recipientValid = (!policy?.requireIdentityVerification || request.verificationResult === 'Verified' && request.documentCategory) && (!policy?.requireSignature || signature) && (request.handover !== 'AlternateRecipient' || request.alternateRecipientName?.trim() && request.alternateRecipientRelationship?.trim())
  const title = { instructions: 'Delivery Instructions', rejection: 'Cannot Follow Instructions', outcome: 'Record Delivery Outcome', recipient: 'Recipient Verification', capture: 'Capture Evidence', review: 'Review & Submit', complete: 'Attempt Submitted' }[step]
  async function back() {
    setError('')
    if (step === 'instructions' || immutable) {
      try { if (!immutable) await saveDraft(snapshot()); onBack() }
      catch { setError('Could not save your work. Keep this screen open and enable device storage.') }
      return
    }
    setStep(step === 'review' ? 'capture' : step === 'capture' ? (recipientNeeded ? 'recipient' : 'outcome') : step === 'recipient' ? 'outcome' : step === 'outcome' ? (canFollow ? 'instructions' : 'rejection') : 'instructions')
  }
  function select(label: string, field: 'contactAttemptMethod' | 'contactAttemptOutcome' | 'documentCategory', options: string[]) {
    return <label className="form-label">{label}<select value={request[field] ?? ''} onChange={event => edit({ [field]: event.target.value })}><option value="">Select</option>{options.map(item => <option key={item} value={item}>{human(item)}</option>)}</select></label>
  }
  if (camera) return <CameraCapture onClose={() => { setCamera(false); setRetakeId(undefined) }} onCapture={photo => void captured(photo)} />
  if (step === 'complete') return <main className="driver-page confirmation"><div className="confirmation-icon"><CircleCheck /></div><h1>Attempt Submitted</h1><p>{failed ? 'Dispatch will process the parcel’s return to the hub.' : 'Your delivery and evidence have been recorded.'}</p><div className="soft-panel"><Package /><strong>{assignment.trackingNumber}</strong></div><Button onClick={onBack}>Back to Deliveries</Button></main>
  return <main className="driver-page workflow">
    <header className="screen-heading"><Button variant="ghost" size="icon" onClick={back} disabled={busy} aria-label="Go back"><ArrowLeft /></Button><h1>{title}</h1></header>
    <p className="workflow-reference">{assignment.trackingNumber}</p>
    {step === 'instructions' && <><h2>Follow these instructions</h2><DeliveryInstructions instructions={assignment.instructions} />
      <div className="soft-panel"><p>{assignment.requireRecipientSignature ? 'Recipient signature required. ' : ''}{assignment.requireRecipientIdVerification ? 'Named recipient ID verification required.' : ''}{!assignment.requireRecipientSignature && !assignment.requireRecipientIdVerification ? 'No signature or ID verification required.' : ''}</p></div>
      <div className="bottom-actions"><Button onClick={() => { setCanFollow(true); setStep('outcome') }}>Continue{assignment.instructions.length ? ' – I can follow these' : ''}</Button>{assignment.instructions.length > 0 && <Button variant="outline" onClick={() => { setCanFollow(false); setStep('rejection') }}>I cannot follow these instructions</Button>}</div></>}
    {step === 'rejection' && <><label className="form-label">Why can’t you follow the instructions?<textarea maxLength={450} value={explanation} onChange={event => setExplanation(event.target.value)} /></label><p className="muted">Record the obstacle, then choose the outcome separately.</p><Button disabled={!explanation.trim()} onClick={() => setStep('outcome')}>Continue</Button></>}
    {step === 'outcome' && <><h2>What was the outcome?</h2><fieldset className="outcome-choices"><legend className="sr-only">Delivery outcome</legend>{(['Delivered', 'Failed'] as const).map(value => <label key={value} className={request.result === value ? 'selected ' + value.toLowerCase() : ''}><input type="radio" name="outcome" checked={request.result === value} onChange={() => edit({ result: value, failureReason: undefined, failureSubReason: undefined, verificationResult: 'NotPerformed', documentCategory: undefined, contactAttemptMethod: undefined, contactAttemptOutcome: undefined })} /><strong>{value}</strong></label>)}</fieldset>
      {failed ? <><label className="form-label">Failure reason<select value={request.failureReason ?? ''} onChange={event => edit({ failureReason: event.target.value as FailureReason, failureSubReason: undefined, verificationResult: 'NotPerformed', documentCategory: undefined })}><option value="">Select reason</option>{policy?.failureReasons.map(item => <option key={item.code} value={item.code}>{item.label}</option>)}</select></label>
        <label className="form-label">What happened?<select value={request.failureSubReason ?? ''} onChange={event => { const match = policy?.verificationFailures.find(item => item.failureSubReason === event.target.value); edit({ failureSubReason: event.target.value, verificationResult: match?.result ?? 'NotPerformed', documentCategory: undefined }) }}><option value="">Select situation</option>{group?.subReasons.map(item => <option key={item.code} value={item.code}>{item.label}</option>)}</select></label>
        <label className="form-label">Explanation (required)<textarea maxLength={1000} value={request.attemptNote ?? ''} onChange={event => edit({ attemptNote: event.target.value })} /></label>
        {policy?.requireContactAttempt && <>{select('Contact attempted by', 'contactAttemptMethod', policy.contactMethods)}{select('Contact outcome', 'contactAttemptOutcome', policy.contactOutcomes)}</>}
      </> : <div className="form-label"><span>Handover</span>{policy?.allowAlternateRecipient || (!policy?.requireSignature && !policy?.requireIdentityVerification) ? <select aria-label="Handover" value={request.handover ?? 'NamedRecipient'} onChange={event => edit({ handover: event.target.value as RecordDeliveryAttemptRequest['handover'] })}><option value="NamedRecipient">Named recipient</option>{policy?.allowAlternateRecipient && <option value="AlternateRecipient">Customer-authorized alternate recipient</option>}{!policy?.requireSignature && !policy?.requireIdentityVerification && <option value="SafePlace">Safe place (photo required)</option>}</select> : <p className="muted">Named recipient only</p>}</div>}
      <div className="bottom-actions"><Button disabled={!outcomeValid || !policy || policyLoading} onClick={() => setStep(!failed && recipientNeeded ? 'recipient' : 'capture')}>Continue</Button></div></>}
    {step === 'recipient' && <><p className="muted">Confirm the recipient before handing over the parcel.</p>
      {request.handover === 'AlternateRecipient' && <><label className="form-label">Recipient name<input maxLength={150} value={request.alternateRecipientName ?? ''} onChange={event => edit({ alternateRecipientName: event.target.value })} /></label><label className="form-label">Relationship to named recipient<input maxLength={100} value={request.alternateRecipientRelationship ?? ''} onChange={event => edit({ alternateRecipientRelationship: event.target.value })} /></label></>}
      {policy?.requireIdentityVerification && <><h2>Check the named recipient’s ID</h2><p className="muted">Compare the document with the named recipient. Record only the result and category. Do not photograph ID documents or enter document numbers.</p><label className="form-label">Verification result<select value={request.verificationResult ?? 'NotPerformed'} onChange={event => {
        const failure = policy.verificationFailures.find(item => item.result === event.target.value)
        if (failure) { edit({ result: 'Failed', failureReason: failure.failureReason, failureSubReason: failure.failureSubReason, verificationResult: failure.result, documentCategory: undefined }); setStep('outcome') }
        else edit({ verificationResult: event.target.value as RecordDeliveryAttemptRequest['verificationResult'] })
      }}><option value="NotPerformed">Not checked yet</option><option value="Verified">Verified against named recipient</option>{policy.verificationFailures.map(item => <option key={item.result} value={item.result}>{item.label}</option>)}</select></label>{request.verificationResult === 'Verified' && select('Document category', 'documentCategory', policy.documentCategories)}</>}
      {policy?.requireSignature && <><SignatureCapture value={signature} disabled={busy} onSave={value => { setSignature(value); void checkpoint(snapshot(photos, value)) }} onClear={() => { if (signature) void remove(signature, true) }} /><Button variant="outline" onClick={() => { edit({ result: 'Failed', ...policy.signatureRefusal }); setStep('outcome') }}>Recipient refuses to sign</Button></>}
      <div className="bottom-actions"><Button disabled={!recipientValid} onClick={() => setStep('capture')}>Continue</Button></div></>}
    {step === 'capture' && <>{immutable ? <p>This attempt is submitted. Retry to finish its confirmation.</p> : <><section className="capture-panel"><Camera /><h2>{policy?.requirePhoto ? 'Delivery photo required' : policy?.recommendPhoto ? 'Photo recommended when safe' : 'Photo optional'}</h2><p className="muted">Use the device camera for relevant parcel or location evidence. Avoid photographing identity documents.</p><Button disabled={busy || policyLoading} onClick={() => setCamera(true)}><Camera />Open Camera</Button></section>
      <div className="photo-grid">{photos.map(photo => <figure key={photo.id}><PhotoPreview photo={photo} /><figcaption>{new Date(photo.capturedAt).toLocaleString()}</figcaption><div className="flex flex-wrap gap-2"><Button variant="outline" disabled={busy} onClick={() => { setRetakeId(photo.id); setCamera(true) }}>Retake photo</Button><Button variant="outline" disabled={busy} onClick={() => void remove(photo)}>Delete photo</Button></div></figure>)}</div>
      <div className="soft-panel"><MapPin /><div><strong>Location & time {policy?.requireGps ? '(required)' : '(optional)'}</strong><p className="muted">{request.latitude !== undefined ? 'Location captured from this device' : 'No location captured.'}</p>{request.latitude !== undefined && request.longitude !== undefined && <iframe className="driver-location-map" title="Captured delivery location" loading="lazy" referrerPolicy="no-referrer" src={`https://www.openstreetmap.org/export/embed.html?bbox=${request.longitude - 0.006}%2C${request.latitude - 0.004}%2C${request.longitude + 0.006}%2C${request.latitude + 0.004}&layer=mapnik&marker=${request.latitude}%2C${request.longitude}`} />}<p className="muted">{new Date(request.capturedAt).toLocaleString()}</p><Button variant="outline" disabled={busy} onClick={() => void locate()}>Capture device location</Button></div></div></>}
      <div className="bottom-actions"><Button disabled={busy || (!immutable && (!policy || policyLoading || !outcomeValid || (!failed && !recipientValid) || (policy.requirePhoto && photos.length === 0) || (policy.requireGps && request.latitude === undefined)))} onClick={() => void review()}>Verify evidence & review</Button>{!immutable && <Button variant="outline" disabled={busy} onClick={() => setStep('outcome')}>Edit outcome or recipient</Button>}</div></>}
    {step === 'review' && <><div className="review-panel"><section><Package /><div><span>Tracking number</span><strong>{assignment.trackingNumber}</strong></div></section><section><div><span>Outcome</span><strong>{request.result}</strong>{failed && <p>{human(request.failureSubReason ?? '')}: {request.attemptNote}</p>}</div></section><section><div><span>Recipient verification</span><strong>{human(request.verificationResult ?? 'NotPerformed')}</strong>{request.documentCategory && <p>{human(request.documentCategory)}</p>}{request.handover === 'AlternateRecipient' && <p>{request.alternateRecipientName} · {request.alternateRecipientRelationship}</p>}</div></section><section><div><span>Evidence</span><strong>{photos.length} photo(s){signature ? ' · Signature captured' : ''}</strong><p>{request.latitude !== undefined ? request.latitude.toFixed(5) + ', ' + request.longitude?.toFixed(5) : 'Location not recorded'}</p><p>{new Date(request.capturedAt).toLocaleString()}</p></div></section><section><div><span>Instruction decision</span><strong>{assignment.instructions.length ? (canFollow ? 'Accepted' : 'Declined') : 'No special instructions'}</strong>{!canFollow && <p>{explanation}</p>}</div></section></div>
      <div className="photo-grid">{photos.map(photo => <PhotoPreview key={photo.id} photo={photo} />)}{signature && <figure><PhotoPreview photo={signature} /><figcaption>Recipient signature</figcaption></figure>}</div>
      <div className="bottom-actions"><SlideConfirm key={error} label={failed ? 'Slide to confirm failed attempt' : 'Slide to confirm delivery'} disabled={!draft?.serverReady} busy={busy} onConfirm={() => void submit()} /></div></>}
    {policyLoading && <p role="status" className="muted">Checking delivery requirements…</p>}{!policy && !policyLoading && !immutable && <Button variant="outline" onClick={() => setRetry(value => value + 1)}>Retry requirements</Button>}
    {busy && <p role="status" className="muted">{progress || 'Saving…'}</p>}{error && <p role="alert" className="error-panel">{error}</p>}
  </main>
}
