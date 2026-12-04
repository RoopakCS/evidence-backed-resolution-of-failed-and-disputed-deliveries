// ChatbotService.DTOs; MessageSender is serialized as a numeric enum.
export interface AssistantCitation {
  retrievedAt?: string | null;
  sourceType: string;
  sourceId: string;
  displayText: string;
}

export interface EvidenceAttachment {
  evidenceId: string;
  attemptId: string;
  mediaType: string;
  url: string;
}

export interface ChatMessage {
  id: string;
  sender: 0 | 1 | 2;
  content: string;
  createdAt: string;
  citations: AssistantCitation[];
  // Temporary URLs are retained only in live React state, never browser storage.
  attachments?: EvidenceAttachment[];
}

export interface ChatHistoryResponse {
  conversationId: string;
  messages: ChatMessage[];
  hasMore?: boolean;
  nextBeforeMessageId?: string | null;
}

export interface SendMessageResponse {
  userMessage: ChatMessage;
  assistantMessage: ChatMessage;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isCitation(value: unknown): value is AssistantCitation {
  return isRecord(value)
    && typeof value.sourceType === 'string'
    && typeof value.sourceId === 'string'
    && typeof value.displayText === 'string';
}

function isEvidenceAttachment(value: unknown): value is EvidenceAttachment {
  if (!isRecord(value)
    || typeof value.evidenceId !== 'string' || !value.evidenceId.trim()
    || typeof value.attemptId !== 'string' || !value.attemptId.trim()
    || typeof value.mediaType !== 'string'
    || !['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(value.mediaType)
    || typeof value.url !== 'string') return false;
  try {
    const url = new URL(value.url);
    return url.protocol === 'https:' && !url.username && !url.password
      && ['api.cloudinary.com', 'res.cloudinary.com'].includes(url.hostname);
  } catch {
    return false;
  }
}

export function isChatMessage(value: unknown): value is ChatMessage {
  return isRecord(value)
    && typeof value.id === 'string' && value.id.trim().length > 0
    && (value.sender === 0 || value.sender === 1 || value.sender === 2)
    && typeof value.content === 'string' && value.content.trim().length > 0
    && typeof value.createdAt === 'string' && Number.isFinite(Date.parse(value.createdAt))
    && Array.isArray(value.citations) && value.citations.every(isCitation)
    && (value.attachments === undefined
      || (Array.isArray(value.attachments) && value.attachments.every(isEvidenceAttachment)));
}

export function isChatHistory(value: unknown): value is ChatHistoryResponse {
  return isRecord(value)
    && typeof value.conversationId === 'string' && value.conversationId.trim().length > 0
    && Array.isArray(value.messages) && value.messages.every(isChatMessage)
    && new Set(value.messages.map((message) => message.id)).size === value.messages.length;
}

export function isChatHistoryPage(value: unknown): value is ChatHistoryResponse {
  return isChatHistory(value)
    && typeof value.hasMore === 'boolean'
    && (value.hasMore
      ? value.messages.length > 0 && value.nextBeforeMessageId === value.messages[0].id
      : value.nextBeforeMessageId === null);
}

export function prependChatMessages<T extends ChatMessage>(older: T[], current: T[]): T[] {
  const existing = new Set(current.map((message) => message.id));
  return [...older.filter((message) => !existing.has(message.id)), ...current];
}

export function isSendMessageResponse(value: unknown): value is SendMessageResponse {
  return isRecord(value)
    && isChatMessage(value.userMessage) && value.userMessage.sender === 0
    && isChatMessage(value.assistantMessage) && value.assistantMessage.sender === 1
    && value.userMessage.id !== value.assistantMessage.id;
}
