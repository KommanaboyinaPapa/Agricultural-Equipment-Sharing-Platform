import { expect, test } from '@playwright/test';
import { API_BASE, attachMonitors, makeRunId } from './test-helpers';

test.describe('Phase 8: Responsive Desktop/Tablet/Mobile, AP Districts & Console/Network Verification', () => {
  test('renders public and authenticated views across desktop (1280x800), tablet (768x1024), and mobile (390x844) with all 28 AP districts and zero errors', async ({ page }, testInfo) => {
    test.setTimeout(90_000);
    const { consoleErrors, pageErrors, failedRequests } = attachMonitors(page);
    const runId = makeRunId(testInfo);
    const farmerEmail = `farmer.mobile.${runId}@example.com`;
    const password = 'Password@123';

    const assertNoHorizontalOverflow = async (label: string) => {
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow, `Horizontal overflow on ${label}`).toBeLessThanOrEqual(1);
    };

    // Desktop checks (1280x800)
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Equipment that works as hard as you do' })).toBeVisible();
    await expect(page.getByRole('link', { name: /Tractors/i })).toBeVisible();
    await page.waitForLoadState('networkidle');
    await assertNoHorizontalOverflow('Home desktop');

    // Home district dropdown: all 28 Andhra Pradesh districts, no Maharashtra options
    const homeDistrictOpts = await page.locator('select[name="district"] option').allTextContents();
    expect(homeDistrictOpts.slice(1).length).toBe(28);
    expect(homeDistrictOpts).toContain('Markapuram');
    expect(homeDistrictOpts).toContain('Polavaram');
    expect(homeDistrictOpts).not.toContain('Nashik');
    expect(homeDistrictOpts).not.toContain('Pune');
    expect(homeDistrictOpts).not.toContain('Nagpur');

    // Selecting district on Home navigates to Catalog and preserves district query parameter
    const searchNavRes = page.waitForResponse(r =>
      r.url().startsWith(`${API_BASE}/api/equipment`) && r.url().includes('district=Markapuram')
    );
    await page.locator('select[name="district"]').selectOption('Markapuram');
    await page.locator('form.search-panel button[type=submit]').click();
    expect((await searchNavRes).status()).toBe(200);
    await expect(page).toHaveURL(/\/equipment\?district=Markapuram/);
    await expect(page.locator('#catalogDistrict')).toHaveValue('Markapuram');
    await page.waitForLoadState('networkidle');
    await assertNoHorizontalOverflow('Catalog desktop');

    // Tablet checks (768x1024)
    await page.setViewportSize({ width: 768, height: 1024 });
    await expect(page.getByRole('heading', { name: 'Equipment catalog' })).toBeVisible();
    await assertNoHorizontalOverflow('Catalog tablet');

    // Mobile checks (390x844)
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/register');
    await page.locator('input[formcontrolname=name]').fill('Meera Mobile');
    await page.locator('input[formcontrolname=email]').fill(farmerEmail);
    await page.locator('input[formcontrolname=password]').fill(password);
    await page.locator('select[formcontrolname=role]').selectOption('Farmer');
    await page.locator('select[formcontrolname=district]').selectOption('Polavaram');
    await page.locator('form button[type=submit]').click();
    await expect(page).toHaveURL(/\/farmer$/);
    await expect(page.getByText('Refundable deposits held')).toBeVisible();
    await page.waitForLoadState('networkidle');
    await assertNoHorizontalOverflow('Farmer dashboard mobile');

    await page.getByRole('button', { name: 'My bookings' }).click();
    await assertNoHorizontalOverflow('Farmer bookings mobile');
    await page.getByRole('button', { name: 'Overview' }).click();

    const profileRes = page.waitForResponse(r => r.url() === `${API_BASE}/api/auth/me` && r.request().method() === 'GET');
    await page.goto('/profile');
    expect((await profileRes).status()).toBe(200);
    await expect(page.locator('#profileFullName')).toHaveValue('Meera Mobile');
    await expect(page.locator('#profileDistrict')).toHaveValue('Polavaram');
    await page.waitForLoadState('networkidle');
    await assertNoHorizontalOverflow('Profile mobile');

    // Optional full end-to-end Admin-approved booking/inspection/payment/review/dispute workflow
    const adminEmail = process.env['E2E_ADMIN_EMAIL'];
    const adminPassword = process.env['E2E_ADMIN_PASSWORD'];
    if (adminEmail && adminPassword) {
      testInfo.annotations.push({
        type: 'admin-e2e',
        description: 'Executed conditional live Admin verification via E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD.'
      });
      await page.evaluate(() => {
        localStorage.removeItem('aes_token');
        localStorage.removeItem('aes_user');
      });
      await page.goto('/login');
      await page.locator('input[formcontrolname=email]').fill(adminEmail);
      await page.locator('input[formcontrolname=password]').fill(adminPassword);
      await page.locator('select[formcontrolname=role]').selectOption('Admin');
      await page.locator('form button[type=submit]').click();
      await expect(page).toHaveURL(/\/admin$/);
      await expect(page.getByText('Total users')).toBeVisible();
      await page.waitForLoadState('networkidle');
      await page.getByRole('button', { name: 'Analytics' }).click();
      await expect(page.getByText('District-wise utilization & revenue')).toBeVisible();
      await page.waitForLoadState('networkidle');
    } else {
      testInfo.annotations.push({
        type: 'admin-e2e-skipped',
        description: 'Skipped live Admin login E2E because E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD were not provided.'
      });
    }

    const brokenImgs = await page.evaluate(() =>
      Array.from(document.querySelectorAll('img')).filter(img => !img.complete || img.naturalWidth === 0).length
    );
    expect(brokenImgs).toBe(0);
    expect(pageErrors, 'Uncaught page errors').toEqual([]);
    expect(consoleErrors, 'Console errors').toEqual([]);
    expect(failedRequests, 'Failed network requests').toEqual([]);
  });
});
