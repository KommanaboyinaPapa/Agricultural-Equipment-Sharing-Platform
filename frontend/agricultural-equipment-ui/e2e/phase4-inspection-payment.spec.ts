import { expect, test } from '@playwright/test';
import { API_BASE, attachMonitors, makeRunId, waitForFarmerInit, waitForOwnerInit } from './test-helpers';

test.describe('Phase 4: Inspections & Mock Payments Integration', () => {
  test('verifies Farmer Payments UI, mock notice, empty payment history & role/booking boundary rules against live backend', async ({ page }, testInfo) => {
    test.setTimeout(90_000);
    const { consoleErrors, pageErrors, failedRequests } = attachMonitors(page);
    const runId = makeRunId(testInfo);
    const farmerEmail = `farmer.phase4.${runId}@example.com`;
    const ownerEmail = `owner.phase4.${runId}@example.com`;
    const password = 'Password@123';

    // 1. Register Farmer and open Payments tab
    await page.goto('/register');
    await page.locator('input[formcontrolname=name]').fill('Kiran Farmer');
    await page.locator('input[formcontrolname=email]').fill(farmerEmail);
    await page.locator('input[formcontrolname=password]').fill(password);
    await page.locator('select[formcontrolname=role]').selectOption('Farmer');
    const farmerInit1 = waitForFarmerInit(page);
    await page.locator('form button[type=submit]').click();
    await expect(page).toHaveURL(/\/farmer$/);
    await expect(page.getByText('Refundable deposits held')).toBeVisible();
    await farmerInit1;
    await page.waitForLoadState('networkidle');

    const farmerInit2 = waitForFarmerInit(page);
    await page.reload();
    const farmerResults2 = await farmerInit2;
    expect(farmerResults2[2].status()).toBe(200);
    await expect(page.getByText('Refundable deposits held')).toBeVisible();
    await page.waitForLoadState('networkidle');

    await page.locator('.portal-nav-btn', { hasText: 'Payments' }).click();
    await expect(page.getByText(/Simulated \/ Mock Payment System/i)).toBeVisible();
    await expect(page.getByText(/No payment transactions recorded yet/i)).toBeVisible();

    const farmerToken = await page.evaluate(() => localStorage.getItem('aes_token'));

    // Farmer forbidden from Owner/Admin payment & inspection endpoints (403)
    expect((await page.request.post(`${API_BASE}/api/payments/deposit-settlement`, {
      headers: { Authorization: `Bearer ${farmerToken}` },
      data: { bookingId: 1 }
    })).status()).toBe(403);
    expect((await page.request.get(`${API_BASE}/api/payments/admin`, {
      headers: { Authorization: `Bearer ${farmerToken}` }
    })).status()).toBe(403);
    expect((await page.request.post(`${API_BASE}/api/bookings/1/handover`, {
      headers: { Authorization: `Bearer ${farmerToken}` },
      data: { meterReading: 10, condition: 'Good' }
    })).status()).toBe(403);

    // Nonexistent booking payment returns 404
    expect((await page.request.post(`${API_BASE}/api/payments/mock`, {
      headers: { Authorization: `Bearer ${farmerToken}` },
      data: { bookingId: 999999, method: 'UPI', simulateFailure: false }
    })).status()).toBe(404);

    // Logout & register Owner
    await page.getByRole('button', { name: 'Logout' }).click();
    await expect(page).toHaveURL(/\/login$/);
    await page.goto('/register');
    await page.locator('input[formcontrolname=name]').fill('Mohan Owner');
    await page.locator('input[formcontrolname=email]').fill(ownerEmail);
    await page.locator('input[formcontrolname=password]').fill(password);
    await page.locator('select[formcontrolname=role]').selectOption('Owner');
    const ownerInit1 = waitForOwnerInit(page);
    await page.locator('form button[type=submit]').click();
    await expect(page).toHaveURL(/\/owner$/);
    await expect(page.getByText('Equipment utilization')).toBeVisible();
    await ownerInit1;
    await page.waitForLoadState('networkidle');

    const ownerToken = await page.evaluate(() => localStorage.getItem('aes_token'));
    expect((await page.request.get(`${API_BASE}/api/payments/my`, {
      headers: { Authorization: `Bearer ${ownerToken}` }
    })).status()).toBe(200);
    expect((await page.request.post(`${API_BASE}/api/payments/mock`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
      data: { bookingId: 1, method: 'UPI', simulateFailure: false }
    })).status()).toBe(403);
    expect((await page.request.get(`${API_BASE}/api/payments/admin`, {
      headers: { Authorization: `Bearer ${ownerToken}` }
    })).status()).toBe(403);

    expect(pageErrors, 'Uncaught page errors').toEqual([]);
    expect(consoleErrors, 'Console errors').toEqual([]);
    expect(failedRequests, 'Failed network requests').toEqual([]);
  });
});
