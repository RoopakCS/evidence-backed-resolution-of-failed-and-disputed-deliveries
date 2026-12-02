import { AuthApiError, fetchWithAuth } from './authApi';
import { isChatHistoryPage, isSendMessageResponse } from '../types/chat';
import type { ChatHistoryResponse, SendMessageResponse } from '../types/chat';

export class ChatApiError extends Error {
  readonly statusCode: number;

  constructor(statusCode: number) {
    super(chatErrorMessage(statusCode));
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
