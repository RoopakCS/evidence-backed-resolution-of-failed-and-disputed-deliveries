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
  | { type: 'tool_status'; toolName: string; message?: string }
  | { type: 'tool_completed'; toolName: string };

export function extractSseEvents(buffer: string): { events: SseEvent[]; remainder: string } {
  const normalized = buffer.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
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

  const handleEvent = (sse: SseEvent) => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(sse.data);
    } catch {
      if (sse.event === 'final_response') throw new ChatApiError(502);
      return;
    }

    if (sse.event === 'tool_status') {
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
    if (!response.body) throw new ChatApiError(502);

    return await consumeChatSseStream(response.body, onStatus, signal);
  } catch (error) {
    if (signal?.aborted) throw new DOMException('Request cancelled', 'AbortError');
    if (error instanceof ChatApiError) throw error;
    throw new ChatApiError(error instanceof AuthApiError ? error.statusCode : 0);
  }
}
