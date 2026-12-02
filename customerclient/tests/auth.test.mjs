import assert from 'node:assert/strict';
import test from 'node:test';

let caseId = 0;
const key = 'docket_customer_auth';
const future = () => new Date(Date.now() + 3_600_000).toISOString();
const past = () => new Date(Date.now() - 60_000).toISOString();
const session = (patch = {}) => ({
  accessToken: 'access-old', refreshToken: 'refresh-old', accessTokenExpiresAt: future(), refreshTokenExpiresAt: future(),
  user: { id: 'customer-1', firstName: 'Test', lastName: 'Customer', email: 'test@example.com', phoneNumber: '+919876543210', role: 'Customer', isActive: true },
  ...patch,
});
const tokens = () => ({ accessToken: 'access-new', refreshToken: 'refresh-new', accessTokenExpiresAt: future(), refreshTokenExpiresAt: future() });
const json = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } });
const deferred = () => { let resolve; const promise = new Promise((done) => { resolve = done; }); return { promise, resolve }; };
const tick = () => new Promise((resolve) => setImmediate(resolve));
async function setup() {
  const data = new Map(); const listeners = new Set();
  globalThis.localStorage = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)), removeItem: (k) => data.delete(k) };
  globalThis.window = { addEventListener: (_, fn) => listeners.add(fn), removeEventListener: (_, fn) => listeners.delete(fn) };
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {} });
  const api = await import(`../src/api/authApi.ts?case=${++caseId}`);
  return { api, data, listeners };
}

test('storage rejects malformed sessions and expired refresh tokens', async () => {
  const { api, data } = await setup();
  for (const value of ['{', JSON.stringify({ user: { role: 'Customer' } }), JSON.stringify(session({ refreshTokenExpiresAt: past() })), JSON.stringify(session({ accessTokenExpiresAt: 'bad' }))]) {
    data.set(key, value); assert.equal(api.loadAuthSession(), null); assert.equal(data.has(key), false);
  }
});

test('storage failures permit an in-memory session and reliable local logout', async () => {
  const { api } = await setup();
  globalThis.localStorage = { getItem() { throw Error('blocked'); }, setItem() { throw Error('blocked'); }, removeItem() { throw Error('blocked'); } };
  api.saveAuthSession(session()); assert.equal(api.loadAuthSession().accessToken, 'access-old');
  api.clearAuthSession(); assert.equal(api.loadAuthSession(), null);
});

test('protected requests preserve SSE and caller headers, and attach bearer authentication', async () => {
  const { api } = await setup(); api.saveAuthSession(session());
  globalThis.fetch = async (_, init) => { assert.equal(init.headers.get('Accept'), 'text/event-stream'); assert.equal(init.headers.get('X-Test'), 'yes'); assert.equal(init.headers.get('Authorization'), 'Bearer access-old'); return json({}); };
  await api.fetchWithAuth('/stream', { headers: { Accept: 'text/event-stream', 'X-Test': 'yes' } });
});

test('simultaneous expiring-token requests share one refresh', async () => {
  const { api } = await setup(); api.saveAuthSession(session({ accessTokenExpiresAt: past() }));
  const refresh = deferred(); let calls = 0;
  globalThis.fetch = async (url, init) => {
    if (url.endsWith('/refresh')) { calls++; return refresh.promise; }
    assert.equal(init.headers.get('Authorization'), 'Bearer access-new'); return json({});
  };
  const a = api.fetchWithAuth('/a'); const b = api.fetchWithAuth('/b');
  refresh.resolve(json(tokens())); await Promise.all([a, b]); assert.equal(calls, 1);
});

test('a late 401 reuses rotated tokens instead of refreshing again', async () => {
  const { api } = await setup(); api.saveAuthSession(session());
  const late = deferred(); let calls = 0;
  globalThis.fetch = async (url, init) => {
    if (url.endsWith('/refresh')) { calls++; return json(tokens()); }
    if (init.headers.get('Authorization') === 'Bearer access-new') return json({});
    return url === '/late' ? late.promise : json({}, 401);
  };
  const early = api.fetchWithAuth('/early'); const delayed = api.fetchWithAuth('/late');
  await early; late.resolve(json({}, 401)); await delayed; assert.equal(calls, 1);
});

