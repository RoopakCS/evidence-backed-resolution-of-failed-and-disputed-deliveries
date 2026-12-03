// Run with DOCKET_PLAYWRIGHT_MODULE pointing at an installed Playwright package.
// API fixtures are confined to this browser test; the application always uses real APIs.
const { chromium } = require(process.env.DOCKET_PLAYWRIGHT_MODULE || 'playwright')
const assert = require('node:assert/strict')
const base = process.env.DOCKET_TEST_URL || 'http://127.0.0.1:55478'
;(async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true, args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] })
  try {
    const desktop = await browser.newPage({ viewport: { width: 1440, height: 900 } })
    let desktopApiCalls = 0
    desktop.on('request', request => { if (/\/(identity|delivery)\/api\//.test(request.url())) desktopApiCalls++ })
    await desktop.goto(base)
    await desktop.getByText('This application is designed for mobile phones and tablets.').waitFor()
    assert.equal(await desktop.getByRole('navigation').count(), 0)
    assert.equal(desktopApiCalls, 0)
    console.log('PASS desktop gate: dashboard unmounted, no API calls')
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, screen: { width: 390, height: 844 }, isMobile: true, hasTouch: true, permissions: ['camera', 'geolocation'], geolocation: { latitude: 13.01, longitude: 80.22 } })
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    const assignment = { shipmentId: '10000000-0000-0000-0000-000000000003', trackingNumber: 'TEST-SHIPMENT', recipientName: 'Test Recipient', recipientPhone: '+15555550123', addressLine1: '123 Delivery Street', city: 'Chennai', state: 'Tamil Nadu', postalCode: '600045', country: 'India', addressLine2: null, latitude: null, longitude: null, deliveryState: 'Assigned', instructions: [{ id: '20000000-0000-0000-0000-000000000001', instructionType: 'DropOff', instructionText: 'Leave the parcel at the security desk.', status: 'Pending' }] }
    const posts = []
    assignment.assignmentId = '30000000-0000-0000-0000-000000000001'
    assignment.assignmentStatus = 'Active'
    let activeAssignment = true
    const closedAssignments = []
    let failUpload = true
    await page.route(/\/(identity|delivery)\/api\//, async route => {
      const request = route.request(), url = request.url()
      let response = []
      if (request.method() === 'POST') posts.push({ url, data: request.postDataJSON() })
      if (url.includes('/assignments/history')) response = closedAssignments
      else if (url.includes('/assignments')) response = activeAssignment ? [assignment] : []
      else if (url.endsWith('/api/attempts')) {
        const data = request.postDataJSON()
        assert.equal(data.assignmentId, assignment.assignmentId)
        activeAssignment = false
        closedAssignments.push({ ...assignment, assignmentStatus: 'Closed', closureReason: data.result === 'Delivered' ? 'Delivered' : 'DeliveryFailed', closedAt: new Date().toISOString() })
        response = { attemptId: 'attempt-1', ...data, evidence: [] }
      }
      else if (url.endsWith('/instructions/decision')) response = { decisionId: 'decision-1', ...request.postDataJSON() }
      else if (url.endsWith('/evidence/upload-url')) {
        if (failUpload) { failUpload = false; await route.fulfill({ status: 503, json: { error: 'Storage temporarily unavailable' } }); return }
        response = { evidenceId: 'evidence-1', uploadUrl: `${base}/test-storage`, uploadMethod: 'POST', uploadFormFields: { signature: 'test-only' } }
      } else if (url.endsWith('/evidence/confirm')) response = { evidenceId: 'evidence-1', attemptId: 'attempt-1', contentHash: request.postDataJSON().contentHash }
      else if (url.includes('/drivers/me')) response = { licenseNumber: 'TEST', vehicleType: 'Van', vehicleRegistrationNumber: 'TEST', verificationStatus: 'Verified', availabilityStatus: 'Available' }
      await route.fulfill({ json: response })
    })
    await page.route('**/test-storage', route => route.fulfill({ json: { ok: true } }))
    await page.addInitScript(() => sessionStorage.setItem('docket_driver_session', JSON.stringify({ accessToken: 'test-only', refreshToken: 'test-only', accessTokenExpiresAt: new Date(Date.now() + 3600000).toISOString(), user: { id: 'test-driver', firstName: 'Test', lastName: 'Driver', role: 'Driver', isActive: true, email: 'driver@example.test' } })))
    await page.goto(base)
    let detailHistoryCalls = 0
    page.on('request', request => { if (/\/api\/(attempts\/shipment|driver\/instructions\/shipment)/.test(request.url())) detailHistoryCalls++ })
    async function slide(label, fraction = 1, cancel = false) {
      const handle = page.getByRole('slider', { name: label })
      await handle.scrollIntoViewIfNeeded()
      const box = await handle.boundingBox()
      const rail = await page.locator('.slide-confirm').boundingBox()
      const startX = box.x + box.width / 2, y = box.y + box.height / 2
      const endX = startX + (rail.width - 56) * fraction
      const cdp = await context.newCDPSession(page)
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: startX, y }] })
      for (let index = 1; index <= 8; index++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: startX + (endX - startX) * index / 8, y }] })
      await cdp.send('Input.dispatchTouchEvent', { type: cancel ? 'touchCancel' : 'touchEnd', touchPoints: [] })
      await cdp.detach()
    }
    await page.getByRole('button', { name: /TEST-SHIPMENT/ }).waitFor()
    await page.screenshot({ path: require('node:path').join(require('node:os').tmpdir(), 'docket-driver-phone.png'), fullPage: true })
    await page.getByRole('button', { name: /TEST-SHIPMENT/ }).click()
    assert.equal(await page.getByText('Previous Attempts', { exact: true }).count(), 0)
    assert.equal(detailHistoryCalls, 0)
    await page.getByRole('button', { name: 'Attempt Delivery' }).click()
    await page.getByRole('button', { name: 'I cannot follow these instructions' }).click()
    assert.equal(await page.getByRole('button', { name: 'Continue', exact: true }).isDisabled(), true)
    await page.getByLabel('Restricted access', { exact: true }).check()
    await page.getByRole('textbox').fill('Security desk is closed.')
    await page.getByRole('button', { name: 'Continue', exact: true }).click()
    await page.getByRole('radio', { name: /Failed/ }).check()
    assert.equal(await page.getByRole('button', { name: 'Continue', exact: true }).isDisabled(), true)
    await page.getByRole('textbox').fill('No authorized recipient available.')
    await page.getByRole('button', { name: 'Continue', exact: true }).click()
    assert.equal(await page.locator('input[type=file]').count(), 0)
    await page.getByRole('button', { name: 'Open Camera' }).click()
    await page.getByRole('button', { name: 'Take photo', exact: true }).click().catch(async error => { console.log(await page.locator('body').innerText()); throw error })
    await page.getByRole('button', { name: 'Review attempt' }).click()
    await page.screenshot({ path: require('node:path').join(require('node:os').tmpdir(), 'docket-driver-review.png'), fullPage: true })
    await page.getByRole('slider').tap()
    assert.equal(posts.length, 0, 'tapping the handle must not submit')
    await page.locator('.slide-confirm').tap({ position: { x: 160, y: 30 } })
    assert.equal(posts.length, 0, 'tapping the rail must not submit')
    await slide('Slide to confirm failed attempt', .4)
    assert.equal(posts.length, 0, 'partial swipe must not submit')
    assert.equal(await page.getByRole('slider').getAttribute('aria-valuenow'), '0')
    await slide('Slide to confirm failed attempt', .8, true)
    assert.equal(posts.length, 0, 'interrupted swipe must not submit')
    assert.equal(await page.getByRole('slider').getAttribute('aria-valuenow'), '0')
    await slide('Slide to confirm failed attempt')
    await page.getByRole('alert').waitFor()
    await page.reload()
    await page.getByRole('button', { name: 'Resume submission' }).click()
    const retrySlider = page.getByRole('slider', { name: 'Slide to confirm failed attempt' })
    await retrySlider.focus()
    await retrySlider.press('ArrowRight')
    await retrySlider.press('Enter')
    assert.equal(posts.filter(item => item.url.endsWith('/api/attempts')).length, 1, 'incomplete keyboard slide must not resubmit')
    await retrySlider.press('End')
    await retrySlider.press('Enter')
    await page.getByRole('heading', { name: 'Delivery Attempt Recorded' }).waitFor()
    assert.equal(posts.filter(item => item.url.endsWith('/api/attempts')).length, 1)
    const attempt = posts.find(item => item.url.endsWith('/api/attempts')).data
    assert.equal(attempt.attemptNote, 'No authorized recipient available.')
    assert.equal(attempt.result, 'Failed')
    assert.equal(attempt.latitude, 13.01)
    assert.equal(posts.find(item => item.url.endsWith('/instructions/decision')).data.decision, 'Declined')
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
    console.log('PASS phone: no details history requests, tap/partial/cancelled touch gestures ignored, full slide and keyboard retry, camera/GPS, no duplicate attempt')
    await page.getByRole('button', { name: 'Back to Deliveries' }).click()
    await page.getByText('No deliveries assigned today', { exact: true }).waitFor()
    // Test-only simulation of an explicit dispatch decision, never a production auto-reassignment.
    assignment.assignmentId = '30000000-0000-0000-0000-000000000002'
    activeAssignment = true
    await page.getByRole('button', { name: 'Refresh deliveries' }).click()
    await page.getByRole('button', { name: /TEST-SHIPMENT/ }).click()
    await page.getByRole('button', { name: 'Attempt Delivery' }).click()
    await page.getByRole('button', { name: 'I can follow these instructions' }).click()
    await page.getByRole('button', { name: 'Continue', exact: true }).click()
    await page.evaluate(() => {
      navigator.geolocation.getCurrentPosition = (_success, failure) => failure({ code: 1, message: 'Permission denied' })
    })
    await page.getByRole('button', { name: 'Open Camera' }).click()
    await page.getByRole('button', { name: 'Take photo', exact: true }).click({ timeout: 10000 }).catch(async error => { console.log('Camera state:', await page.locator('body').innerText(), await page.locator('video').evaluate(video => ({ readyState: video.readyState, paused: video.paused, width: video.videoWidth, tracks: video.srcObject?.getTracks().map(track => ({ enabled: track.enabled, readyState: track.readyState })) }))); throw error })
    await page.getByText(/Location permission was denied/).waitFor()
    await page.getByRole('button', { name: 'Review attempt' }).click()
    await page.getByText('Unavailable — not recorded', { exact: true }).waitFor()
    await context.setOffline(true)
    await slide('Slide to confirm delivery')
    await page.getByRole('alert').waitFor()
    assert.equal(posts.filter(item => item.url.endsWith('/api/attempts')).length, 1)
    await context.setOffline(false)
    await slide('Slide to confirm delivery')
    await page.getByRole('heading', { name: 'Delivered Successfully' }).waitFor()
    const deliveredAttempt = posts.filter(item => item.url.endsWith('/api/attempts'))[1].data
    assert.equal(deliveredAttempt.result, 'Delivered')
    assert.equal('latitude' in deliveredAttempt, false)
    console.log('PASS delivered path: accepted instruction, GPS denial, offline save and retry')
    await page.getByRole('button', { name: 'Back to Deliveries' }).click()
    await page.setViewportSize({ width: 1024, height: 768 })
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
    await page.screenshot({ path: require('node:path').join(require('node:os').tmpdir(), 'docket-driver-tablet.png'), fullPage: true })
    await page.getByText('No deliveries assigned today', { exact: true }).waitFor()
    assignment.assignmentId = '30000000-0000-0000-0000-000000000003'
    activeAssignment = true
    await page.getByRole('button', { name: 'Refresh deliveries' }).click()
    await page.getByRole('button', { name: /TEST-SHIPMENT/ }).click()
    await page.getByRole('button', { name: 'Attempt Delivery' }).click()
    await page.getByRole('button', { name: 'I can follow these instructions' }).click()
    await page.getByRole('button', { name: 'Continue', exact: true }).click()
    await page.evaluate(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('Permission denied', 'NotAllowedError')) })
    await page.getByRole('button', { name: 'Open Camera' }).click()
    await page.getByRole('alert').filter({ hasText: 'Camera access is unavailable' }).waitFor()
    assert.equal(await page.getByRole('button', { name: 'Take photo', exact: true }).isDisabled(), true)
    await page.getByRole('button', { name: 'Close camera' }).click()
    await page.getByRole('button', { name: 'Go back' }).click()
    await page.getByRole('button', { name: 'Go back' }).click()
    await page.getByRole('button', { name: 'Go back' }).click()
    console.log('PASS denied camera: clear recovery message and no file-picker fallback')
    await page.getByRole('button', { name: 'Profile', exact: true }).click()
    await page.getByText('Verified', { exact: true }).waitFor()
    await page.getByRole('button', { name: 'History', exact: true }).click()
    await page.getByRole('heading', { name: 'Attempt History' }).waitFor()
    const tablet = await browser.newContext({ viewport: { width: 1366, height: 1024 }, screen: { width: 1366, height: 1024 }, hasTouch: true })
    const tabletPage = await tablet.newPage()
    await tabletPage.goto(base)
    await tabletPage.getByText('Sign in to your route').waitFor()
    await tabletPage.setViewportSize({ width: 1024, height: 1366 })
    assert.equal(await tabletPage.getByText('Sign in to your route').count(), 1)
    console.log('PASS tablet landscape/portrait: supported; profile and history screens work')
    assert.deepEqual(errors, [])
  } finally { await browser.close() }
})().catch(error => { console.error(error); process.exitCode = 1 })
