import { expect, test } from '@playwright/test';
import { API_BASE, attachMonitors, makeRunId } from './test-helpers';

test.describe('Phase 6: Dashboards & Analytics Live API Integration', () => {
  test('verifies Farmer & Owner live dashboards with date/district filters and Admin dashboard authorization against live backend', async ({ page }, testInfo) => {
    test.setTimeout(90_000);
    const { consoleErrors, pageErrors, failedRequests } = attachMonitors(page);
    const runId = makeRunId(testInfo);
    const farmerEmail = `farmer.phase6.${runId}@example.com`;
    const ownerEmail = `owner.phase6.${runId}@example.com`;
    const password = 'Password@123';

    // 1. Register Farmer -> Overview loads GET /api/dashboards/farmer with filters
    await page.goto('/register');
    await page.locator('input[formcontrolname=name]').fill('Deepak Farmer');
    await page.locator('input[formcontrolname=email]').fill(farmerEmail);
    await page.locator('input[formcontrolname=password]').fill(password);
    await page.locator('select[formcontrolname=role]').selectOption('Farmer');
    const farmerDashRes = page.waitForResponse(r => r.url() === `${API_BASE}/api/dashboards/farmer` && r.request().method() === 'GET');
    await page.locator('form button[type=submit]').click();
    expect((await farmerDashRes).status()).toBe(200);
    await expect(page).toHaveURL(/\/farmer$/);
    await expect(page.getByText('Refundable deposits held')).toBeVisible();
    await page.waitForLoadState('networkidle');

    const filteredFarmerDash = page.waitForResponse(r =>
      r.url().startsWith(`${API_BASE}/api/dashboards/farmer`) &&
      r.url().includes('startDate=2027-01-01') &&
      r.url().includes('endDate=2027-12-31') &&
      r.url().includes('district=Guntur')
    );
    await page.getByLabel('Dashboard start date').fill('2027-01-01');
    await page.getByLabel('Dashboard end date').fill('2027-12-31');
    await page.getByLabel('Farmer filter district').selectOption('Guntur');
    await page.getByRole('button', { name: 'Apply filter' }).click();
    expect((await filteredFarmerDash).status()).toBe(200);

    // Farmer forbidden from Owner & Admin dashboards (403)
    const farmerToken = await page.evaluate(() => localStorage.getItem('aes_token'));
    expect((await page.request.get(`${API_BASE}/api/dashboards/owner`, { headers: { Authorization: `Bearer ${farmerToken}` } })).status()).toBe(403);
    expect((await page.request.get(`${API_BASE}/api/dashboards/admin`, { headers: { Authorization: `Bearer ${farmerToken}` } })).status()).toBe(403);

    // 2. Logout & register Owner -> Overview loads GET /api/dashboards/owner with equipment utilization & filters
    await page.getByRole('button', { name: 'Logout' }).click();
    await expect(page).toHaveURL(/\/login$/);

    await page.goto('/register');
    await page.locator('input[formcontrolname=name]').fill('Prakash Owner');
    await page.locator('input[formcontrolname=email]').fill(ownerEmail);
    await page.locator('input[formcontrolname=password]').fill(password);
    await page.locator('select[formcontrolname=role]').selectOption('Owner');
    const ownerDashRes = page.waitForResponse(r => r.url() === `${API_BASE}/api/dashboards/owner` && r.request().method() === 'GET');
    await page.locator('form button[type=submit]').click();
    expect((await ownerDashRes).status()).toBe(200);
    await expect(page).toHaveURL(/\/owner$/);
    await expect(page.getByText('Equipment utilization')).toBeVisible();
    await expect(page.getByText('Maintenance schedules')).toBeVisible();
    await page.waitForLoadState('networkidle');

    const filteredOwnerDash = page.waitForResponse(r =>
      r.url().startsWith(`${API_BASE}/api/dashboards/owner`) &&
      r.url().includes('district=Visakhapatnam')
    );
    await page.getByLabel('Owner filter district').selectOption('Visakhapatnam');
    await page.getByRole('button', { name: 'Apply filter' }).click();
    expect((await filteredOwnerDash).status()).toBe(200);

    const ownerToken = await page.evaluate(() => localStorage.getItem('aes_token'));
    expect((await page.request.get(`${API_BASE}/api/dashboards/farmer`, { headers: { Authorization: `Bearer ${ownerToken}` } })).status()).toBe(403);
    expect((await page.request.get(`${API_BASE}/api/dashboards/admin`, { headers: { Authorization: `Bearer ${ownerToken}` } })).status()).toBe(403);

    expect(pageErrors, 'Uncaught page errors').toEqual([]);
    expect(consoleErrors, 'Console errors').toEqual([]);
    expect(failedRequests, 'Failed network requests').toEqual([]);
  });
});
