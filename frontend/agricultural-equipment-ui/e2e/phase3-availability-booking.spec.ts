import { expect, test } from '@playwright/test';
import { API_BASE, attachMonitors, makeRunId, waitForOwnerInit } from './test-helpers';

test.describe('Phase 3: Availability Blackouts, Price Breakdown & Booking Role Rules', () => {
  test('verifies Owner availability block CRUD & overlap conflict, detail checks, and Farmer/Owner booking endpoints against live backend', async ({ page }, testInfo) => {
    test.setTimeout(90_000);
    const { consoleErrors, pageErrors, failedRequests } = attachMonitors(page);
    const runId = makeRunId(testInfo);
    const ownerEmail = `owner.phase3.${runId}@example.com`;
    const farmerEmail = `farmer.phase3.${runId}@example.com`;
    const password = 'Password@123';
    const eqName = `Swaraj Phase3 Tractor ${runId}`;

    // 1. Register Owner and create an equipment listing
    await page.goto('/register');
    await page.locator('input[formcontrolname=name]').fill('Suresh Patil');
    await page.locator('input[formcontrolname=email]').fill(ownerEmail);
    await page.locator('input[formcontrolname=password]').fill(password);
    await page.locator('select[formcontrolname=role]').selectOption('Owner');
    const ownerInit = waitForOwnerInit(page);
    await page.locator('form button[type=submit]').click();
    await expect(page).toHaveURL(/\/owner$/);
    await ownerInit;
    await expect(page.getByText('Equipment utilization')).toBeVisible();
    await page.waitForLoadState('networkidle');

    await page.locator('.portal-nav-btn', { hasText: 'Equipment' }).click();
    await page.getByRole('button', { name: 'Add listing' }).click();
    await expect(page.locator('#ownerEqCat option').first()).toBeAttached();
    await page.getByPlaceholder('Name').fill(eqName);
    await page.getByLabel('Equipment district').selectOption('Polavaram');
    await page.getByPlaceholder('Base rent').fill('2000');
    await page.getByPlaceholder('Operator fee').fill('500');
    await page.getByPlaceholder('Deposit').fill('5000');
    await page.getByPlaceholder(/Description/i).fill('Tractor used for Phase 3 availability and booking verification.');

    const createEqRes = page.waitForResponse(r => r.url() === `${API_BASE}/api/equipment` && r.request().method() === 'POST');
    const createEqDashRes = page.waitForResponse(r => r.url() === `${API_BASE}/api/dashboards/owner` && r.request().method() === 'GET');
    await page.getByRole('button', { name: 'Save listing' }).click();
    const eqJson = await (await createEqRes).json();
    expect((await createEqDashRes).status()).toBe(200);
    const equipmentId = eqJson.data.id as number;
    await expect(page.getByText(eqName)).toBeVisible();
    await page.waitForLoadState('networkidle');

    // 2. Owner Availability tab: create maintenance blackout, reject overlap (409), edit, verify persistence across reload, and delete
    await page.getByRole('button', { name: 'Availability' }).click();
    await page.getByLabel('Blackout start date').fill('2028-04-10');
    await page.getByLabel('Blackout end date').fill('2028-04-12');
    await page.getByLabel('Block type').selectOption('Maintenance');
    await page.getByPlaceholder('Reason').fill('Hydraulic checkup');

    const createBlockRes = page.waitForResponse(r => r.url() === `${API_BASE}/api/availability` && r.request().method() === 'POST');
    const createBlockAvailRes = page.waitForResponse(r => r.url() === `${API_BASE}/api/availability/mine` && r.request().method() === 'GET');
    const createBlockDashRes = page.waitForResponse(r => r.url() === `${API_BASE}/api/dashboards/owner` && r.request().method() === 'GET');
    await page.getByRole('button', { name: 'Save range' }).click();
    expect((await createBlockRes).status()).toBe(201);
    expect((await createBlockAvailRes).status()).toBe(200);
    expect((await createBlockDashRes).status()).toBe(200);
    await expect(page.getByText('Hydraulic checkup')).toBeVisible();

    // Attempt overlapping blackout -> 409 Conflict from backend
    await page.getByLabel('Blackout start date').fill('2028-04-11');
    await page.getByLabel('Blackout end date').fill('2028-04-13');
    await page.getByPlaceholder('Reason').fill('Overlapping maintenance');
    const overlapBlockRes = page.waitForResponse(r => r.url() === `${API_BASE}/api/availability` && r.request().method() === 'POST');
    await page.getByRole('button', { name: 'Save range' }).click();
    expect((await overlapBlockRes).status()).toBe(409);
    await expect(page.getByRole('alert')).toContainText(/overlaps/i);

    // Edit existing blackout
    const blockRow = page.getByRole('row').filter({ hasText: 'Hydraulic checkup' });
    await blockRow.getByRole('button', { name: 'Edit' }).click();
    await page.getByPlaceholder('Reason').fill('Annual engine tuneup');
    const editBlockRes = page.waitForResponse(r => r.url().startsWith(`${API_BASE}/api/availability/`) && r.request().method() === 'PUT');
    const editBlockAvailRes = page.waitForResponse(r => r.url() === `${API_BASE}/api/availability/mine` && r.request().method() === 'GET');
    const editBlockDashRes = page.waitForResponse(r => r.url() === `${API_BASE}/api/dashboards/owner` && r.request().method() === 'GET');
    await page.getByRole('button', { name: 'Save range' }).click();
    expect((await editBlockRes).status()).toBe(200);
    expect((await editBlockAvailRes).status()).toBe(200);
    expect((await editBlockDashRes).status()).toBe(200);
    await expect(page.getByText('Annual engine tuneup')).toBeVisible();

    // Reload /owner and verify blackout persists via GET /api/availability/mine
    const ownerReloadInit = waitForOwnerInit(page);
    await page.reload();
    await ownerReloadInit;
    await expect(page.getByText('Equipment utilization')).toBeVisible();
    await page.waitForLoadState('networkidle');
    await page.getByRole('button', { name: 'Availability' }).click();
    await expect(page.getByText('Annual engine tuneup')).toBeVisible();

    // Verify equipment detail loads real availability blocks and price breakdown for Owner
    const blocksFetch = page.waitForResponse(r => r.url() === `${API_BASE}/api/equipment/${equipmentId}/availability-blocks`);
    const reviewsFetch = page.waitForResponse(r => r.url() === `${API_BASE}/api/equipment/${equipmentId}/reviews`);
    await page.goto(`/equipment/${equipmentId}`);
    expect((await blocksFetch).status()).toBe(200);
    expect((await reviewsFetch).status()).toBe(200);
    await expect(page.getByText('Annual engine tuneup')).toBeVisible();

    const checkAvailFetch = page.waitForResponse(r => r.url().startsWith(`${API_BASE}/api/equipment/${equipmentId}/availability/check`));
    const breakdownFetch = page.waitForResponse(r => r.url().startsWith(`${API_BASE}/api/bookings/price-breakdown`));
    await page.locator('#bookingStartDate').fill('2028-04-10');
    await page.locator('#bookingEndDate').fill('2028-04-11');
    expect((await checkAvailFetch).status()).toBe(200);
    expect((await breakdownFetch).status()).toBe(200);
    await expect(page.getByText(/₹4000/)).toBeVisible();

    // Owner role authorization check on bookings endpoints
    const ownerToken = await page.evaluate(() => localStorage.getItem('aes_token'));
    expect((await page.request.get(`${API_BASE}/api/bookings/owner`, { headers: { Authorization: `Bearer ${ownerToken}` } })).status()).toBe(200);
    expect((await page.request.get(`${API_BASE}/api/bookings/farmer`, { headers: { Authorization: `Bearer ${ownerToken}` } })).status()).toBe(403);
    await page.waitForLoadState('networkidle');

    // Delete blackout back on /owner
    const ownerReturnInit = waitForOwnerInit(page);
    await page.goto('/owner');
    await ownerReturnInit;
    await expect(page.getByText('Equipment utilization')).toBeVisible();
    await page.waitForLoadState('networkidle');
    await page.getByRole('button', { name: 'Availability' }).click();
    const rowToDelete = page.getByRole('row').filter({ hasText: 'Annual engine tuneup' });
    const delBlockRes = page.waitForResponse(r => r.url().startsWith(`${API_BASE}/api/availability/`) && r.request().method() === 'DELETE');
    const dashAfterDel = page.waitForResponse(r => r.url().endsWith('/api/dashboards/owner') && r.request().method() === 'GET');
    await rowToDelete.getByRole('button', { name: 'Delete' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Confirm delete' }).click();
    expect((await delBlockRes).status()).toBe(200);
    expect((await dashAfterDel).status()).toBe(200);
    await expect(page.getByText('No blackout ranges.')).toBeVisible();
    await page.waitForLoadState('networkidle');

    // Logout Owner & register Farmer
    await page.getByRole('button', { name: 'Logout' }).click();
    await expect(page).toHaveURL(/\/login$/);

    await page.goto('/register');
    await page.locator('input[formcontrolname=name]').fill('Ravi Farmer');
    await page.locator('input[formcontrolname=email]').fill(farmerEmail);
    await page.locator('input[formcontrolname=password]').fill(password);
    await page.locator('select[formcontrolname=role]').selectOption('Farmer');
    await page.locator('form button[type=submit]').click();
    await expect(page).toHaveURL(/\/farmer$/);
    await expect(page.getByText('Refundable deposits held')).toBeVisible();
    await page.waitForLoadState('networkidle');

    // Farmer loads real bookings (200 empty) and is forbidden from Owner availability & booking endpoints (403)
    const farmerBookingsRes = page.waitForResponse(r => r.url() === `${API_BASE}/api/bookings/farmer`);
    await page.reload();
    expect((await farmerBookingsRes).status()).toBe(200);
    await expect(page.getByText('Refundable deposits held')).toBeVisible();
    await page.waitForLoadState('networkidle');
    await page.getByRole('button', { name: 'My bookings' }).click();
    await expect(page.getByText('You have not created any bookings yet.')).toBeVisible();

    const farmerToken = await page.evaluate(() => localStorage.getItem('aes_token'));
    expect((await page.request.get(`${API_BASE}/api/availability/mine`, { headers: { Authorization: `Bearer ${farmerToken}` } })).status()).toBe(403);
    expect((await page.request.get(`${API_BASE}/api/bookings/owner`, { headers: { Authorization: `Bearer ${farmerToken}` } })).status()).toBe(403);

    // Note: Submitting a booking on an unapproved (Pending) listing is rejected by backend (409)
    const unapprovedBookingAttempt = await page.request.post(`${API_BASE}/api/bookings`, {
      headers: { Authorization: `Bearer ${farmerToken}` },
      data: { equipmentId, startDate: '2028-05-01', endDate: '2028-05-02', operator: false }
    });
    expect(unapprovedBookingAttempt.status()).toBe(409);

    // Archive disposable equipment created by this test after re-authenticating as Owner (logout revoked prior token)
    const reloginRes = await page.request.post(`${API_BASE}/api/auth/login`, {
      data: { email: ownerEmail, password, role: 'Owner' }
    });
    expect(reloginRes.status()).toBe(200);
    const freshOwnerToken = (await reloginRes.json()).data.token as string;
    const archiveRes = await page.request.delete(`${API_BASE}/api/equipment/${equipmentId}`, {
      headers: { Authorization: `Bearer ${freshOwnerToken}` }
    });
    expect(archiveRes.status()).toBe(200);

    expect(pageErrors, 'Uncaught page errors').toEqual([]);
    expect(consoleErrors.filter(e => !e.includes('409 (Conflict)')), 'Unexpected console errors').toEqual([]);
    expect(failedRequests, 'Failed network requests').toEqual([]);
  });
});
