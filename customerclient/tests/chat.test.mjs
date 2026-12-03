import assert from 'node:assert/strict';
import test from 'node:test';
import { downloadEvidence } from '../src/lib/downloadEvidence.ts';
import { getAvailableEvidence } from '../src/lib/evidence.ts';
import { consumeChatSseStream, sendChatMessage } from '../src/api/chatApi.ts';
import { clearAuthSession, saveAuthSession } from '../src/api/authApi.ts';
import { chooseChatActivity, pickStatusMessage } from '../src/lib/chatActivity.ts';
import { isChatHistory, isChatHistoryPage, isChatMessage, isSendMessageResponse, prependChatMessages } from '../src/types/chat.ts';

const user = {
  id: '11111111-1111-1111-1111-111111111111', sender: 0,
  content: 'Show my shipments.', createdAt: '2026-12-02T09:00:00Z', citations: [],
};
const assistant = { ...user, id: '22222222-2222-2222-2222-222222222222', sender: 1, content: 'A response from the server.' };
const evidence = {
  evidenceId: '33333333-3333-3333-3333-333333333333', attemptId: user.id,
  mediaType: 'image/jpeg', url: 'https://res.cloudinary.com/docket/image/upload/proof.jpg?signature=temporary',
};

test('gallery download saves the selected image without authentication and releases the object URL', async () => {
  const original = { fetch: globalThis.fetch, document: globalThis.document, create: URL.createObjectURL, revoke: URL.revokeObjectURL, timeout: globalThis.setTimeout };
  const actions = []; const link = { click() { actions.push('click'); }, remove() { actions.push('remove'); } };
  try {
    globalThis.fetch = async (url, init) => {
      assert.equal(url, evidence.url);
      assert.equal(init.credentials, 'omit'); assert.equal(init.referrerPolicy, 'no-referrer');
      assert.equal(init.headers, undefined);
      return new Response(new Blob(['image bytes'], { type: 'image/jpeg' }));
    };
    globalThis.document = { createElement: () => link, body: { append: () => actions.push('append') } };
    URL.createObjectURL = () => 'blob:local-image';
    URL.revokeObjectURL = url => { assert.equal(url, 'blob:local-image'); actions.push('revoke'); };
    globalThis.setTimeout = callback => { callback(); return 0; };
    await downloadEvidence(evidence);
    assert.equal(link.download, `docket-evidence-${evidence.evidenceId}.jpg`);
    assert.equal(link.href, 'blob:local-image');
    assert.deepEqual(actions, ['append', 'click', 'remove', 'revoke']);
  } finally {
    globalThis.fetch = original.fetch; globalThis.document = original.document;
    URL.createObjectURL = original.create; URL.revokeObjectURL = original.revoke; globalThis.setTimeout = original.timeout;
  }
});

test('gallery download rejects expired links, non-image responses and untrusted hosts', async () => {
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => new Response('Expired', { status: 403 });
    await assert.rejects(downloadEvidence(evidence), /download failed/);
    globalThis.fetch = async () => new Response('<html>Error</html>', { headers: { 'Content-Type': 'text/html' } });
    await assert.rejects(downloadEvidence(evidence), /not an image/);
    globalThis.fetch = async () => { throw new Error('must not fetch an untrusted host'); };
    await assert.rejects(downloadEvidence({ ...evidence, url: 'https://untrusted.invalid/image' }), /Invalid image URL/);
  } finally { globalThis.fetch = originalFetch; }
});

test('shipment evidence lists only confirmed image links that the browser can load', async () => {
  const previous = globalThis.Image;
  const requested = [];
  globalThis.Image = class {
    naturalWidth = 640;
    set src(value) {
      requested.push(value);
      queueMicrotask(() => value.includes('missing') ? this.onerror?.() : this.onload?.());
    }
  };
  try {
    const available = { ...evidence, contentHash: 'a'.repeat(64), downloadUrl: evidence.url };
    const result = await getAvailableEvidence([
      available,
      { ...available, evidenceId: 'missing', downloadUrl: 'https://res.cloudinary.com/missing' },
      { ...available, downloadUrl: null },
      { ...available, contentHash: '' },
      { ...available, mediaType: 'application/pdf' },
      { ...available, downloadUrl: 'https://untrusted.invalid/image' },
    ]);
    assert.deepEqual(result, [available]);
    assert.equal(requested.length, 2);
  } finally { globalThis.Image = previous; }
});

