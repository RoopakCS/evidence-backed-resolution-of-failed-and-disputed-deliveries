import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { createClientId } from '../src/lib/client-id.ts';
import { clearAuthSession, saveAuthSession } from '../src/api/authApi.ts';
import { createShipmentInstruction, updateShipmentInstruction, uploadInstructionAudio } from '../src/api/shipmentApi.ts';

function setup(t) {
  const cryptoDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
  const originalFetch = globalThis.fetch;
  const originalStorage = globalThis.localStorage;
  const data = new Map();
  globalThis.localStorage = { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value), removeItem: key => data.delete(key) };
  // Reproduce an HTTP LAN browser: secure random bytes exist, randomUUID does not.
  Object.defineProperty(globalThis, 'crypto', { configurable: true, value: { getRandomValues: webcrypto.getRandomValues.bind(webcrypto) } });
  const future = new Date(Date.now() + 3_600_000).toISOString();
  saveAuthSession({ accessToken: 'test-access', refreshToken: 'test-refresh', accessTokenExpiresAt: future, refreshTokenExpiresAt: future,
    user: { id: 'customer', firstName: 'Test', lastName: 'Customer', email: 'test@example.test', phoneNumber: '', role: 'Customer', isActive: true } });
  t.after(() => {
    clearAuthSession();
    Object.defineProperty(globalThis, 'crypto', cryptoDescriptor);
    globalThis.fetch = originalFetch;
    globalThis.localStorage = originalStorage;
  });
}

test('instruction create and update reach fetch when randomUUID is unavailable', async t => {
  setup(t);
  const requests = [];
  const payload = { instructionType: 'DeliveryLocation', instructionText: 'Use the lift in the parking lot', photoUrl: 'https://media.example/dropoff.jpg' };
  globalThis.fetch = async (url, init) => {
    requests.push({ url, init });
    return Response.json({ id: 'instruction', ...payload });
  };
  await createShipmentInstruction('shipment', payload);
  await updateShipmentInstruction('shipment', 'instruction', payload);
  assert.equal(requests.length, 2);
  assert.equal(requests[0].url, '/api/shipments/shipment/instructions');
  assert.equal(requests[0].init.method, 'POST');
  assert.equal(requests[1].init.method, 'PUT');
  for (const { init } of requests) {
    assert.deepEqual(JSON.parse(init.body), payload);
    assert.equal(init.headers.get('Authorization'), 'Bearer test-access');
    assert.match(init.headers.get('Idempotency-Key'), /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
  }
  assert.notEqual(requests[0].init.headers.get('Idempotency-Key'), requests[1].init.headers.get('Idempotency-Key'));
});

test('server validation and offline failures retain actionable errors', async t => {
  setup(t);
  globalThis.fetch = async () => Response.json({ errors: { InstructionText: ['Instruction text is too long.'] } }, { status: 400 });
  await assert.rejects(createShipmentInstruction('shipment', {}), error => error.message === 'Instruction text is too long.' && Boolean(error.fieldErrors.instructionText));
  globalThis.fetch = async () => { throw new TypeError('Failed to fetch'); };
  await assert.rejects(createShipmentInstruction('shipment', {}), /Unable to reach the API/);
});

test('missing secure randomness reports a specific browser error', t => {
  setup(t);
  Object.defineProperty(globalThis, 'crypto', { configurable: true, value: {} });
  assert.throws(createClientId, /cannot generate secure request identifiers/);
});

test('voice upload uses an authenticated audio ticket and preserves recorded bytes', async t => {
  setup(t);
  const file = new File(['recorded-voice'], 'instruction.webm', { type: 'audio/webm;codecs=opus' });
  const requests = [];
  globalThis.fetch = async (url, init) => {
    requests.push({ url, init });
    if (requests.length === 1) return Response.json({ uploadUrl: 'https://media.example/upload', httpMethod: 'POST', formFields: { signature: 'test-signature' }, audioUrl: 'https://media.example/voice.webm' });
    assert.equal(init.body.get('signature'), 'test-signature');
    assert.equal(await init.body.get('file').text(), 'recorded-voice');
    assert.equal(init.headers, undefined); // The customer bearer token must not go to storage.
    return Response.json({ secure_url: 'https://media.example/uploaded.webm' });
  };
  assert.equal(await uploadInstructionAudio('shipment', file), 'https://media.example/uploaded.webm');
  assert.equal(requests[0].url, '/api/shipments/shipment/instructions/audio-upload-url');
  assert.deepEqual(JSON.parse(requests[0].init.body), { fileName: 'instruction.webm', mediaType: 'audio/webm' });
  assert.equal(requests[0].init.headers.get('Authorization'), 'Bearer test-access');
});

test('voice upload failure reports a retryable error without consuming the recording', async t => {
  setup(t);
  const file = new File(['recorded-voice'], 'instruction.m4a', { type: 'audio/mp4' });
  let calls = 0;
  globalThis.fetch = async () => ++calls % 2
    ? Response.json({ uploadUrl: 'https://media.example/upload', formFields: {}, audioUrl: 'https://media.example/voice.m4a' })
    : new Response('', { status: 503 });
  await assert.rejects(uploadInstructionAudio('shipment', file), /Your recording is still here/);
  assert.equal(await file.text(), 'recorded-voice');
});

test('voice-only instruction sends its media URL without requiring text', async t => {
  setup(t);
  const payload = { instructionType: 'Other', instructionText: '', audioUrl: 'https://media.example/voice.webm' };
  globalThis.fetch = async (_, init) => {
    assert.deepEqual(JSON.parse(init.body), payload);
    return Response.json({ id: 'voice-only', ...payload });
  };
  assert.equal((await createShipmentInstruction('shipment', payload)).audioUrl, payload.audioUrl);
});
