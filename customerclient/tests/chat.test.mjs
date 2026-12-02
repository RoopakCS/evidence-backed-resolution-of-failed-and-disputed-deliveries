import assert from 'node:assert/strict';
import test from 'node:test';
import { createChatDraft, withAcknowledgement, chatLoadingCategory } from '../src/lib/chatDraft.ts';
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

test('acknowledgement fragments paint progressively and reduced-motion answers appear immediately', () => {
  const frames = new Map(); let frameId = 0; const paints = [];
  const draft = createChatDraft(text => paints.push(text), callback => { frames.set(++frameId, callback); return frameId; }, id => frames.delete(id), { reducedMotion: true });
  const paintFrame = () => { const [id, callback] = frames.entries().next().value; frames.delete(id); callback(); };
  draft.acknowledge("I'll "); draft.acknowledge('check.');
  assert.equal(paints.length, 0);
  paintFrame(); assert.equal(paints[0], "I'll");
  paintFrame(); assert.equal(paints.at(-1), "I'll check.");
  draft.append('Provisional'); paintFrame();
  draft.reset(); paintFrame(); assert.equal(paints.at(-1), "I'll check.");
  draft.append('A whole'); draft.append(' final answer.'); paintFrame();
  assert.equal(paints.at(-1), "I'll check.\n\nA whole final answer.");
  assert.equal(frames.size, 0);
  assert.equal(draft.finish('Saved answer'), "I'll check.\n\nSaved answer");
  assert.equal(withAcknowledgement("I'll check.", "I'll check. Answer"), "I'll check. Answer");
});

test('backend processing and tools control loading; cancellation stops scheduled paints', () => {
  assert.equal(chatLoadingCategory('thinking', []), 'thinking');
  assert.equal(chatLoadingCategory('generating', []), 'preparing');
  assert.equal(chatLoadingCategory('generating', ['get_delivery_evidence']), 'get_delivery_evidence');
  assert.equal(chatLoadingCategory('complete', []), null);
  let callback; let cancelled = false; const paints = [];
  const draft = createChatDraft(text => paints.push(text), cb => { callback = cb; return 1; }, () => { cancelled = true; });
  draft.acknowledge('partial'); draft.stop(); callback();
  assert.equal(cancelled, true); assert.deepEqual(paints, []);
});

test('typing reveals gradually and final reconciliation waits for the visible answer', async () => {
  let time = 0; let callback; const paints = [];
  const draft = createChatDraft(text => paints.push(text), cb => { callback = cb; return 1; }, () => { callback = undefined; }, { now: () => time, reducedMotion: false });
  draft.append('This answer should appear gradually.');
  time += 32; callback();
  assert.ok(paints.at(-1).length > 0 && paints.at(-1).length < 36);
  let completed = false;
  const final = draft.finishWhenRevealed('This answer should appear gradually.').then(text => { completed = true; return text; });
  await Promise.resolve(); assert.equal(completed, false);
  for (let i = 0; i < 100 && callback; i++) { const frame = callback; callback = undefined; time += 32; frame(); }
  assert.equal(await final, 'This answer should appear gradually.');
  assert.equal(paints.at(-1), 'This answer should appear gradually.');
});

test('model tool-round content becomes an acknowledgement without duplication after reset', () => {
  let callback; const paints = [];
  const draft = createChatDraft(text => paints.push(text), cb => { callback = cb; return 1; }, () => {}, { reducedMotion: true });
  draft.append('Let me retrace that delivery.'); callback();
  draft.commitAcknowledgement('Let me retrace that delivery.');
  draft.reset(); callback();
  assert.equal(paints.at(-1), 'Let me retrace that delivery.');
  draft.append('Here are the results.'); callback();
  assert.equal(draft.finish('Here are the results.'), 'Let me retrace that delivery.\n\nHere are the results.');
});

test('SSE acknowledgement fragments and initial loading arrive before tool statuses', async () => {
  const seen = [];
  const final = { userMessage: user, assistantMessage: assistant };
  const events = [ ['acknowledgement_delta', { text: "I'll ", sequence: 1 }],
    ['acknowledgement_delta', { text: 'check.', sequence: 2 }],
    ['processing', { stage: 'thinking' }], ['tool_status', { toolName: 'get_my_shipments' }],
    ['tool_completed', { toolName: 'get_my_shipments' }], ['processing', { stage: 'complete' }], ['final_response', final] ];
  const body = new ReadableStream({ start(controller) {
    for (const [name, payload] of events) controller.enqueue(new TextEncoder().encode(`event: ${name}\ndata: ${JSON.stringify(payload)}\n\n`));
    controller.close();
  } });
  await consumeChatSseStream(body, e => seen.push(e.type));
  assert.deepEqual(seen, ['acknowledgement_delta', 'acknowledgement_delta', 'processing', 'tool_status', 'tool_completed', 'processing']);
});

test('streamed drafts discard provisional rounds, ignore duplicate/stale deltas and retain final attachments', async () => {
  const final = { userMessage: user, assistantMessage: { ...assistant, attachments: [evidence] } };
  const event = (type, payload) => `event: ${type}\r\ndata: ${JSON.stringify(payload)}\r\n\r\n`;
  const wire = event('text_delta', { roundId: 1, sequence: 1, text: 'Provisional' })
    + event('text_reset', { roundId: 1 })
    + event('text_delta', { roundId: 1, sequence: 2, text: 'stale' })
    + event('text_delta', { roundId: 2, sequence: 1, text: 'Final' })
    + event('text_delta', { roundId: 2, sequence: 1, text: 'duplicate' })
    + event('final_response', final);
  const statuses = [];
  const body = new ReadableStream({ start(controller) {
    for (const char of wire) controller.enqueue(new TextEncoder().encode(char));
    controller.close();
  } });
  assert.deepEqual(await consumeChatSseStream(body, status => statuses.push(status)), final);
  assert.deepEqual(statuses.map(s => s.type), ['text_delta', 'text_reset', 'text_delta']);
});

test('server acknowledgement is delivered once and survives a provisional round reset', async () => {
  const received = [];
  const final = { userMessage: user, assistantMessage: assistant };
  const events = [
    ['acknowledgement', { text: "I'll check your delivery." }],
    ['acknowledgement', { text: "I'll check your delivery." }],
    ['text_delta', { roundId: 1, sequence: 1, text: 'Provisional' }],
    ['text_reset', { roundId: 1 }],
    ['tool_status', { toolName: 'get_delivery_evidence' }],
    ['tool_completed', { toolName: 'get_delivery_evidence' }],
    ['final_response', final],
  ];
  const body = new ReadableStream({ start(controller) {
    for (const [name, payload] of events) controller.enqueue(new TextEncoder().encode(`event: ${name}\ndata: ${JSON.stringify(payload)}\n\n`));
    controller.close();
  } });
  assert.deepEqual(await consumeChatSseStream(body, e => received.push(e)), final);
  assert.deepEqual(received.map(e => e.type), ['acknowledgement', 'text_delta', 'text_reset', 'tool_status', 'tool_completed']);
  assert.equal(final.assistantMessage.content, assistant.content);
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
