import { useRef, useState } from 'react'
import { ArrowLeft, Camera, Check, CircleCheck, MapPin, Package } from 'lucide-react'
import type { DriverAssignment, FailureReason } from '@/api/driverApi'
import { Button } from '@/components/ui/button'
import { CameraCapture, PhotoPreview } from './camera-capture'
import { SlideConfirm } from './slide-confirm'
import { saveDraft, submitDraft, type AttemptDraft, type CapturedPhoto } from '@/lib/attempt-draft'

const failureReasons: [FailureReason, string][] = [['RecipientUnavailable', 'Recipient unavailable'], ['AddressIssue', 'Address issue'], ['AccessBlocked', 'Access blocked'], ['RecipientRefused', 'Recipient refused'], ['Other', 'Other']]
const rejectionReasons = ['Recipient unavailable', 'Restricted access', 'Unsafe location', 'Address not found', 'Other']
type Step = 'instructions' | 'rejection' | 'outcome' | 'capture' | 'review' | 'complete'

export function DeliveryWorkflow({ assignment, userId, restored, onBack, onComplete, onAssignmentClosed }: {
  assignment: DriverAssignment; userId: string; restored?: AttemptDraft; onBack: () => void; onComplete: () => void; onAssignmentClosed: () => void
}) {
  const [step, setStep] = useState<Step>(restored ? 'review' : 'instructions')
  const [canFollow, setCanFollow] = useState(true)
  const [rejection, setRejection] = useState('')
  const [explanation, setExplanation] = useState('')
  const [result, setResult] = useState<'Delivered' | 'Failed'>('Delivered')
  const [reason, setReason] = useState<FailureReason>('RecipientUnavailable')
  const [note, setNote] = useState('')
  const [photos, setPhotos] = useState<CapturedPhoto[]>(restored?.photos ?? [])
  const [camera, setCamera] = useState(false)
  const [retakeId, setRetakeId] = useState<string>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState('')
  const [draft, setDraft] = useState<AttemptDraft | undefined>(restored)
  const lock = useRef(false)
  const currentPhotos = draft?.photos ?? photos
  const request = draft?.request
  const outcome = request?.result ?? result
  const valid = currentPhotos.length > 0 && (outcome !== 'Failed' || Boolean((request?.failureReason ?? reason) && (request?.attemptNote ?? note).trim())) && (draft ? draft.decisions.every(decision => decision.decision !== 'Declined' || Boolean(decision.reason?.trim())) : canFollow || Boolean(rejection && explanation.trim()))
  const first = currentPhotos[0]
  const stepNumber = step === 'instructions' || step === 'rejection' ? 1 : step === 'outcome' ? 2 : 3
  const title = { instructions: 'Delivery Instructions', rejection: 'Cannot Follow Instructions', outcome: 'Record Delivery Outcome', capture: 'Capture Evidence', review: 'Review & Submit', complete: 'Attempt Submitted' }[step]

  function back() {
    setError('')
    if (step === 'instructions' || draft) { onBack(); return }
    setStep(step === 'rejection' ? 'instructions' : step === 'outcome' ? (canFollow ? 'instructions' : 'rejection') : step === 'capture' ? 'outcome' : 'capture')
  }
  function createDraft(capturedPhotos: CapturedPhoto[]): AttemptDraft {
    const capture = capturedPhotos[0]
    return {
      userId, assignment, photos: capturedPhotos, decisionCount: 0, photoCount: 0,
      request: { assignmentId: assignment.assignmentId, shipmentId: assignment.shipmentId, result, ...(result === 'Failed' ? { failureReason: reason, attemptNote: note.trim() } : {}), capturedAt: capture.capturedAt, ...(capture.latitude !== undefined ? { latitude: capture.latitude, longitude: capture.longitude } : {}), idempotencyKey: crypto.randomUUID() },
      decisions: assignment.instructions.map(instruction => ({ instructionId: instruction.id, shipmentId: assignment.shipmentId, decision: canFollow ? 'Accepted' : 'Declined', ...(canFollow ? {} : { reason: `${rejection}: ${explanation.trim()}` }), decidedAt: capture.capturedAt, idempotencyKey: crypto.randomUUID() })),
    }
  }
  async function captured(photo: CapturedPhoto) {
    const next = retakeId ? photos.map(item => item.id === retakeId ? photo : item) : [...photos, photo]
    setPhotos(next); setRetakeId(undefined); setCamera(false); setError('')
    try { await saveDraft(createDraft(next)) }
    catch { setError('Could not save the photo on this device. Keep this screen open and enable device storage before submitting.') }
  }
  async function submit() {
    if (lock.current || !valid) return
    lock.current = true; setBusy(true); setError('')
    try {
      let submission = draft
      if (!submission) {
        if (!first) throw new Error('Capture at least one photo before submitting.')
        submission = createDraft(photos)
      }
      setDraft(submission)
      await saveDraft(submission)
      await submitDraft(submission, setProgress, onAssignmentClosed)
      setStep('complete'); onComplete()
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Submission failed. Please retry.') }
    finally { lock.current = false; setBusy(false); setProgress('') }
  }

  if (camera) return <CameraCapture onClose={() => { setCamera(false); setRetakeId(undefined) }} onCapture={photo => void captured(photo)} />
  if (step === 'complete') return <main className="driver-page confirmation">
    <div className="confirmation-icon"><CircleCheck aria-hidden="true" /></div><h1>{outcome === 'Delivered' ? 'Delivered Successfully' : 'Delivery Attempt Recorded'}</h1>
    <p>{outcome === 'Delivered' ? 'The delivery has been recorded successfully.' : 'The failed delivery attempt is recorded. Dispatch will process the parcel’s return to the hub.'}</p>
    <div className="soft-panel"><Package aria-hidden="true" /><div><strong>{assignment.trackingNumber}</strong><p>{outcome}</p></div></div>
    <Button className="w-full" onClick={onBack}>Back to Deliveries</Button>
  </main>
  return <main className="driver-page workflow">
    <header className="screen-heading"><Button variant="ghost" size="icon" onClick={back} disabled={busy} aria-label="Go back"><ArrowLeft /></Button><h1>{title}</h1></header>
    {step !== 'review' && <div className="step-progress"><p>Step {stepNumber} of 3</p><progress max={3} value={stepNumber} aria-label="Delivery workflow progress" /></div>}
    {step === 'instructions' && <><h2>Follow these instructions</h2><p className="muted">Review the customer's preferences before attempting delivery.</p>
      {assignment.instructions.length ? <ol className="instruction-list">{assignment.instructions.map((instruction, index) => <li key={instruction.id}><span className="number">{index + 1}</span><div><strong>{instruction.instructionType}</strong><p>{instruction.instructionText || 'No additional description.'}</p></div></li>)}</ol> : <div className="soft-panel"><Package /><p>No special instructions for this delivery.</p></div>}
      <div className="bottom-actions"><Button onClick={() => { setCanFollow(true); setStep('outcome') }}>{assignment.instructions.length ? 'I can follow these instructions' : 'Continue to delivery outcome'}</Button>
        {assignment.instructions.length > 0 && <Button variant="outline" onClick={() => { setCanFollow(false); setStep('rejection') }}>I cannot follow these instructions</Button>}</div>
    </>}
    {step === 'rejection' && <><h2>Why can't you follow the instructions?</h2><fieldset className="choices"><legend className="sr-only">Obstacle</legend>{rejectionReasons.map(label => <label key={label}><input type="radio" name="obstacle" checked={rejection === label} onChange={() => setRejection(label)} />{label}</label>)}</fieldset>
      <label className="form-label">Provide a short explanation<textarea maxLength={450} value={explanation} onChange={event => setExplanation(event.target.value)} placeholder="Explain the obstacle at this delivery location." /></label>
      <p className="muted">This records an instruction decision. You will choose the delivery outcome separately and capture supporting evidence.</p>
      <div className="bottom-actions"><Button disabled={!rejection || !explanation.trim()} onClick={() => setStep('outcome')}>Continue</Button></div></>}
    {step === 'outcome' && <><h2>What was the outcome?</h2><fieldset className="outcome-choices"><legend className="sr-only">Delivery outcome</legend>{(['Delivered', 'Failed'] as const).map(value => <label key={value} className={result === value ? `selected ${value.toLowerCase()}` : ''}><input type="radio" name="outcome" checked={result === value} onChange={() => setResult(value)} /><div><strong>{value}</strong><p>{value === 'Delivered' ? 'The package was successfully delivered.' : "I couldn't deliver the package."}</p></div></label>)}</fieldset>
      {result === 'Failed' && <><label className="form-label">Failure reason<select value={reason} onChange={event => setReason(event.target.value as FailureReason)}>{failureReasons.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <label className="form-label">What happened? <span className="muted">Required</span><textarea maxLength={1000} value={note} onChange={event => setNote(event.target.value)} placeholder="Describe why this delivery failed." /></label></>}
      <div className="bottom-actions"><Button disabled={result === 'Failed' && !note.trim()} onClick={() => setStep('capture')}>Continue</Button></div></>}
    {step === 'capture' && <><section className="capture-panel"><div className="capture-icon"><Camera /></div><h2>{photos.length ? 'Evidence captured' : 'Take a photo'}</h2><p className="muted">Capture the parcel and delivery location with your device camera.</p><Button onClick={() => setCamera(true)}><Camera />{photos.length ? 'Take another photo' : 'Open Camera'}</Button></section>
      <div className="photo-grid">{photos.map(photo => <figure key={photo.id}><PhotoPreview photo={photo} /><figcaption>{new Date(photo.capturedAt).toLocaleTimeString()} · {photo.latitude === undefined ? 'Location unavailable' : 'GPS captured'}</figcaption><Button variant="outline" onClick={() => { setRetakeId(photo.id); setCamera(true) }}>Retake photo</Button></figure>)}</div>
      <div className="soft-panel"><MapPin /><div><strong>Location & time</strong><p className="muted">Captured automatically with each photo. {photos.length > 0 && first?.latitude === undefined ? 'Location permission was denied or GPS was unavailable. You can continue without coordinates; no location will be invented.' : 'Allow location access when prompted.'}</p></div></div>
      <div className="bottom-actions"><Button disabled={!photos.length} onClick={() => setStep('review')}>Review attempt</Button></div></>}
    {step === 'review' && <><div className="review-panel"><section><Package /><div><span>Tracking number</span><strong>{assignment.trackingNumber}</strong></div></section><section><Check /><div><span>Outcome</span><strong>{outcome}</strong></div></section>
      <section><Check /><div><span>Instruction decision</span><strong>{draft ? (draft.decisions.length ? draft.decisions[0].decision : 'No special instructions') : (assignment.instructions.length ? (canFollow ? 'Accepted' : 'Declined') : 'No special instructions')}</strong><p className="muted">Acceptance records willingness, not completion.</p></div></section>
      {(request?.failureReason || outcome === 'Failed') && <section><div><span>Failure reason & note</span><strong>{(request?.failureReason ?? reason).replace(/([a-z])([A-Z])/g, '$1 $2')}</strong><p>{request?.attemptNote ?? note}</p></div></section>}
      <section><Camera /><div><span>Evidence</span><strong>{currentPhotos.length} photo{currentPhotos.length === 1 ? '' : 's'} captured</strong></div></section>
      <section><MapPin /><div><span>Location</span><strong>{first?.latitude !== undefined ? `${first.latitude.toFixed(5)}, ${first.longitude?.toFixed(5)}` : 'Unavailable — not recorded'}</strong><span>Capture time</span><strong>{first ? new Date(first.capturedAt).toLocaleString() : 'Unavailable'}</strong></div></section></div>
      <div className="photo-grid">{currentPhotos.map(photo => <PhotoPreview key={photo.id} photo={photo} />)}</div>
      {draft && <p className="muted">Your submission is saved on this device. Retry to finish any remaining steps.</p>}
      <div className="bottom-actions"><SlideConfirm key={error} label={outcome === 'Delivered' ? 'Slide to confirm delivery' : 'Slide to confirm failed attempt'} disabled={!valid} busy={busy} onConfirm={() => void submit()} />{busy && <p role="status" className="muted">{progress || 'Saving attempt…'}</p>}</div></>}
    {error && <p role="alert" className="error-panel">{error} {draft?.attemptId ? 'The outcome is already recorded; retry to finish the evidence and instruction records.' : ''}</p>}
  </main>
}
