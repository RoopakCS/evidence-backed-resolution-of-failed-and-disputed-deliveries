import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { createClientId } from '../src/lib/client-id.ts';
import { clearAuthSession, saveAuthSession } from '../src/api/authApi.ts';
import { createShipmentInstruction, updateShipmentInstruction } from '../src/api/shipmentApi.ts';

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