test('optional evidence attachments accept multiple images and reject unsafe or malformed records', () => {
  assert.ok(isChatMessage(assistant));
  assert.ok(isChatMessage({ ...assistant, attachments: [] }));
  assert.ok(isChatMessage({ ...assistant, attachments: [evidence, { ...evidence, evidenceId: user.id }] }));
  for (const attachments of [null, {}, [{}], [{ ...evidence, mediaType: 'text/html' }],
    [{ ...evidence, url: 'javascript:alert(1)' }], [{ ...evidence, url: 'http://res.cloudinary.com/image' }],
    [{ ...evidence, url: 'https://res.cloudinary.com.attacker.invalid/image' }],
    [{ ...evidence, url: 'https://user:password@res.cloudinary.com/image' }]]) {
    assert.equal(isChatMessage({ ...assistant, attachments }), false);
  }
});

test('SSE final_response retains evidence across chunk boundaries', async () => {
  const response = { userMessage: user, assistantMessage: { ...assistant, attachments: [evidence] } };
  const event = `event: final_response\ndata: ${JSON.stringify(response)}\n\n`;
  const stream = new ReadableStream({ start(controller) {
    const encoder = new TextEncoder();
    controller.enqueue(encoder.encode(event.slice(0, 73)));
    controller.enqueue(encoder.encode(event.slice(73)));
    controller.close();
  } });
  assert.deepEqual(await consumeChatSseStream(stream), response);
});

test('normal responses retain attachments without persisting signed URLs', async () => {
  const originalFetch = globalThis.fetch;
  const originalStorage = globalThis.localStorage;
  const stored = new Map();
  globalThis.localStorage = {
    getItem: (key) => stored.get(key) ?? null,
    setItem: (key, value) => stored.set(key, String(value)),
    removeItem: (key) => stored.delete(key),
  };
  try {
    const expiry = new Date(Date.now() + 3600_000).toISOString();
    saveAuthSession({ accessToken: 'test-access', refreshToken: 'test-refresh',
      accessTokenExpiresAt: expiry, refreshTokenExpiresAt: expiry,
      user: { id: user.id, firstName: 'Test', lastName: 'Customer', email: 'test@example.com', phoneNumber: '+919876543210', role: 'Customer', isActive: true } });
    const response = { userMessage: user, assistantMessage: { ...assistant, attachments: [evidence] } };
    let calls = 0;
    globalThis.fetch = async (url, init) => {
      calls++;
      assert.equal(url, '/api/chat/messages');
      assert.equal(init.headers.get('Authorization'), 'Bearer test-access');
      return new Response(JSON.stringify(response), { headers: { 'Content-Type': 'application/json' } });
    };
    assert.deepEqual(await sendChatMessage('What happened to my delivery?'), response);
    assert.equal(calls, 1); // No authenticated image fetch is made by the API client.
    assert.ok([...stored.values()].every((value) => !value.includes(evidence.url)));
  } finally {
    clearAuthSession();
    globalThis.fetch = originalFetch;
    globalThis.localStorage = originalStorage;
  }
});

test('accepts the real numeric-enum DTOs and the empty-history sentinel', () => {
  assert.ok(isSendMessageResponse({ userMessage: user, assistantMessage: assistant }));
  assert.ok(isChatHistory({ conversationId: '00000000-0000-0000-0000-000000000000', messages: [] }));
  assert.ok(isChatHistory({ conversationId: user.id, messages: [user, assistant] }));
});

