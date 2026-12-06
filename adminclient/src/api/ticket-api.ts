import { getAdminJson, mutateAdminJson, type ShipmentDetail } from '@/api/admin-api'

export interface TicketEvent {
  eventId: string
  description: string
  createdAt: string
}

export interface Ticket {
  ticketId: string
  shipmentId: string
  ticketNumber: string
  title: string
  description: string
  severity: string
  status: string
  blocksDelivery: boolean
  nextAction: string | null
  resolution: string | null
  linkedAttemptIds?: string[]
  linkedEvidenceIds?: string[]
  events?: TicketEvent[]
}

export interface TicketPage {
  items: Ticket[]
  totalPages: number
}

export interface ProofMedia {
  evidenceId: string
  mediaType: string
  downloadUrl: string | null
}

export interface Proof {
  attemptId: string
  failureReason: string
  failureSubReason: string
  attemptNote: string
  capturedAt: string
  latitude: number | null
  longitude: number | null
  media: ProofMedia[]
}

export interface ResolveTicketRequest {
  targetStatus: 'Resolved' | 'Escalated' | 'Closed'
  resolution: string
  nextAction: string | null
}

export interface TicketFilters {
  status?: string
  severity?: string
  search?: string
}

export interface ChatTranscriptMessage {
  id: string
  sender: string
  content: string
  createdAt: string
}

export interface ChatTranscript {
  summary?: string | null
  messages: ChatTranscriptMessage[]
}

export async function listTickets(
  page: number,
  pageSize = 20,
  filters?: TicketFilters
): Promise<TicketPage> {
  const params = new URLSearchParams({
    page: String(page),
    pageSize: String(pageSize),
  })
  if (filters?.status && filters.status !== 'All') params.set('status', filters.status)
  if (filters?.severity && filters.severity !== 'All') params.set('severity', filters.severity)
  if (filters?.search?.trim()) params.set('search', filters.search.trim())

  const data = await getAdminJson<TicketPage>(`/api/v1/tickets?${params.toString()}`)
  if (!Array.isArray(data.items)) {
    throw new Error('Ticket service returned an unexpected response. Check the ticket API proxy.')
  }
  return data
}

export function getTicket(ticketId: string): Promise<Ticket> {
  return getAdminJson<Ticket>(`/api/v1/tickets/${encodeURIComponent(ticketId)}`)
}

export function updateTicketStatus(ticketId: string, body: ResolveTicketRequest): Promise<void> {
  return mutateAdminJson<void>(`/api/v1/tickets/${encodeURIComponent(ticketId)}/status`, 'PUT', body)
}

export async function getAttemptProof(attemptId: string): Promise<Proof> {
  const attempt = await getAdminJson<Omit<Proof, 'media'>>(`/api/attempts/${encodeURIComponent(attemptId)}`)
  const media = await getAdminJson<ProofMedia[]>(`/api/evidence/attempt/${encodeURIComponent(attemptId)}`)
  return { ...attempt, media }
}

export function getTicketShipment(shipmentId: string): Promise<ShipmentDetail> {
  return getAdminJson<ShipmentDetail>(`/api/shipments/${encodeURIComponent(shipmentId)}`)
}

export async function getChatbotTranscript(shipmentId: string): Promise<ChatTranscript | null> {
  try {
    return await getAdminJson<ChatTranscript>(`/api/chatbot/shipments/${encodeURIComponent(shipmentId)}/transcript`)
  } catch {
    return null
  }
}

export interface ExceptionRule {
  ruleId: string
  name: string
  description: string
  thresholdValue: number
  unit: string
  enabled: boolean
}

export function listExceptionRules(): Promise<ExceptionRule[]> {
  return getAdminJson<ExceptionRule[]>('/api/v1/exception-rules')
}

export function updateExceptionRule(
  ruleId: string,
  body: Pick<ExceptionRule, 'thresholdValue' | 'enabled'>
): Promise<ExceptionRule> {
  return mutateAdminJson<ExceptionRule>(`/api/v1/exception-rules/${encodeURIComponent(ruleId)}`, 'PUT', body)
}
