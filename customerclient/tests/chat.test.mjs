import assert from 'node:assert/strict';
import test from 'node:test';
import { chooseChatActivity, pickStatusMessage } from '../src/lib/chatActivity.ts';
import { isChatHistory, isChatHistoryPage, isChatMessage, isSendMessageResponse, prependChatMessages } from '../src/types/chat.ts';

const user = {
  id: '11111111-1111-1111-1111-111111111111', sender: 0,
  content: 'Show my shipments.', createdAt: '2026-12-02T09:00:00Z', citations: [],
};
const assistant = { ...user, id: '22222222-2222-2222-2222-222222222222', sender: 1, content: 'A response from the server.' };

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
