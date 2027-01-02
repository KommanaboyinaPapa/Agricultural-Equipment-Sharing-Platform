import { expect, test } from '@playwright/test';
import { API_BASE, attachMonitors, makeRunId, waitForFarmerInit, waitForOwnerInit } from './test-helpers';

test.describe('Phase 5: Reviews and Disputes Live API Integration', () => {
  test('verifies Farmer/Owner review & dispute UI loading, API calls, and Admin dispute authorization against live backend', async ({ page }, testInfo) => {
    test.setTimeout(90_000);
    const { consoleErrors, pageErrors, failedRequests } = attachMonitors(page);
    const runId = makeRunId(testInfo);
    const farmerEmail = `farmer.phase5.${runId}@example.com`;
    const ownerEmail = `owner.phase5.${runId}@example.com`;
    const password = 'Password@123';

    // 1. Register Farmer -> navigate to Reviews & disputes tab
    await page.goto('/register');
    await page.locator('input[formcontrolname=name]').fill('Sita Farmer');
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
    const [revResponse, dispResponse] = await (async () => {
      const results = await farmerInit2;
      return [results[3], results[4]];
    })();
    expect(revResponse.status()).toBe(200);
    expect(dispResponse.status()).toBe(200);
    await expect(page.getByText('Refundable deposits held')).toBeVisible();
    await page.waitForLoadState('networkidle');

    await page.locator('.portal-nav-btn', { hasText: 'Reviews & disputes' }).click();
    await expect(page.getByText('You have not submitted any reviews yet.')).toBeVisible();
    await expect(page.getByText('You have not raised any disputes.')).toBeVisible();

    // Farmer role authorization checks on Admin dispute endpoints (403) and nonexistent review/dispute (404)
    const farmerToken = await page.evaluate(() => localStorage.getItem('aes_token'));
    expect((await page.request.get(`${API_BASE}/api/disputes`, { headers: { Authorization: `Bearer ${farmerToken}` } })).status()).toBe(403);
    expect((await page.request.patch(`${API_BASE}/api/disputes/1`, {
      headers: { Authorization: `Bearer ${farmerToken}` },
      data: { status: 'Resolved' }
    })).status()).toBe(403);
    expect((await page.request.post(`${API_BASE}/api/reviews`, {
      headers: { Authorization: `Bearer ${farmerToken}` },
      data: { bookingId: 999999, rating: 5, comment: 'Test comment' }
    })).status()).toBe(404);
    expect((await page.request.post(`${API_BASE}/api/disputes`, {
      headers: { Authorization: `Bearer ${farmerToken}` },
      data: { bookingId: 999999, reason: 'Invalid booking test' }
    })).status()).toBe(404);

    // 2. Logout & register Owner -> check Disputes tab & role restrictions (Farmer-only reviews)
    await page.getByRole('button', { name: 'Logout' }).click();
    await expect(page).toHaveURL(/\/login$/);
    await page.goto('/register');
    await page.locator('input[formcontrolname=name]').fill('Harish Owner');
    await page.locator('input[formcontrolname=email]').fill(ownerEmail);
    await page.locator('input[formcontrolname=password]').fill(password);
    await page.locator('select[formcontrolname=role]').selectOption('Owner');
    const ownerInit1 = waitForOwnerInit(page);
    await page.locator('form button[type=submit]').click();
    await expect(page).toHaveURL(/\/owner$/);
    await expect(page.getByText('Equipment utilization')).toBeVisible();
    await ownerInit1;
    await page.waitForLoadState('networkidle');

    const ownerInit2 = waitForOwnerInit(page);
    await page.reload();
    const ownerResults = await ownerInit2;
    expect(ownerResults[4].status()).toBe(200);
    await expect(page.getByText('Equipment utilization')).toBeVisible();
    await page.waitForLoadState('networkidle');
    await page.getByRole('button', { name: 'Disputes' }).click();
    await expect(page.getByText('Raise a Booking Dispute')).toBeVisible();
    await expect(page.getByText('No disputes associated with your equipment.')).toBeVisible();

    const ownerToken = await page.evaluate(() => localStorage.getItem('aes_token'));
    expect((await page.request.post(`${API_BASE}/api/reviews`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
      data: { bookingId: 1, rating: 5, comment: 'Owner cannot submit' }
    })).status()).toBe(403);
    expect([403, 404]).toContain((await page.request.post(`${API_BASE}/api/disputes`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
      data: { bookingId: 999999, reason: 'Owner dispute nonexistent booking check' }
    })).status());
    expect((await page.request.get(`${API_BASE}/api/disputes`, {
      headers: { Authorization: `Bearer ${ownerToken}` }
    })).status()).toBe(403);

    expect(pageErrors, 'Uncaught page errors').toEqual([]);
    expect(consoleErrors, 'Console errors').toEqual([]);
    expect(failedRequests, 'Failed network requests').toEqual([]);
  });
});
