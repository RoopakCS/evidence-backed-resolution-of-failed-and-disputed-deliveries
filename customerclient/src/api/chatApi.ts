import { AuthApiError, fetchWithAuth } from './authApi.ts';
import { isChatHistoryPage, isSendMessageResponse } from '../types/chat.ts';
import type { ChatHistoryResponse, SendMessageResponse } from '../types/chat';

export class ChatApiError extends Error {
  readonly statusCode: number;

  constructor(statusCode: number, customMessage?: string) {
    super(customMessage || chatErrorMessage(statusCode));
    this.name = 'ChatApiError';
    this.statusCode = statusCode;
  }
}

function chatErrorMessage(status: number): string {
  if (status === 401) return 'Your session may have expired. Please sign in again.';
  if (status === 403) return 'You don’t have permission to use this conversation.';
  if (status === 429) return 'I’m receiving too many requests right now. Please give me a moment.';
  if (status === 0) return 'I couldn’t reach the server. Please try again.';
  if (status === 400) return 'Please check your message and try again.';
  if (status === 502) return 'I didn’t receive a complete reply. Please reload the conversation before trying again.';
  return 'The assistant is unavailable right now. Please try again shortly.';
}

export function getChatErrorMessage(error: unknown): string {
  return error instanceof ChatApiError ? error.message : chatErrorMessage(0);
}

async function requestChat<T>(
  path: string,
  init: RequestInit,
  validate: (value: unknown) => value is T,
): Promise<T> {
  try {
    // Reuse the portal's JWT forwarding and refresh flow. Never replay network failures.
    const response = await fetchWithAuth(path, init);
    if (!response.ok) throw new ChatApiError(response.status);

    let body: unknown;
    try {
      body = await response.json();
    } catch {
      throw new ChatApiError(502);
    }
    if (!validate(body)) throw new ChatApiError(502);
    return body;
  } catch (error) {
    if (init.signal?.aborted) throw new DOMException('Request cancelled', 'AbortError');
    if (error instanceof ChatApiError) throw error;
    throw new ChatApiError(error instanceof AuthApiError ? error.statusCode : 0);
  }
}

export function getChatHistory(signal?: AbortSignal, beforeMessageId?: string): Promise<ChatHistoryResponse> {
  const query = new URLSearchParams({ pageSize: '10' });
  if (beforeMessageId) query.set('beforeMessageId', beforeMessageId);
  return requestChat(`/api/chat/history?${query}`, { method: 'GET', signal }, isChatHistoryPage);
}

export function sendChatMessage(message: string, signal?: AbortSignal): Promise<SendMessageResponse> {
  return requestChat('/api/chat/messages', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message }),
    signal,
  }, isSendMessageResponse);
}

export interface SseEvent {
  event: string;
  data: string;
}

export type ChatStreamStatus =
  | { type: 'acknowledgement_delta'; text: string; sequence: number }
  | { type: 'processing'; stage: 'thinking' | 'generating' | 'complete' }
  | { type: 'acknowledgement'; text: string }
  | { type: 'text_delta'; roundId: number; sequence: number; text: string }
  | { type: 'text_reset'; roundId: number }
  | { type: 'tool_status'; toolName: string; message?: string }
  | { type: 'tool_completed'; toolName: string };

export function extractSseEvents(buffer: string): { events: SseEvent[]; remainder: string } {
  const normalized = buffer.replace(/\r\n/g, '\n').replace(/\r(?!$)/g, '\n');
  const events: SseEvent[] = [];
  let start = 0;

  while (true) {
    const delimiterIndex = normalized.indexOf('\n\n', start);
    if (delimiterIndex === -1) break;

    const rawBlock = normalized.slice(start, delimiterIndex);
    start = delimiterIndex + 2;

    if (!rawBlock.trim()) continue;

    let eventName = 'message';
    const dataLines: string[] = [];

    for (const line of rawBlock.split('\n')) {
      if (line.startsWith(':')) continue;
      const colonIndex = line.indexOf(':');
      const field = colonIndex === -1 ? line : line.slice(0, colonIndex);
      let value = colonIndex === -1 ? '' : line.slice(colonIndex + 1);
      if (value.startsWith(' ')) value = value.slice(1);

      if (field === 'event') eventName = value;
      else if (field === 'data') dataLines.push(value);
    }

    if (dataLines.length > 0) {
      events.push({ event: eventName, data: dataLines.join('\n') });
    }
  }

  return { events, remainder: normalized.slice(start) };
}

