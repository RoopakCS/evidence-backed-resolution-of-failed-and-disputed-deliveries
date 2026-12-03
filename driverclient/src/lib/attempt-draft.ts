import { getAttemptEvidence, recordDriverAttempt, recordInstructionDecision, uploadAttemptEvidence, type DriverAssignment, type InstructionDecisionRequest, type RecordDeliveryAttemptRequest } from '@/api/driverApi'

export interface CapturedPhoto {
  id: string
  file: File
  capturedAt: string
  latitude?: number
  longitude?: number
}

export interface AttemptDraft {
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

// Every acknowledged stage is persisted before proceeding. Replays retain the original payload and key.
export async function submitDraft(draft: AttemptDraft, progress: (message: string) => void, onAssignmentClosed: () => void) {
  if (!navigator.onLine) throw new Error('You are offline. This attempt is saved on this device. Retry when connected.')
  if (!draft.attemptId) {
    progress('Recording delivery outcome…')
    const attempt = await recordDriverAttempt(draft.request)
    draft.attemptId = attempt.attemptId
    onAssignmentClosed()
    await saveDraft(draft)
  } else onAssignmentClosed()
  while (draft.decisionCount < draft.decisions.length) {
    progress('Saving instruction decision…')
    await recordInstructionDecision({ ...draft.decisions[draft.decisionCount], deliveryAttemptId: draft.attemptId })
    draft.decisionCount++
    await saveDraft(draft)
  }
  while (draft.photoCount < draft.photos.length) {
    progress(`Uploading photo ${draft.photoCount + 1} of ${draft.photos.length}…`)
    const photo = draft.photos[draft.photoCount]
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await photo.file.arrayBuffer())), value => value.toString(16).padStart(2, '0')).join('')
    const evidence = await getAttemptEvidence(draft.attemptId)
    if (!evidence.some(item => item.contentHash === hash)) {
      await uploadAttemptEvidence(draft.attemptId, photo.file, 'DeliveryPhoto')
    }
    draft.photoCount++
    await saveDraft(draft)
  }
  await clearDraft(draft.userId)
  return draft.attemptId
}
