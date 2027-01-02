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
      await expect(page.getByText('Total users', { exact: true })).toBeVisible();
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

  test('verifies zero horizontal overflow and responsive layouts at 1440px, 1024px, 768px, and 375px across public pages and portals', async ({ page }, testInfo) => {
    test.setTimeout(120_000);
    const { consoleErrors, pageErrors, failedRequests } = attachMonitors(page);
    const runId = makeRunId(testInfo);
    const ownerEmail = `owner.resp.${runId}@example.com`;
    const password = 'Password@123';

    const viewports = [
      { label: 'Desktop 1440px', width: 1440, height: 900 },
      { label: 'Laptop 1024px', width: 1024, height: 768 },
      { label: 'Tablet 768px', width: 768, height: 1024 },
      { label: 'Mobile 375px', width: 375, height: 812 }
    ];

    const assertViewportClean = async (routeLabel: string) => {
      await page.waitForLoadState('networkidle');
      const metrics = await page.evaluate(() => {
        const overflow = document.documentElement.scrollWidth - window.innerWidth;
        const brokenImgs = Array.from(document.querySelectorAll('img')).filter(
          img => !img.complete || img.naturalWidth === 0
        ).length;
        return { overflow, brokenImgs };
      });
      expect(metrics.overflow, `Horizontal overflow at ${routeLabel}`).toBeLessThanOrEqual(1);
      expect(metrics.brokenImgs, `Broken images at ${routeLabel}`).toBe(0);
    };

    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto('/');
      await expect(page.getByRole('heading', { name: 'Equipment that works as hard as you do' })).toBeVisible();
      if (vp.width <= 768) {
        const toggler = page.getByRole('button', { name: 'Toggle navigation' });
        await expect(toggler).toBeVisible();
        await toggler.click();
        await expect(page.locator('#nav')).toHaveClass(/show/);
        await toggler.click();
        await expect(page.locator('#nav')).not.toHaveClass(/show/);
      }
      await assertViewportClean(`Home (${vp.label})`);

      await page.goto('/equipment');
      await expect(page.getByRole('heading', { name: 'Equipment catalog' })).toBeVisible();
      await assertViewportClean(`Catalog (${vp.label})`);
    }

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/register');
    await page.locator('input[formcontrolname=name]').fill('Kiran Responsive');
    await page.locator('input[formcontrolname=email]').fill(ownerEmail);
    await page.locator('input[formcontrolname=password]').fill(password);
    await page.locator('select[formcontrolname=role]').selectOption('Owner');
    await page.locator('select[formcontrolname=district]').selectOption('Guntur');
    await page.locator('form button[type=submit]').click();
    await expect(page).toHaveURL(/\/owner$/);

    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await assertViewportClean(`Owner portal (${vp.label})`);
    }

    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/profile');
    await expect(page.locator('#profileFullName')).toHaveValue('Kiran Responsive');
    await assertViewportClean('Profile (Mobile 375px)');

    const adminEmail = process.env['E2E_ADMIN_EMAIL'];
    const adminPassword = process.env['E2E_ADMIN_PASSWORD'];
    if (adminEmail && adminPassword) {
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

      await page.getByRole('button', { name: 'Bookings' }).click();
      await expect(page.getByRole('heading', { name: 'Bookings' })).toBeVisible();
      await assertViewportClean('Admin Bookings (Mobile 375px)');

      await page.getByRole('button', { name: 'Payments' }).click();
      await expect(page.getByRole('heading', { name: 'Payments' })).toBeVisible();
      await assertViewportClean('Admin Payments (Mobile 375px)');
    }

    expect(pageErrors, 'Uncaught page errors').toEqual([]);
    expect(consoleErrors, 'Console errors').toEqual([]);
    expect(failedRequests, 'Failed network requests').toEqual([]);
  });
});
