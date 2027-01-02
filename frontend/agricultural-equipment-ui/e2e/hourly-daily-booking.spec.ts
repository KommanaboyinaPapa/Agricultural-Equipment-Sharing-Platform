import { expect, test } from '@playwright/test';
import { API_BASE, attachMonitors, hasAdminE2ECredentials, makeRunId, waitForFarmerInit, waitForOwnerInit } from './test-helpers';

test.describe('Phase 3 Extension (FR-03): Hourly & Daily Rental Workflows', () => {
  test('supports Hourly equipment creation, catalog rentalUnit filtering, and hourly booking validation', async ({ page }, testInfo) => {
    test.setTimeout(90_000);
    const { consoleErrors, pageErrors, failedRequests } = attachMonitors(page);
    const runId = makeRunId(testInfo);
    const ownerEmail = `owner.hourly.${runId}@example.com`;
    const password = 'Password@123';
    const eqName = `Boom Sprayer Hourly ${runId}`;

    // 1. Register Owner and create an Hourly equipment listing
    await page.goto('/register');
    await page.locator('input[formcontrolname=name]').fill('Rao Owner');
    await page.locator('input[formcontrolname=email]').fill(ownerEmail);
    await page.locator('input[formcontrolname=password]').fill(password);
    await page.locator('select[formcontrolname=role]').selectOption('Owner');
    await page.locator('select[formcontrolname=district]').selectOption('Guntur');
    const ownerInit = waitForOwnerInit(page);
    await page.locator('form button[type=submit]').click();
    await expect(page).toHaveURL(/\/owner$/);
    await ownerInit;
    await page.waitForLoadState('networkidle');

    await page.locator('.portal-nav-btn', { hasText: 'Equipment' }).click();
    await page.getByRole('button', { name: 'Add listing' }).click();
    await expect(page.locator('#ownerEqCat option').first()).toBeAttached();
    await page.locator('#ownerEqName').fill(eqName);
    await page.locator('#ownerEquipmentDistrict').selectOption('Guntur');
    await page.locator('#ownerEquipmentRentalUnit').selectOption('Hourly');
    await expect(page.getByText('Base rent (₹/hour)')).toBeVisible();
    await page.locator('#ownerBaseRent').fill('450');
    await page.locator('#ownerOperatorFee').fill('150');
    await page.locator('#ownerDeposit').fill('1500');
    await page.getByPlaceholder(/Description/i).fill('Hourly power sprayer verified by E2E.');

    const createReq = page.waitForResponse(r => r.url() === `${API_BASE}/api/equipment` && r.request().method() === 'POST');
    const postCreateDashRefresh = page.waitForResponse(r => r.url() === `${API_BASE}/api/dashboards/owner` && r.request().method() === 'GET');
    await page.getByRole('button', { name: 'Save listing' }).click();
    const eqRes = await createReq;
    expect(eqRes.status()).toBe(201);
    expect((await postCreateDashRefresh).status()).toBe(200);
    const eqBody = await eqRes.json();
    expect(eqBody.data.rentalUnit).toBe('Hourly');
    const eqId = eqBody.data.id as number;

    const eqRow = page.getByRole('row').filter({ hasText: eqName });
    await expect(eqRow).toContainText('/hr');

    // Verify editing preserves Hourly rentalUnit
    await eqRow.getByRole('button', { name: 'Edit' }).click();
    await expect(page.locator('#ownerEquipmentRentalUnit')).toHaveValue('Hourly');
    await page.getByRole('button', { name: 'Cancel' }).click();

    // Verify Catalog rentalUnit filter sends real backend parameter
    await page.goto('/equipment');
    const rentalUnitReq = page.waitForResponse(r => r.url().includes('/api/equipment') && r.url().includes('rentalUnit=Hourly'));
    await page.locator('#catalogRentalUnit').selectOption('Hourly');
    expect((await rentalUnitReq).status()).toBe(200);

    // Optional live Admin-enabled full hourly UI booking & overlap flow
    if (hasAdminE2ECredentials()) {
      const adminRes = await page.request.post(`${API_BASE}/api/auth/login`, {
        data: {
          email: process.env['E2E_ADMIN_EMAIL'],
          password: process.env['E2E_ADMIN_PASSWORD'],
          role: 'Admin'
        }
      });
      expect(adminRes.ok()).toBe(true);
      const adminJson = await adminRes.json();
      const approveRes = await page.request.patch(`${API_BASE}/api/equipment/${eqId}/verify`, {
        headers: { Authorization: `Bearer ${adminJson.data.token}` },
        data: { status: 'Approved', notes: 'Approved for hourly E2E' }
      });
      expect(approveRes.ok()).toBe(true);

      // Register farmer and book [day+7 09:00 .. 12:30] = 3.5 hrs -> 1575 + 525 + 1500 = 3600
      const farmerEmail = `farmer.hourly.${runId}@example.com`;
      await page.getByRole('button', { name: 'Logout' }).click();
      await expect(page).toHaveURL(/\/login$/);
      await page.goto('/register');
      await page.locator('input[formcontrolname=name]').fill('Kiran Farmer');
      await page.locator('input[formcontrolname=email]').fill(farmerEmail);
      await page.locator('input[formcontrolname=password]').fill(password);
      await page.locator('select[formcontrolname=role]').selectOption('Farmer');
      const farmerInit1 = waitForFarmerInit(page);
      await page.locator('form button[type=submit]').click();
      await expect(page).toHaveURL(/\/farmer$/);
      await farmerInit1;
      await page.waitForLoadState('networkidle');

      await page.goto(`/equipment/${eqId}`);
      await expect(page.locator('#bookingStartDateTime')).toBeVisible();
      const d = new Date(Date.now() + 7 * 86400000);
      const yyyyMmDd = d.toISOString().slice(0, 10);
      await page.locator('#bookingStartDateTime').fill(`${yyyyMmDd}T09:00`);
      const endAvailRes = page.waitForResponse(
        r => r.url().includes(`/api/equipment/${eqId}/availability/check`) && r.request().method() === 'GET'
      );
      const endPriceRes = page.waitForResponse(
        r => r.url().includes('/api/bookings/price-breakdown') && r.url().includes('includeOperator=false') && r.request().method() === 'GET'
      );
      await page.locator('#bookingEndDateTime').fill(`${yyyyMmDd}T12:30`);
      await Promise.all([endAvailRes, endPriceRes]);

      const opAvailRes = page.waitForResponse(
        r => r.url().includes(`/api/equipment/${eqId}/availability/check`) && r.request().method() === 'GET'
      );
      const opPriceRes = page.waitForResponse(
        r => r.url().includes('/api/bookings/price-breakdown') && r.url().includes('includeOperator=true') && r.request().method() === 'GET'
      );
      await page.locator('#operator').check();
      await Promise.all([opAvailRes, opPriceRes]);
      await expect(page.locator('#rentalHoursInput')).toHaveValue('3.5');
      await expect(page.getByText('₹3600')).toBeVisible();

      const bookRes = page.waitForResponse(r => r.url() === `${API_BASE}/api/bookings` && r.request().method() === 'POST');
      const postBookingAvailabilityRes = page.waitForResponse(
        r => r.url().includes(`/api/equipment/${eqId}/availability/check`) && r.request().method() === 'GET'
      );
      const postBookingPriceRes = page.waitForResponse(
        r => r.url().includes('/api/bookings/price-breakdown') && r.request().method() === 'GET'
      );
      await page.getByRole('button', { name: 'Request booking' }).click();
      expect((await bookRes).status()).toBe(201);
      await expect(page.getByText(/submitted successfully/i)).toBeVisible();
      await Promise.all([postBookingAvailabilityRes, postBookingPriceRes]);
      await page.waitForLoadState('networkidle');

      const farmerInit2 = waitForFarmerInit(page);
      await page.goto('/farmer');
      await farmerInit2;
      await page.waitForLoadState('networkidle');
      await page.getByRole('button', { name: 'My bookings' }).click();
      await expect(page.getByText('3.5 hour(s)')).toBeVisible();
    }

    // Archive disposable E2E equipment so catalog stays clean
    const ownRelogin = await page.request.post(`${API_BASE}/api/auth/login`, {
      data: { email: ownerEmail, password, role: 'Owner' }
    });
    expect(ownRelogin.status()).toBe(200);
    const freshOwnerToken = (await ownRelogin.json()).data.token as string;
    await page.request.delete(`${API_BASE}/api/equipment/${eqId}`, {
      headers: { Authorization: `Bearer ${freshOwnerToken}` }
    });

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(failedRequests).toEqual([]);
  });
});