test('logout clears immediately and a pending refresh cannot restore the session', async () => {
  const { api } = await setup(); api.saveAuthSession(session());
  const refresh = deferred(); const revoke = deferred();
  globalThis.fetch = (url) => url.endsWith('/refresh') ? refresh.promise : revoke.promise;
  const pending = api.refreshAuthSession(); const logout = api.revokeAuthSession();
  assert.equal(api.loadAuthSession(), null);
  refresh.resolve(json(tokens())); assert.equal(await pending, null); assert.equal(api.loadAuthSession(), null);
  revoke.resolve(json({})); await logout;
});

test('a new login cannot be overwritten by a stale refresh', async () => {
  const { api } = await setup(); api.saveAuthSession(session()); const refresh = deferred();
  globalThis.fetch = async (url) => url.endsWith('/refresh') ? refresh.promise : json(session({ accessToken: 'login-new', refreshToken: 'login-refresh' }));
  const pending = api.refreshAuthSession(); await api.loginCustomer({ emailOrPhone: 'test@example.com', password: 'password' });
  refresh.resolve(json(tokens())); assert.equal(await pending, null); assert.equal(api.loadAuthSession().accessToken, 'login-new');
});

test('terminal retry 401 clears the session after exactly one retry', async () => {
  const { api } = await setup(); api.saveAuthSession(session()); let protectedCalls = 0;
  globalThis.fetch = async (url) => { if (url.endsWith('/refresh')) return json(tokens()); protectedCalls++; return json({}, 401); };
  await assert.rejects(api.fetchWithAuth('/private'), (error) => error.statusCode === 401);
  assert.equal(protectedCalls, 2); assert.equal(api.loadAuthSession(), null);
});

for (const failure of ['offline', 'server', 'rate-limit']) test(`temporary ${failure} refresh failure preserves session and reports a retryable error`, async () => {
  const { api } = await setup(); api.saveAuthSession(session({ accessTokenExpiresAt: past() }));
  globalThis.fetch = async () => { if (failure === 'offline') throw Error('offline'); return json({}, failure === 'server' ? 503 : 429); };
  await assert.rejects(api.fetchWithAuth('/private'), (error) => error.statusCode === (failure === 'offline' ? 0 : failure === 'server' ? 503 : 429));
  assert.equal(api.loadAuthSession().refreshToken, 'refresh-old');
});

for (const failure of ['401', 'json', 'shape']) test(`invalid refresh ${failure} clears state safely`, async () => {
  const { api } = await setup(); api.saveAuthSession(session());
  globalThis.fetch = async () => failure === '401' ? json({}, 401) : failure === 'json' ? new Response('not json') : json({ accessToken: 'incomplete' });
  if (failure === '401') assert.equal(await api.refreshAuthSession(), null);
  else await assert.rejects(api.refreshAuthSession(), (error) => error.statusCode === 502);
  assert.equal(api.loadAuthSession(), null);
});

test('startup restoration refreshes expired access tokens and accepts valid sessions without requests', async () => {
  const { api } = await setup(); api.saveAuthSession(session()); let calls = 0;
  globalThis.fetch = async () => { calls++; return json(tokens()); };
  assert.equal((await api.restoreAuthSession()).accessToken, 'access-old'); assert.equal(calls, 0);
  api.saveAuthSession(session({ accessTokenExpiresAt: past() }));
  assert.equal((await api.restoreAuthSession()).accessToken, 'access-new'); assert.equal(calls, 1);
});

test('storage events synchronize rotation, logout and listener cleanup', async () => {
  const { api, data, listeners } = await setup(); api.saveAuthSession(session()); const events = [];
  api.setSessionChangeListener((next) => events.push(next)); const stop = api.subscribeToAuthStorage();
  data.set(key, JSON.stringify(session({ accessToken: 'external-token' })));
  for (const fn of listeners) fn({ key, storageArea: localStorage });
  assert.equal(events.at(-1).accessToken, 'external-token');
  data.delete(key); for (const fn of listeners) fn({ key, storageArea: localStorage });
  assert.equal(events.at(-1), null); assert.equal(api.loadAuthSession(), null);
  stop(); assert.equal(listeners.size, 0);
});

