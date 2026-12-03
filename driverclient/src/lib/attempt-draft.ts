import { getPreparedAttempt, prepareDriverAttempt, updatePreparedAttempt, finalizeDriverAttempt, recordInstructionDecision, uploadAttemptEvidence, type DriverAssignment, type InstructionDecisionRequest, type RecordDeliveryAttemptRequest } from '@/api/driverApi'

export interface CapturedPhoto {
  evidenceId?: string
  strokeCount?: number
  id: string
  file: File
  capturedAt: string
  latitude?: number
  longitude?: number
}

export interface AttemptDraft {
  signature?: CapturedPhoto
  submitted?: boolean
  serverReady?: boolean
  userId: string
  assignment: DriverAssignment
  request: RecordDeliveryAttemptRequest
  decisions: InstructionDecisionRequest[]
  photos: CapturedPhoto[]
  attemptId?: string
  decisionCount: number
  photoCount: number
}

async function database() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('docket-driver-work', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('drafts', { keyPath: 'userId' })
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function draftOperation<T>(mode: IDBTransactionMode, operation: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await database()
  return new Promise((resolve, reject) => {
    const tx = db.transaction('drafts', mode)
    const request = operation(tx.objectStore('drafts'))
    tx.oncomplete = () => { db.close(); resolve(request.result) }
    tx.onerror = () => { db.close(); reject(tx.error) }
    tx.onabort = () => { db.close(); reject(tx.error) }
  })
}

export const saveDraft = (draft: AttemptDraft) => draftOperation('readwrite', store => store.put(draft))
export const loadDraft = (userId: string) => draftOperation<AttemptDraft | undefined>('readonly', store => store.get(userId))
export const clearDraft = (userId: string) => draftOperation('readwrite', store => store.delete(userId))

// Preparation never closes an assignment. Only a successful final submit does.
export async function prepareDraft(draft: AttemptDraft, progress: (message: string) => void) {
  if (!navigator.onLine) throw new Error('You are offline. Your captured evidence stays on this device until you reconnect.')
  await saveDraft(draft)
  let prepared
  try { prepared = draft.attemptId ? await getPreparedAttempt(draft.attemptId) : await prepareDriverAttempt(draft.request) }
  catch (failure) {
    if (!draft.attemptId || !(failure instanceof Error) || !('statusCode' in failure) || failure.statusCode !== 404) throw failure
    // Only abandoned drafts expire. Retained device files can start a fresh draft.
    draft.attemptId = undefined
    for (const capture of [...draft.photos, ...(draft.signature ? [draft.signature] : [])]) capture.evidenceId = undefined
    prepared = await prepareDriverAttempt(draft.request)
  }
  draft.attemptId = prepared.attemptId
  if (prepared.submitted) { draft.submitted = true; draft.serverReady = true; await saveDraft(draft); return prepared }
  prepared = await updatePreparedAttempt(prepared.attemptId, draft.request, prepared.version)
  await saveDraft(draft)
  for (const capture of [...draft.photos, ...(draft.signature ? [draft.signature] : [])]) {
    const existing = prepared.evidence.find(item => item.captureId === capture.id && item.isConfirmed && !item.deletionRequested)
    if (existing) capture.evidenceId = existing.id
    else {
      progress(capture === draft.signature ? 'Verifying signature…' : 'Verifying captured photo…')
      const evidence = await uploadAttemptEvidence(draft.attemptId, capture.file, capture === draft.signature ? 'Signature' : 'DeliveryPhoto', capture)
      capture.evidenceId = evidence.evidenceId
    }
    await saveDraft(draft)
  }
  prepared = await getPreparedAttempt(draft.attemptId)
  draft.serverReady = prepared.ready
  await saveDraft(draft)
  if (!prepared.ready) throw new Error(prepared.policy.errors.join(' '))
  return prepared
}

export async function submitDraft(draft: AttemptDraft, progress: (message: string) => void, onAssignmentClosed: () => void) {
  if (!navigator.onLine) throw new Error('You are offline. Your reviewed attempt is saved on this device.')
  if (!draft.attemptId) throw new Error('Verify the current evidence before confirming.')
  if (!draft.submitted) {
    progress('Confirming delivery attempt…')
    await finalizeDriverAttempt(draft.attemptId)
    draft.submitted = true
    await saveDraft(draft)
  }
  onAssignmentClosed()
  while (draft.decisionCount < draft.decisions.length) {
    progress('Saving instruction decision…')
    await recordInstructionDecision({ ...draft.decisions[draft.decisionCount], deliveryAttemptId: draft.attemptId })
    draft.decisionCount++
    await saveDraft(draft)
  }
  await clearDraft(draft.userId)
  return draft.attemptId
}
