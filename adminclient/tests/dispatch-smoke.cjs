// Test-only API fixtures; the app uses the existing authenticated service endpoints.
const { chromium } = require(process.env.DOCKET_PLAYWRIGHT_MODULE || 'playwright')
const assert = require('node:assert/strict')
const base = process.env.DOCKET_TEST_URL || 'http://127.0.0.1:55777'
;(async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 1100, height: 850 } })
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.addInitScript(() => Object.defineProperty(crypto, 'randomUUID', { value: undefined, configurable: true }))
    const shipment = { id: '10000000-0000-0000-0000-000000000001', trackingNumber: 'DKT-READY', recipientName: 'Test Recipient', status: 'Created', city: 'City', customerId: '10000000-0000-0000-0000-000000000099', recipientPhone: '+15555550123', addressLine1: 'Delivery street', state: 'State', postalCode: '12345', country: 'Country', requireRecipientSignature: true, requireRecipientIdVerification: true, instructions: [] }
    const hubShipment = { ...shipment, id: '10000000-0000-0000-0000-000000000002', trackingNumber: 'DKT-HUB', status: 'AwaitingHubReturn' }
    const activeShipment = { ...shipment, id: '10000000-0000-0000-0000-000000000003', trackingNumber: 'DKT-ACTIVE', status: 'OutForDelivery' }
    const driver = { id: '20000000-0000-0000-0000-000000000001', firstName: 'Available', lastName: 'Driver', email: 'available@example.test', role: 'Driver', isActive: true }
    const unavailable = { ...driver, id: '20000000-0000-0000-0000-000000000002', firstName: 'Unavailable' }
    const inactive = { ...driver, id: '20000000-0000-0000-0000-000000000003', firstName: 'Inactive', isActive: false }
    const profile = user => ({ userId: user.id, verificationStatus: 'Verified', availabilityStatus: 'Available', vehicleType: 'Van', vehicleRegistrationNumber: 'TEST' })
    const posts = [], pages = []
    let assignmentCreated = false, failAssignment = true, hubStage = 'AwaitingReturn', createdDriver, createdProfile
    await page.route('**/api/**', async route => {
      const request = route.request(), url = new URL(request.url())
      if (!url.pathname.startsWith('/api/')) { await route.continue(); return }
      if (url.pathname === '/api/auth/login') {
        await route.fulfill({ json: { accessToken: 'test-access', refreshToken: 'test-refresh', accessTokenExpiresAt: new Date(Date.now() + 3600000).toISOString(), refreshTokenExpiresAt: new Date(Date.now() + 7200000).toISOString(), user: { id: 'admin-test', firstName: 'Test', lastName: 'Admin', email: 'admin@example.test', role: 'Administrator' } } }); return
      }
      assert.equal(request.headers().authorization, 'Bearer test-access')
      let response = []
      if (url.pathname === '/api/v1/tickets') response = { items: [], totalPages: 0 }
      else if (url.pathname === '/api/shipments') {
        pages.push(url.searchParams.get('page'))
        response = url.searchParams.get('page') === '1' ? Array.from({ length: 100 }, (_, i) => ({ ...shipment, id: 'old-' + i, trackingNumber: 'OLD-' + i, status: 'Delivered' })) : [shipment, hubShipment, activeShipment]
      } else if (url.pathname.startsWith('/api/shipments/')) response = [shipment, hubShipment, activeShipment].find(s => url.pathname.endsWith(s.id))
      else if (url.pathname === '/api/users') response = [driver, unavailable, inactive, ...(createdDriver ? [createdDriver] : [])]
      else if (url.pathname === '/api/drivers') response = [profile(driver), { ...profile(unavailable), availabilityStatus: 'Unavailable' }, profile(inactive), ...(createdProfile ? [createdProfile] : [])]
      else if (url.pathname === '/api/drivers/accounts' && request.method() === 'POST') {
        const body = request.postDataJSON()
        posts.push({ path: url.pathname, body })
        assert.equal(body.role, 'Driver'); assert.equal(body.driverProfile.licenseNumber, 'NEW-LICENCE')
        createdDriver = { ...driver, id: '20000000-0000-0000-0000-000000000004', firstName: body.firstName, lastName: body.lastName, email: body.email }
        createdProfile = { ...profile(createdDriver), ...body.driverProfile, verificationStatus: 'Pending', availabilityStatus: 'Unavailable' }
        await route.fulfill({ status: 201, json: createdDriver }); return
      }
      else if (createdDriver && url.pathname === '/api/drivers/' + createdDriver.id + '/verify') {
        assert.equal(request.method(), 'PUT'); assert.equal(request.postDataJSON().verificationStatus, 'Verified')
        createdProfile.verificationStatus = 'Verified'; response = createdProfile
      }
      else if (url.pathname === '/api/drivers/' + driver.id) response = profile(driver)
      else if (url.pathname === '/api/dispatch/shipments') {
        const records = [
          { ...activeShipment, shipmentId: activeShipment.id, latestAssignmentId: 'active-id', stage: 'Assigned' },
          { ...hubShipment, shipmentId: hubShipment.id, latestAssignmentId: 'failed-id', stage: hubStage },
          ...(assignmentCreated ? [{ ...shipment, shipmentId: shipment.id, latestAssignmentId: 'new-id', stage: 'Assigned' }] : []),
        ]
        response = records.filter(r => r.stage === url.searchParams.get('stage'))
      } else if (request.method() === 'POST') {
        const body = request.postDataJSON(); posts.push({ path: url.pathname, body })
        if (url.pathname === '/api/driver/assignments') {
          if (failAssignment) { failAssignment = false; await route.fulfill({ status: 503, json: { error: 'Try again: temporary service failure.' } }); return }
          assignmentCreated = true; response = { ...body, assignmentId: 'new-id' }
        } else if (url.pathname.endsWith('/confirm-return')) { assert.equal(hubStage, 'AwaitingReturn'); hubStage = 'ReturnedToHub'; response = {} }
        else if (url.pathname.endsWith('/ready-for-reassignment')) { assert.equal(hubStage, 'ReturnedToHub'); hubStage = 'AwaitingReassignment'; response = {} }
        else throw new Error('Unexpected mutation ' + url.pathname)
      }
      await route.fulfill({ json: response })
    })
    await page.goto(base)
    await page.getByLabel('Email or phone').fill('admin@example.test')
    await page.getByLabel('Password').fill('test-only')
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    await page.getByRole('heading', { name: 'Operations overview' }).waitFor()
    await page.getByRole('button', { name: /Open dispatch/ }).click()
    await page.getByText('Shipments (1 ready)').waitFor()
    assert(pages.includes('2'), 'loads beyond first page')
    assert.equal(await page.getByText('DKT-ACTIVE', { exact: true }).count(), 0)
    await page.getByRole('button', { name: 'Select', exact: true }).click()
    await page.getByText('Delivery street, City, 12345').waitFor()
    const driverSelect = page.getByLabel('Available driver')
    assert.equal(await driverSelect.locator('option').count(), 2, 'only one active, verified and available driver plus placeholder')
    assert(await page.getByRole('button', { name: 'Assign shipment', exact: true }).isDisabled())
    await driverSelect.selectOption(driver.id)
    await page.getByRole('button', { name: 'Assign shipment', exact: true }).click()
    await page.getByRole('alert').filter({ hasText: 'temporary service failure' }).waitFor()
    await page.getByRole('button', { name: 'Assign shipment', exact: true }).click()
    await page.getByText('Assigned DKT-READY to Available Driver.', { exact: true }).waitFor()
    const assignments = posts.filter(p => p.path === '/api/driver/assignments')
    assert.equal(assignments.length, 2)
    assert.equal(assignments[0].body.idempotencyKey, assignments[1].body.idempotencyKey, 'retry keeps original key on HTTP without randomUUID')
    assert.equal(assignments[1].body.driverId, driver.id)
    assert.equal(assignments[1].body.customerId, shipment.customerId)
    assert(!('requireRecipientSignature' in assignments[1].body), 'does not overwrite customer requirements')
    await page.getByText('Shipments (0 ready)').waitFor()
    await page.getByRole('button', { name: /Hub Returns/ }).click()
    await page.getByRole('heading', { name: 'Hub returns (1)' }).waitFor()
    assert.equal(posts.filter(p => p.path.endsWith('/confirm-return')).length, 0, 'opening hub queue does not confirm receipt')
    await page.getByRole('button', { name: 'Confirm parcel received at hub' }).click()
    await page.getByRole('button', { name: 'Release for reassignment' }).click()
    await page.getByRole('button', { name: /Dispatch & Shipments/ }).click()
    await page.getByText('Shipments (1 ready)').waitFor()
    assert.equal(posts.filter(p => p.path.endsWith('/ready-for-reassignment')).length, 1)
    assert.equal(posts.find(p => p.path.endsWith('/confirm-return')).body.assignmentId, 'failed-id')
    await page.setViewportSize({ width: 390, height: 844 })
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'phone layout stays within viewport')
    await page.getByRole('button', { name: /Toggle Sidebar/i }).click()
    await page.getByRole('button', { name: /Drivers/ }).click()
    await page.getByRole('button', { name: 'Create driver account' }).click()
    const form = page.getByRole('form', { name: 'Create driver account' })
    await form.getByLabel('First name').fill('New')
    await form.getByLabel('Last name').fill('Driver')
    await form.getByLabel('Driver email').fill('new@example.test')
    await form.getByLabel('Phone number').fill('+15555550199')
    await form.getByLabel('Licence number').fill('NEW-LICENCE')
    await form.getByLabel('Vehicle type').fill('Van')
    await form.getByLabel('Vehicle registration').fill('NEW-REG')
    await form.getByRole('button', { name: 'Create driver account' }).click()
    await page.getByText(/Driver account created for new@example.test/).waitFor()
    assert(!('password' in posts.find(p => p.path === '/api/drivers/accounts').body), 'driver provisioning does not send a permanent password')
    const accountRow = page.getByRole('row').filter({ hasText: 'new@example.test' })
    await accountRow.getByRole('button', { name: 'Verify reviewed driver' }).waitFor()
    assert.match(await accountRow.innerText(), /Pending/)
    await accountRow.getByRole('button', { name: 'Verify reviewed driver' }).click()
    await accountRow.getByText('Verified', { exact: true }).first().waitFor()
    assert.equal(createdProfile.availabilityStatus, 'Unavailable', 'verification does not silently change driver availability')
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'creation form fits phone viewport')
    assert.deepEqual(errors, [])
    await page.screenshot({ path: require('node:path').join(require('node:os').tmpdir(), 'docket-simple-dispatch.png'), fullPage: true })
    console.log('PASS dispatch workflow, driver creation, activation invitation, explicit verification, availability preservation and mobile layout')
  } finally { await browser.close() }
})().catch(error => { console.error(error); process.exitCode = 1 })