test('Web Locks serialize cross-tab refresh and re-read the rotated token', async () => {
  const { api } = await setup(); const other = await import(`../src/api/authApi.ts?other=${++caseId}`);
  api.saveAuthSession(session()); let queue = Promise.resolve(); let calls = 0;
  navigator.locks = { request(_, callback) { const next = queue.then(callback); queue = next.catch(() => {}); return next; } };
  globalThis.fetch = async () => { calls++; await tick(); return json(tokens()); };
  const results = await Promise.all([api.refreshAuthSession(), other.refreshAuthSession()]);
  assert.equal(calls, 1); assert.ok(results.every((result) => result.accessToken === 'access-new'));
});

test('an aborted protected request retains AbortError semantics', async () => {
  const { api } = await setup(); api.saveAuthSession(session()); const controller = new AbortController(); controller.abort();
  globalThis.fetch = () => { throw Error('Must not fetch'); };
  await assert.rejects(api.fetchWithAuth('/private', { signal: controller.signal }), { name: 'AbortError' });
  assert.ok(api.loadAuthSession());
});

test('simultaneous 401 responses also share a single refresh', async () => {
  const { api } = await setup(); api.saveAuthSession(session()); const refresh = deferred(); let calls = 0;
  globalThis.fetch = async (url, init) => {
    if (url.endsWith('/refresh')) { calls++; return refresh.promise; }
    return init.headers.get('Authorization') === 'Bearer access-old' ? json({}, 401) : json({});
  };
  const requests = [api.fetchWithAuth('/one'), api.fetchWithAuth('/two')]; await tick();
  refresh.resolve(json(tokens())); await Promise.all(requests); assert.equal(calls, 1);
});

test('a protected response from a previous login cannot refresh or clear a new login', async () => {
  const { api } = await setup(); api.saveAuthSession(session()); const previous = deferred();
  globalThis.fetch = async (url) => url === '/previous' ? previous.promise : json(session({ user: { ...session().user, id: 'customer-2' } }));
  const request = api.fetchWithAuth('/previous');
  await api.loginCustomer({ emailOrPhone: 'other@example.com', password: 'password' });
  previous.resolve(json({}, 401)); await assert.rejects(request, (error) => error.statusCode === 401);
  assert.equal(api.loadAuthSession().user.id, 'customer-2');
});

test('logout during login prevents the late login response from restoring state', async () => {
  const { api } = await setup(); const response = deferred();
  globalThis.fetch = async (url) => url.endsWith('/login') ? response.promise : json({});
  const login = api.loginCustomer({ emailOrPhone: 'test@example.com', password: 'password' });
  await api.revokeAuthSession(); response.resolve(json(session()));
  await assert.rejects(login, (error) => error.statusCode === 401); assert.equal(api.loadAuthSession(), null);
});

test('retry network errors are normalized without logging out the current session', async () => {
  const { api } = await setup(); api.saveAuthSession(session());
  globalThis.fetch = async (url, init) => {
    if (url.endsWith('/refresh')) return json(tokens());
    if (init.headers.get('Authorization') === 'Bearer access-old') return json({}, 401);
    throw Error('network down');
  };
  await assert.rejects(api.fetchWithAuth('/private'), (error) => error.statusCode === 0);
  assert.equal(api.loadAuthSession().accessToken, 'access-new');
});

test('refresh payload cannot replace the stored Customer identity with extra properties', async () => {
  const { api } = await setup(); api.saveAuthSession(session());
  globalThis.fetch = async () => json({ ...tokens(), user: { id: 'injected', role: 'Administrator' } });
  await api.refreshAuthSession(); assert.equal(api.loadAuthSession().user.id, 'customer-1');
});
