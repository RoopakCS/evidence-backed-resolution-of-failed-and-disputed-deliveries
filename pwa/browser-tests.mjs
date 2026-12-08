import assert from 'node:assert/strict'
import { mkdir, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import http from 'node:http'
import { pathToFileURL, fileURLToPath } from 'node:url'
const { chromium } = await import(pathToFileURL(`${process.env.PWA_TEST_TOOLS}/node_modules/playwright/index.mjs`))
const origin = 'http://localhost:18080'
const roles = [{ role: 'customer', base: '/', route: '/' }, { role: 'driver', base: '/driver/', route: '/driver/apply' }, { role: 'admin', base: '/admin/', route: '/admin/' }]
const artifacts = new URL('./test-results/', import.meta.url)
await mkdir(artifacts, { recursive: true })
let checks = 0
function pass(text) { checks++; console.log(`PASS ${text}`) }
// Native installation is disabled in private/incognito contexts. Use a fresh
// persistent test profile, never the user's own Chrome profile.
const profile = await mkdtemp(join(tmpdir(), 'docket-pwa-profile-'))
const context = await chromium.launchPersistentContext(profile, { headless: true, channel: 'chromium', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36' })
const browser = context.browser()
const errors = []
context.on('page', page => page.on('pageerror', error => errors.push(error.message)))

async function activate(page, base, urlOrigin = origin) {
  await page.waitForFunction(async ({ expected, url }) => {
    const registration = await navigator.serviceWorker.getRegistration(url)
    return registration?.scope === expected && registration.active?.state === 'activated'
  }, { expected: urlOrigin + base, url: urlOrigin + base }, { timeout: 30000 })
  await page.waitForFunction(expected => navigator.serviceWorker.controller?.scriptURL === expected, urlOrigin + base + 'sw.js', { timeout: 30000 })
}

try {
  const pages = []
  for (const { role, base, route } of roles) {
    const manifestResponse = await fetch(origin + base + 'manifest.webmanifest')
    assert.equal(manifestResponse.status, 200)
    assert.match(manifestResponse.headers.get('content-type'), /application\/manifest\+json/)
    assert.match(manifestResponse.headers.get('cache-control'), /no-cache/)
    const manifest = await manifestResponse.json()
    assert.equal(manifest.id, base); assert.equal(manifest.scope, base); assert.equal(manifest.start_url, base)
    assert.equal(manifest.display, 'standalone')
    assert.ok(manifest.icons.some(icon => icon.sizes === '192x192'))
    assert.ok(manifest.icons.some(icon => icon.sizes === '512x512' && icon.purpose === 'maskable'))
    for (const icon of manifest.icons) {
      const response = await fetch(origin + icon.src)
      assert.equal(response.status, 200); assert.match(response.headers.get('content-type'), /image\/png/)
    }
    pass(`${role}: distinct standalone manifest, correct icon MIME/sizes and revalidation`)
    const worker = await fetch(origin + base + 'sw.js')
    assert.equal(worker.status, 200); assert.match(worker.headers.get('content-type'), /javascript/); assert.match(worker.headers.get('cache-control'), /no-cache/)
    const page = await context.newPage(); pages.push(page)
    await page.goto(origin + route, { waitUntil: 'domcontentloaded' })
    assert.equal(await page.evaluate(() => window.isSecureContext), true)
    await activate(page, base)
    const client = await context.newCDPSession(page)
    const appManifest = await client.send('Page.getAppManifest')
    assert.equal(appManifest.errors.length, 0)
    const installability = await client.send('Page.getInstallabilityErrors')
    assert.deepEqual(installability.installabilityErrors, [])
    pass(`${role}: Chromium reports no PWA installability errors; own service-worker controller active`)
    await page.screenshot({ path: fileURLToPath(new URL(`${role}-online.png`, artifacts)), fullPage: true })
  }
  const scopes = await pages[0].evaluate(async () => (await navigator.serviceWorker.getRegistrations()).map(r => r.scope).sort())
  assert.deepEqual(scopes, roles.map(r => origin + r.base).sort())
  const cachesBefore = await pages[0].evaluate(async () => {
    const names = await caches.keys()
    const entries = []
    for (const name of names) for (const request of await (await caches.open(name)).keys()) entries.push(request.url)
    return { names, entries }
  })
  for (const role of roles) assert.ok(cachesBefore.names.some(name => name.startsWith(`docket-${role.role}-`)))
  assert.ok(cachesBefore.entries.every(url => !/^\/(api|identity|delivery)(\/|$)/.test(new URL(url).pathname)))
  pass('all three service-worker scopes/caches coexist; no API or private-document URLs cached')

  await context.setOffline(true)
  for (const { role, base, route } of roles) {
    const page = await context.newPage()
    await page.goto(origin + route, { waitUntil: 'domcontentloaded' })
    await activate(page, base)
    assert.match(await page.title(), /Docket/)
    assert.ok(await page.locator('#root').innerText())
    const result = await page.evaluate(async () => {
      try { const response = await fetch('/api/users/me'); return { served: true, type: response.headers.get('content-type') } }
      catch { return { served: false } }
    })
    assert.equal(result.served, false)
    pass(`${role}: cold navigation loads cached shell offline; API request is not replaced with cached HTML`)
    await page.close()
  }
  await context.setOffline(false)
  const unsafe = await browser.newContext()
  const rawIp = await unsafe.newPage()
  await rawIp.goto('http://192.168.1.8/driver/apply', { waitUntil: 'domcontentloaded' })
  assert.equal(await rawIp.evaluate(() => window.isSecureContext), false)
  assert.equal(await rawIp.locator('[data-docket-pwa]').count(), 0)
  pass('raw HTTP LAN site remains usable and does not offer an unavailable PWA install prompt')
  await unsafe.close()

  // An isolated laptop proxy changes only the test SW response. No LAN source,
  // deployed worker, backend or user data is mutated for the update test.
  let version = 1
  const proxy = http.createServer(async (request, response) => {
    try {
      const headers = { ...request.headers, host: 'localhost:18080' }
      delete headers['if-none-match']; delete headers['if-modified-since']
      const upstream = await fetch(origin + request.url, { headers, redirect: 'manual' })
      const resultHeaders = Object.fromEntries(upstream.headers)
      delete resultHeaders['content-length']; delete resultHeaders['content-encoding']; delete resultHeaders.etag
      const bytes = Buffer.from(await upstream.arrayBuffer())
      const worker = request.url.split('?')[0].endsWith('/sw.js')
      response.writeHead(upstream.status, resultHeaders)
      response.end(worker ? Buffer.concat([bytes, Buffer.from(`\n// isolated-update-test-${version}\n`)]) : bytes)
    } catch (error) { response.writeHead(502); response.end(String(error)) }
  })
  await new Promise(resolve => proxy.listen(18081, '127.0.0.1', resolve))
  const testOrigin = 'http://127.0.0.1:18081'
  const updateContext = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36' })
  try {
    const installed = []
    for (const { base, route } of roles) {
      const page = await updateContext.newPage()
      await page.goto(testOrigin + route, { waitUntil: 'domcontentloaded' })
      await activate(page, base, testOrigin); installed.push(page)
    }
    const driver = installed[1]
    await driver.reload({ waitUntil: 'domcontentloaded' })
    const input = driver.locator('input').first()
    await input.fill('Unsaved test input')
    let loads = 0; driver.on('load', () => loads++)
    version = 2
    await driver.evaluate(async () => { await (await navigator.serviceWorker.getRegistration(location.href)).update() })
    await driver.getByRole('button', { name: 'Update app', exact: true }).waitFor({ timeout: 30000 })
    assert.equal(await input.inputValue(), 'Unsaved test input')
    assert.equal(loads, 0)
    pass('waiting update prompts without silently reloading or discarding open form input')
    await Promise.all([driver.waitForEvent('load'), driver.getByRole('button', { name: 'Update app', exact: true }).click()])
    assert.ok(loads >= 1)
    const cacheNames = await driver.evaluate(() => caches.keys())
    for (const { role } of roles) assert.ok(cacheNames.some(name => name.startsWith(`docket-${role}-`)))
    pass('explicit Update app activates/reloads; customer/admin caches survive driver update')
  } finally { await updateContext.close(); await new Promise(resolve => proxy.close(resolve)) }
  assert.deepEqual(errors, [])
  pass('no uncaught application errors during online/offline PWA checks')
  console.log(`TOTAL ${checks} browser checks passed`)
} finally { await context.close(); await browser.close() }