export async function consumeChatSseStream(
  body: ReadableStream<Uint8Array>,
  onStatus?: (status: ChatStreamStatus) => void,
  signal?: AbortSignal,
): Promise<SendMessageResponse> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let finalResponse: SendMessageResponse | null = null;
  let round = 0;
  let sequence = 0;
  let resetRound = 0;
  let acknowledged = false;
  let ackSequence = 0;
  const timing = performance.now();
  const seenEvents = new Set<string>();

  const handleEvent = (sse: SseEvent) => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(sse.data);
    } catch {
      if (sse.event === 'final_response' || sse.event.startsWith('text_')) throw new ChatApiError(502);
      return;
    }

    if (finalResponse) return;
    if (!seenEvents.has(sse.event)) {
      seenEvents.add(sse.event);
      console.debug('[Chat timing] first_event_received', { event: sse.event, elapsedMs: performance.now() - timing });
    }
    if (sse.event === 'acknowledgement_delta') {
      if (typeof parsed !== 'object' || parsed === null || !('text' in parsed) || typeof parsed.text !== 'string'
        || !('sequence' in parsed) || typeof parsed.sequence !== 'number' || !Number.isSafeInteger(parsed.sequence)) throw new ChatApiError(502);
      if (parsed.sequence <= ackSequence) return;
      if (parsed.sequence !== ackSequence + 1) throw new ChatApiError(502);
      ackSequence = parsed.sequence;
      onStatus?.({ type: 'acknowledgement_delta', text: parsed.text, sequence: ackSequence });
    } else if (sse.event === 'processing') {
      if (typeof parsed !== 'object' || parsed === null || !('stage' in parsed)
        || (parsed.stage !== 'thinking' && parsed.stage !== 'generating' && parsed.stage !== 'complete')) throw new ChatApiError(502);
      onStatus?.({ type: 'processing', stage: parsed.stage });
    } else if (sse.event === 'acknowledgement') {
      if (typeof parsed !== 'object' || parsed === null || !('text' in parsed) || typeof parsed.text !== 'string' || !parsed.text.trim()) throw new ChatApiError(502);
      if (!acknowledged) { acknowledged = true; onStatus?.({ type: 'acknowledgement', text: parsed.text }); }
    } else if (sse.event === 'text_delta' || sse.event === 'text_reset') {
      if (typeof parsed !== 'object' || parsed === null || !('roundId' in parsed)
        || typeof parsed.roundId !== 'number' || !Number.isSafeInteger(parsed.roundId) || parsed.roundId < 1) throw new ChatApiError(502);
      const next = parsed.roundId;
      if (next < round || next <= resetRound) return;
      if (sse.event === 'text_reset') {
        resetRound = next; round = next; sequence = 0;
        onStatus?.({ type: 'text_reset', roundId: next });
      } else {
        if (!('sequence' in parsed) || typeof parsed.sequence !== 'number' || !Number.isSafeInteger(parsed.sequence)
          || !('text' in parsed) || typeof parsed.text !== 'string') throw new ChatApiError(502);
        if (next > round) { round = next; sequence = 0; }
        if (parsed.sequence <= sequence) return;
        if (parsed.sequence !== sequence + 1) throw new ChatApiError(502);
        sequence = parsed.sequence;
        onStatus?.({ type: 'text_delta', roundId: next, sequence, text: parsed.text });
      }
    } else if (sse.event === 'tool_status') {
      if (typeof parsed === 'object' && parsed !== null) {
        const toolName = 'toolName' in parsed && typeof parsed.toolName === 'string'
          ? parsed.toolName
          : '';
        const message = 'message' in parsed && typeof parsed.message === 'string'
          ? parsed.message
          : undefined;
        onStatus?.({ type: 'tool_status', toolName, message });
      }
    } else if (sse.event === 'tool_completed') {
      const toolName = (
        typeof parsed === 'object'
        && parsed !== null
        && 'toolName' in parsed
        && typeof parsed.toolName === 'string'
      )
        ? parsed.toolName
        : '';
      onStatus?.({ type: 'tool_completed', toolName });
    } else if (sse.event === 'final_response') {
      if (!isSendMessageResponse(parsed)) throw new ChatApiError(502);
      finalResponse = parsed;
    } else if (sse.event === 'error') {
      const safeMessage = (
        typeof parsed === 'object'
        && parsed !== null
        && 'message' in parsed
        && typeof parsed.message === 'string'
        && parsed.message.trim().length > 0
      )
        ? parsed.message
        : undefined;
      throw new ChatApiError(502, safeMessage);
    }
  };

  try {
    while (true) {
      if (signal?.aborted) throw new DOMException('Request cancelled', 'AbortError');
      const { value, done } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const { events, remainder } = extractSseEvents(buffer);
      buffer = remainder;
      for (const sse of events) {
        handleEvent(sse);
      }
    }

    buffer += decoder.decode();
    if (buffer.trim().length > 0) {
      const { events } = extractSseEvents(`${buffer}\n\n`);
      for (const sse of events) {
        handleEvent(sse);
      }
    }
  } finally {
    reader.releaseLock();
  }

  if (!finalResponse) throw new ChatApiError(502);
  return finalResponse;
}

export async function sendChatMessageStream(
  message: string,
  onStatus?: (status: ChatStreamStatus) => void,
  signal?: AbortSignal,
): Promise<SendMessageResponse> {
  const timing = performance.now();
  try {
    const response = await fetchWithAuth('/api/chat/messages/stream', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
      },
      body: JSON.stringify({ message }),
      signal,
    });
    if (!response.ok) throw new ChatApiError(response.status);
    console.debug('[Chat timing] sse_headers_received', { traceId: response.headers.get('X-Chat-Trace-Id'), elapsedMs: performance.now() - timing, utc: new Date().toISOString() });
    if (!response.body) throw new ChatApiError(502);

    return await consumeChatSseStream(response.body, onStatus, signal);
  } catch (error) {
    if (signal?.aborted) throw new DOMException('Request cancelled', 'AbortError');
    if (error instanceof ChatApiError) throw error;
    throw new ChatApiError(error instanceof AuthApiError ? error.statusCode : 0);
  }
}