test('history pages require an advancing oldest-message cursor and an explicit end', () => {
  assert.ok(isChatHistoryPage({ conversationId: user.id, messages: [user, assistant], hasMore: true, nextBeforeMessageId: user.id }));
  assert.ok(isChatHistoryPage({ conversationId: user.id, messages: [], hasMore: false, nextBeforeMessageId: null }));
  for (const patch of [
    { hasMore: true, nextBeforeMessageId: null },
    { hasMore: true, nextBeforeMessageId: assistant.id },
    { hasMore: false, nextBeforeMessageId: user.id },
    { hasMore: 'true', nextBeforeMessageId: user.id },
  ]) {
    assert.equal(isChatHistoryPage({ conversationId: user.id, messages: [user, assistant], ...patch }), false);
  }
  assert.equal(isChatHistoryPage({ conversationId: user.id, messages: [], hasMore: true, nextBeforeMessageId: user.id }), false);
});

test('prepending overlapping pages preserves current messages and optimistic view identifiers', () => {
  const currentUser = { ...user, viewId: 'pending-stable-id' };
  const newest = { ...assistant, id: 'newest' };
  const older = { ...user, id: 'older' };
  const result = prependChatMessages([older, user, assistant], [currentUser, assistant, newest]);
  assert.deepEqual(result.map((message) => message.id), ['older', user.id, assistant.id, 'newest']);
  assert.equal(result[1], currentUser);
  assert.deepEqual(prependChatMessages([], result), result);
});

test('rejects null, absent and malformed completion payloads', () => {
  for (const payload of [null, '', {}, { content: 'Not the API contract' }, { userMessage: user }, { userMessage: user, assistantMessage: null }]) {
    assert.equal(isSendMessageResponse(payload), false);
  }
});

test('rejects empty content, invalid timestamps, nonnumeric senders and malformed citations', () => {
  for (const patch of [{ content: ' \n ' }, { createdAt: 'yesterday' }, { sender: 'Assistant' }, { citations: null }, { citations: [{}] }, { id: '' }]) {
    assert.equal(isChatMessage({ ...assistant, ...patch }), false);
  }
});

test('rejects swapped response roles and repeated message identifiers', () => {
  assert.equal(isSendMessageResponse({ userMessage: assistant, assistantMessage: user }), false);
  assert.equal(isSendMessageResponse({ userMessage: user, assistantMessage: { ...assistant, id: user.id } }), false);
  assert.equal(isChatHistory({ conversationId: user.id, messages: [user, user] }), false);
});

test('accepts actual source text without requiring or inventing a citation URL', () => {
  assert.ok(isChatMessage({ ...assistant, citations: [{ sourceType: 'shipment', sourceId: user.id, displayText: 'Shipment reference' }] }));
});

test('activity varies by request and never repeats the previous line', () => {
  let previous = null;
  const lines = new Set();
  for (let index = 0; index < 30; index++) {
    const line = chooseChatActivity('Show my shipments.', previous, () => (index % 7) / 7);
    assert.notEqual(line, previous);
    assert.ok(line.length < 80);
    lines.add(line);
    previous = line;
  }
  assert.ok(lines.size > 2);
});

test('serious, ambiguous and non-English questions receive neutral wording', () => {
  for (const question of ['My shipment is lost.', 'Why did my delivery fail?', 'My package has not arrived', 'Where is my shipment?', 'என் பார்சல் வரவில்லை', 'Show my delayed shipments.']) {
    for (let index = 0; index < 10; index++) {
      const line = chooseChatActivity(question, null, () => index / 10);
      assert.doesNotMatch(line, /detective|pieces/);
      assert.doesNotMatch(line, /retriev|tool|Groq|get_my|almost|got the details/i);
    }
  }
});

test('random source chooses different neutral lines without inventing processing phases', () => {
  assert.notEqual(chooseChatActivity('A question', null, () => 0), chooseChatActivity('A question', null, () => 0.9));
});

test('pickStatusMessage selects varied messages per category and avoids consecutive repeats', () => {
  for (const category of [
    'thinking',
    'get_my_shipments',
    'get_delivery_attempt_history',
    'get_delivery_instructions',
    'preparing',
    'unknown_tool_name',
  ]) {
    let previous = null;
    const seen = new Set();
    for (let i = 0; i < 10; i++) {
      const msg = pickStatusMessage(category, previous, () => (i % 4) / 4);
      assert.notEqual(msg, previous);
      assert.ok(msg.length > 0);
      seen.add(msg);
      previous = msg;
    }
    assert.ok(seen.size > 1);
  }
});
