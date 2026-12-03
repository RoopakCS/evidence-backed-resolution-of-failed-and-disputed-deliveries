// Test-only API fixtures. Real service persistence/storage guards are exercised by SmartEvidenceTests.
const { chromium } = require(process.env.DOCKET_PLAYWRIGHT_MODULE || 'playwright')
const assert = require('node:assert/strict')
const base = process.env.DOCKET_TEST_URL || 'http://127.0.0.1:55479'
const uuid = () => require('node:crypto').randomUUID()
;(async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true, args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] })
  try {
    const desktop = await browser.newPage({ viewport: { width: 1440, height: 900 } })
    let desktopCalls = 0
    desktop.on('request', request => { if (/\/(identity|delivery)\/api\//.test(request.url())) desktopCalls++ })
    await desktop.goto(base)
    await desktop.getByText('This application is designed for mobile phones and tablets.').waitFor()
    assert.equal(desktopCalls, 0); await desktop.close()
    console.log('PASS desktop gate does not mount driver API workflow')
    for (const scenario of (process.env.DOCKET_TEST_SCENARIO ? [process.env.DOCKET_TEST_SCENARIO] : ['failed', 'safeplace', 'restricted'])) {
      const context = await browser.newContext({ viewport: scenario === 'safeplace' ? { width: 820, height: 1180 } : { width: 390, height: 844 }, isMobile: true, hasTouch: true, permissions: ['camera', 'geolocation'], geolocation: { latitude: 13.01, longitude: 80.22 } })
      const page = await context.newPage(), errors = []
      if (process.env.DOCKET_TEST_NO_NATIVE_UUID) {
        await context.addInitScript(() => Object.defineProperty(globalThis.crypto, 'randomUUID', { value: undefined, configurable: true }))
      }
      page.on('pageerror', error => errors.push(error.message))
      const assignment = { assignmentId: uuid(), shipmentId: uuid(), assignmentStatus: 'Active', trackingNumber: 'TEST-EVIDENCE', recipientName: 'Named Recipient', recipientPhone: '+15555550123', addressLine1: 'Street', city: 'City', state: 'State', postalCode: '12345', country: 'Country', deliveryState: 'Assigned', instructions: [], requireRecipientSignature: scenario === 'restricted', requireRecipientIdVerification: scenario === 'restricted', allowAlternateRecipient: true }
      let active = true, version = 0, metadata, attemptId, lastEvidence, deletes = 0, submissions = 0
      const evidence = []
      function policy(data) {
        const failed = data.result === 'Failed'
        return { requirePhoto: !failed && data.handover === 'SafePlace', recommendPhoto: false, requireGps: failed || data.handover === 'SafePlace', requireSignature: !failed && assignment.requireRecipientSignature, requireIdentityVerification: !failed && assignment.requireRecipientIdVerification, requireContactAttempt: failed && data.failureSubReason === 'NamedRecipientUnavailable', allowAlternateRecipient: !assignment.requireRecipientIdVerification,
          failureReasons: [{ code: 'RecipientUnavailable', label: 'Recipient unavailable', subReasons: [{ code: 'NamedRecipientUnavailable', label: 'Named recipient unavailable' }] }],
          documentCategories: ['Passport'], contactMethods: ['Call'], contactOutcomes: ['NoAnswer'], errors: [], signatureRefusal: { failureReason: 'RecipientRefused', failureSubReason: 'SignatureRefused' },
          verificationFailures: [{ result: 'Refused', label: 'Recipient refused ID', failureReason: 'RecipientRefused', failureSubReason: 'IdVerificationRefused' }] }
      }
      function ready() {
        const p = policy(metadata)
        return { attemptId, version, submitted: !active, ready: (!p.requirePhoto || evidence.some(e => e.evidenceType === 'DeliveryPhoto' && e.isConfirmed)) && (!p.requireSignature || evidence.some(e => e.evidenceType === 'Signature' && e.isConfirmed)), policy: p, evidence }
      }
      await page.route(/\/(identity|delivery)\/api\//, async route => {
        const request = route.request(), url = request.url(), data = request.postData() ? request.postDataJSON() : {}
        let response = []
        if (url.endsWith('/assignments/history')) response = []
        else if (url.includes('/assignments')) response = active ? [assignment] : []
        else if (url.endsWith('/evidence-policy')) response = policy(data)
        else if (url.endsWith('/drafts')) { metadata = data; attemptId ||= uuid(); version++; response = ready() }
        else if (url.endsWith('/draft')) { assert.equal(data.draftVersion, version); metadata = data; version++; response = ready() }
        else if (url.endsWith('/readiness')) response = ready()
        else if (url.endsWith('/upload-url')) {
          lastEvidence = evidence.find(e => e.captureId === data.captureId)
          if (!lastEvidence) { lastEvidence = { id: uuid(), captureId: data.captureId, evidenceType: data.evidenceType, isConfirmed: false }; evidence.push(lastEvidence) }
          version++; response = { evidenceId: lastEvidence.id, uploadUrl: base + '/test-storage', uploadMethod: 'POST', uploadFormFields: { signature: 'test-only' } }
        } else if (url.endsWith('/evidence/confirm')) {
          const item = evidence.find(e => e.id === data.evidenceId)
          if (!item.uploaded) { await route.fulfill({ status: 409, json: { error: 'Not uploaded' } }); return }
          item.isConfirmed = true; version++; response = { evidenceId: item.id, attemptId, contentHash: data.contentHash }
        } else if (request.method() === 'DELETE') {
          assert(active); const index = evidence.findIndex(e => url.endsWith(e.id)); assert(index >= 0); evidence.splice(index, 1); version++; deletes++
          await route.fulfill({ status: 204 }); return
        } else if (url.endsWith('/submit')) {
          assert(ready().ready); assert(active); active = false; submissions++; response = { attemptId, ...metadata, evidence }
        }
        await route.fulfill({ json: response })
      })
      await page.route('**/test-storage', async route => { lastEvidence.uploaded = true; await route.fulfill({ json: { ok: true } }) })
      await page.addInitScript(() => sessionStorage.setItem('docket_driver_session', JSON.stringify({ accessToken: 'test-only', refreshToken: 'test-only', accessTokenExpiresAt: new Date(Date.now() + 3600000).toISOString(), user: { id: 'test-driver', firstName: 'Test', lastName: 'Driver', role: 'Driver', isActive: true, email: 'driver@example.test' } })))
      await page.goto(base)
      await page.getByRole('button', { name: /TEST-EVIDENCE/ }).click()
      await page.getByRole('button', { name: 'Attempt Delivery' }).click()
      await page.getByRole('button', { name: 'Continue', exact: true }).click()
      if (scenario === 'failed') {
        await page.getByRole('radio', { name: 'Failed', exact: true }).check()
        await page.getByLabel('Failure reason').selectOption('RecipientUnavailable')
        await page.getByLabel(/What happened\?/).selectOption('NamedRecipientUnavailable')
        await page.getByLabel('Explanation (required)').fill('Named recipient unavailable; called without answer.')
        await page.getByLabel('Contact attempted by').selectOption('Call')
        await page.getByLabel('Contact outcome').selectOption('NoAnswer')
      } else if (scenario === 'safeplace') await page.getByLabel('Handover').selectOption('SafePlace')
      await page.getByRole('button', { name: 'Continue', exact: true }).click()
      if (scenario === 'restricted') {
        assert(await page.getByRole('button', { name: 'Continue', exact: true }).isDisabled())
        await page.getByLabel('Verification result').selectOption('Verified')
        await page.getByLabel('Document category').selectOption('Passport')
        const canvas = page.getByLabel('Recipient signature area')
        await canvas.scrollIntoViewIfNeeded(); const bounds = await canvas.boundingBox()
        await page.mouse.move(bounds.x + 20, bounds.y + 30); await page.mouse.down()
        await page.mouse.move(bounds.x + 140, bounds.y + 70, { steps: 10 }); await page.mouse.up()
        await page.getByRole('button', { name: 'Save signature' }).click()
        await page.getByRole('button', { name: 'Continue', exact: true }).click()
      }
      assert.equal(await page.locator('input[type=file]').count(), 0)
      async function capture() {
        await page.getByRole('button', { name: 'Open Camera' }).click()
        await page.getByRole('button', { name: 'Take photo', exact: true }).click().catch(async error => { console.error(await page.locator('body').innerText()); console.error(await page.locator('video').evaluate(video => ({ state: video.readyState, paused: video.paused, error: video.error?.message }))); throw error })
        await page.getByRole('button', { name: 'Delete photo' }).last().waitFor()
      }
      if (scenario === 'failed') {
        await page.getByRole('heading', { name: 'Photo optional' }).waitFor()
        await capture(); await page.getByRole('button', { name: 'Delete photo' }).click()
        assert.equal(deletes, 0, 'local capture deletion must not call storage')
        await page.getByRole('button', { name: 'Capture device location' }).click()
      }
      if (scenario === 'safeplace') {
        await capture()
        await page.waitForFunction(() => new Promise(resolve => {
          const request = indexedDB.open('docket-driver-work', 1)
          request.onsuccess = () => { const db = request.result; const read = db.transaction('drafts').objectStore('drafts').get('test-driver'); read.onsuccess = () => { resolve(read.result?.photos.length === 1); db.close() } }
        }))
        await page.reload()
        await page.getByRole('button', { name: 'Resume submission' }).click()
        await page.getByRole('button', { name: 'Delete photo' }).waitFor()
      }
      await page.getByRole('button', { name: 'Verify evidence & review' }).click()
      await page.getByRole('slider').waitFor()
      assert(active && submissions === 0, 'preparation must not close assignment')
      if (scenario === 'safeplace') {
        await page.getByRole('button', { name: 'Go back' }).click()
        await page.getByRole('button', { name: 'Delete photo' }).click()
        assert(await page.getByRole('button', { name: 'Verify evidence & review' }).isDisabled())
        assert.equal(deletes, 1)
        await capture()
        await page.getByRole('button', { name: 'Verify evidence & review' }).click()
      }
      const slider = page.getByRole('slider')
      await slider.waitFor(); assert.equal(await slider.getAttribute('aria-disabled'), 'false')
      await slider.focus(); await slider.press('ArrowRight'); await slider.press('Enter')
      assert.equal(submissions, 0, 'partial confirmation cannot submit')
      await slider.press('End'); await slider.press('Enter')
      await page.getByRole('heading', { name: 'Attempt Submitted', exact: true }).waitFor()
      assert.equal(submissions, 1); assert.equal(active, false); assert.deepEqual(errors, [])
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      console.log('PASS mobile ' + scenario + ': conditional evidence, preview/delete, server readiness and final confirmation')
      await context.close()
    }
  } finally { await browser.close() }
})().catch(error => { console.error(error); process.exitCode = 1 })
