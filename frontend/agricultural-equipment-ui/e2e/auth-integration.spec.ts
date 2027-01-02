import { expect, test } from '@playwright/test';
import { attachMonitors, makeRunId, waitForFarmerInit, waitForOwnerInit } from './test-helpers';

test.describe('Phase 1: Real Backend Authentication Integration', () => {
  test('verifies Farmer & Owner registration, login, invalid credentials, profile, password change, logout, token expiry & role guards against real backend', async ({ page }, testInfo) => {
    test.setTimeout(90_000);
    const { consoleErrors, pageErrors, failedRequests, apiCalls } = attachMonitors(page);

    const uniqueId = makeRunId(testInfo);
    const farmerEmail = `farmer.phase1.${uniqueId}@example.com`;
    const ownerEmail = `owner.phase1.${uniqueId}@example.com`;
    const initialPassword = 'Password@123';
    const updatedPassword = 'Password@456';

    // 1. Verify backend is reachable cleanly and unauthenticated protected routes redirect to /login
    for (const route of ['/farmer', '/owner', '/admin', '/profile']) {
      await page.goto(route);
      await expect(page).toHaveURL(/\/login$/);
    }

    // 2. Verify Admin cannot self-register (option hidden in register mode)
    await page.goto('/register');
    const registerRoleOptions = await page.locator('select[formcontrolname=role] option').allTextContents();
    expect(registerRoleOptions).toEqual(['Farmer', 'Owner']);

    // Client-side validation error check
    await page.locator('form button[type=submit]').click();
    await expect(page.getByRole('alert')).toContainText(/valid full name/i);

    // 3. Farmer Registration -> hits POST /api/auth/register (201) -> redirects to /farmer
    await page.locator('input[formcontrolname=name]').fill('Asha Deshmukh');
    await page.locator('input[formcontrolname=email]').fill(farmerEmail);
    await page.locator('input[formcontrolname=password]').fill(initialPassword);
    await page.locator('select[formcontrolname=role]').selectOption('Farmer');
    await page.locator('input[formcontrolname=phoneNumber]').fill('+91 9876543210');
    await page.locator('select[formcontrolname=district]').selectOption('Guntur');
    await page.locator('input[formcontrolname=village]').fill('Pedakakani');
    const farmerInit1 = waitForFarmerInit(page);
    await page.locator('form button[type=submit]').click();

    await expect(page).toHaveURL(/\/farmer$/);
    await expect(page.getByText('Refundable deposits held')).toBeVisible();
    await farmerInit1;
    await page.waitForLoadState('networkidle');
    const farmerToken = await page.evaluate(() => localStorage.getItem('aes_token'));
    expect(farmerToken).toBeTruthy();

    // 4. Reload verifies session restoration via GET /api/auth/me (200) and Bearer header
    const meOnReload = page.waitForResponse(res => res.url().endsWith('/api/auth/me') && res.request().method() === 'GET');
    const farmerInit2 = waitForFarmerInit(page);
    await page.reload();
    expect((await meOnReload).status()).toBe(200);
    await farmerInit2;
    await expect(page).toHaveURL(/\/farmer$/);
    await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();
    await expect(page.getByText('Refundable deposits held')).toBeVisible();
    await page.waitForLoadState('networkidle');

    // 5. Protected role guards for Farmer: /owner and /admin redirect to '/'
    await page.goto('/owner');
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('link', { name: /Tractors/i })).toBeVisible();
    await page.waitForLoadState('networkidle');
    await page.goto('/admin');
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('link', { name: /Tractors/i })).toBeVisible();
    await page.waitForLoadState('networkidle');

    // 6. Profile page loads via GET /api/auth/me and updates via PUT /api/auth/profile
    await page.goto('/profile');
    await expect(page).toHaveURL(/\/profile$/);
    await expect(page.locator('#profileFullName')).toHaveValue('Asha Deshmukh');
    await expect(page.locator('#profileDistrict')).toHaveValue('Guntur');
    await expect(page.locator('#profileVillage')).toHaveValue('Pedakakani');

    await page.locator('#profileFullName').fill('Asha P. Deshmukh');
    await page.locator('#profileDistrict').selectOption('Visakhapatnam');
    await page.locator('#profileVillage').fill('Anakapalli Rural');
    await page.getByRole('button', { name: 'Save profile' }).click();
    await expect(page.getByText('Profile updated successfully.')).toBeVisible();

    await page.reload();
    await expect(page.locator('#profileFullName')).toHaveValue('Asha P. Deshmukh');
    await expect(page.locator('#profileDistrict')).toHaveValue('Visakhapatnam');
    await expect(page.locator('#profileVillage')).toHaveValue('Anakapalli Rural');
    await page.waitForLoadState('networkidle');

    // 7. Logout hits POST /api/auth/logout (200) with Bearer token and clears session
    await page.getByRole('button', { name: 'Logout' }).click();
    await expect(page).toHaveURL(/\/login$/);
    expect(await page.evaluate(() => localStorage.getItem('aes_token'))).toBeNull();
    expect(await page.evaluate(() => localStorage.getItem('aes_user'))).toBeNull();

    // Re-checking protected route after logout redirects to /login
    await page.goto('/farmer');
    await expect(page).toHaveURL(/\/login$/);

    // 8. Invalid credentials hit POST /api/auth/login (401) -> show API error cleanly
    await page.locator('input[formcontrolname=email]').fill(farmerEmail);
    await page.locator('input[formcontrolname=password]').fill('WrongPassword999');
    await page.locator('select[formcontrolname=role]').selectOption('Farmer');
    await page.locator('form button[type=submit]').click();
    await expect(page.getByRole('alert')).toContainText(/invalid email or password/i);

    // Mismatched role rejected by backend (401)
    await page.locator('input[formcontrolname=password]').fill(initialPassword);
    await page.locator('select[formcontrolname=role]').selectOption('Owner');
    await page.locator('form button[type=submit]').click();
    await expect(page.getByRole('alert')).toContainText(/invalid credentials for the selected role/i);

    // 9. Valid Farmer login (200) -> change password (PUT /api/auth/password -> clears session & redirects)
    await page.locator('select[formcontrolname=role]').selectOption('Farmer');
    const farmerInit3 = waitForFarmerInit(page);
    await page.locator('form button[type=submit]').click();
    await expect(page).toHaveURL(/\/farmer$/);
    await expect(page.getByText('Refundable deposits held')).toBeVisible();
    await farmerInit3;
    await page.waitForLoadState('networkidle');

    await page.goto('/profile');
    await page.locator('#currentPassword').fill(initialPassword);
    await page.locator('#newPassword').fill(updatedPassword);
    await page.locator('#confirmPassword').fill(updatedPassword);
    await page.getByRole('button', { name: 'Change password' }).click();
    await expect(page).toHaveURL(/\/login\?reason=password-changed$/);
    await expect(page.getByRole('status')).toContainText(/Password changed successfully/i);
    expect(await page.evaluate(() => localStorage.getItem('aes_token'))).toBeNull();

    // Old password rejected, new password succeeds
    await page.locator('input[formcontrolname=email]').fill(farmerEmail);
    await page.locator('input[formcontrolname=password]').fill(initialPassword);
    await page.locator('select[formcontrolname=role]').selectOption('Farmer');
    await page.locator('form button[type=submit]').click();
    await expect(page.getByRole('alert')).toContainText(/invalid email or password/i);

    await page.locator('input[formcontrolname=password]').fill(updatedPassword);
    const farmerInit4 = waitForFarmerInit(page);
    await page.locator('form button[type=submit]').click();
    await expect(page).toHaveURL(/\/farmer$/);
    await expect(page.getByText('Refundable deposits held')).toBeVisible();
    await farmerInit4;
    await page.waitForLoadState('networkidle');
    await page.getByRole('button', { name: 'Logout' }).click();
    await expect(page).toHaveURL(/\/login$/);

    // 10. Owner registration (201), role guards, logout, and Owner login (200)
    await page.goto('/register');
    await page.locator('input[formcontrolname=name]').fill('Vikram Shinde');
    await page.locator('input[formcontrolname=email]').fill(ownerEmail);
    await page.locator('input[formcontrolname=password]').fill(initialPassword);
    await page.locator('select[formcontrolname=role]').selectOption('Owner');
    const ownerInit1 = waitForOwnerInit(page);
    await page.locator('form button[type=submit]').click();

    await expect(page).toHaveURL(/\/owner$/);
    await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();
    await expect(page.getByText('Equipment utilization')).toBeVisible();
    await ownerInit1;
    await page.waitForLoadState('networkidle');
    await page.goto('/farmer');
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('link', { name: /Tractors/i })).toBeVisible();
    await page.waitForLoadState('networkidle');
    await page.goto('/admin');
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('link', { name: /Tractors/i })).toBeVisible();
    await page.waitForLoadState('networkidle');
    const ownerInit2 = waitForOwnerInit(page);
    await page.goto('/owner');
    await expect(page).toHaveURL(/\/owner$/);
    await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();
    await expect(page.getByText('Equipment utilization')).toBeVisible();
    await ownerInit2;
    await page.waitForLoadState('networkidle');

    await page.getByRole('button', { name: 'Logout' }).click();
    await expect(page).toHaveURL(/\/login$/);

    await page.locator('input[formcontrolname=email]').fill(ownerEmail);
    await page.locator('input[formcontrolname=password]').fill(initialPassword);
    await page.locator('select[formcontrolname=role]').selectOption('Owner');
    const ownerInit3 = waitForOwnerInit(page);
    await page.locator('form button[type=submit]').click();
    await expect(page).toHaveURL(/\/owner$/);
    await expect(page.getByText('Equipment utilization')).toBeVisible();
    await ownerInit3;
    await page.waitForLoadState('networkidle');

    // 11. Expired JWT client check clears session and blocks protected route
    await page.evaluate(() => {
      const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).replace(/=/g, '');
      const payload = btoa(JSON.stringify({ sub: '99', exp: Math.floor(Date.now() / 1000) - 120 })).replace(/=/g, '');
      localStorage.setItem('aes_token', `${header}.${payload}.invalid`);
    });
    await page.goto('/owner');
    await expect(page).toHaveURL(/\/login$/);
    expect(await page.evaluate(() => localStorage.getItem('aes_token'))).toBeNull();

    // 12. Verify real HTTP requests & Bearer headers reached backend without CORS/runtime errors
    expect(pageErrors, 'Uncaught page errors').toEqual([]);
    expect(consoleErrors.filter(e => !e.includes('401 (Unauthorized)')), 'Unexpected console errors').toEqual([]);
    expect(failedRequests, 'Failed network requests').toEqual([]);

    expect(apiCalls.some(c => c.method === 'POST' && c.url.endsWith('/api/auth/register') && c.status === 201 && !c.hasAuthHeader)).toBe(true);
    expect(apiCalls.some(c => c.method === 'POST' && c.url.endsWith('/api/auth/login') && c.status === 200 && !c.hasAuthHeader)).toBe(true);
    expect(apiCalls.some(c => c.method === 'POST' && c.url.endsWith('/api/auth/login') && c.status === 401)).toBe(true);
    expect(apiCalls.some(c => c.method === 'GET' && c.url.endsWith('/api/auth/me') && c.status === 200 && c.hasAuthHeader)).toBe(true);
    expect(apiCalls.some(c => c.method === 'PUT' && c.url.endsWith('/api/auth/profile') && c.status === 200 && c.hasAuthHeader)).toBe(true);
    expect(apiCalls.some(c => c.method === 'PUT' && c.url.endsWith('/api/auth/password') && c.status === 200 && c.hasAuthHeader)).toBe(true);
    expect(apiCalls.some(c => c.method === 'POST' && c.url.endsWith('/api/auth/logout') && c.status === 200 && c.hasAuthHeader)).toBe(true);
  });
});
