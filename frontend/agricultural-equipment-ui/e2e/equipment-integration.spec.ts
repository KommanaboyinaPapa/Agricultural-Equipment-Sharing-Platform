import { expect, test } from '@playwright/test';
import { API_BASE, attachMonitors, makeRunId, waitForFarmerInit, waitForOwnerInit } from './test-helpers';

test.describe('Phase 2: Equipment and Category Live API Integration', () => {
  test('verifies public catalog search/filters/sorting, Owner CRUD lifecycle, and Farmer/Owner role restrictions against live backend', async ({ page }, testInfo) => {
    test.setTimeout(90_000);
    const { consoleErrors, pageErrors, failedRequests, apiCalls } = attachMonitors(page);
    const runId = makeRunId(testInfo);
    const ownerEmail = `owner.phase2.${runId}@example.com`;
    const farmerEmail = `farmer.phase2.${runId}@example.com`;
    const password = 'Password@123';
    const createdName = `Solis Tractor ${runId}`;
    const updatedName = `Solis 5015 E ${runId}`;

    // 1. Public Home loads real categories & featured equipment from API
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Browse by category' })).toBeVisible();
    await expect(page.getByRole('link', { name: /Tractors/i })).toBeVisible();
    await page.waitForLoadState('networkidle');

    // Clicking category navigates to catalog and runs GET /api/equipment?category=Tractors
    const catCatalogRes = page.waitForResponse(r =>
      r.url().startsWith(`${API_BASE}/api/equipment`) && r.url().includes('category=Tractors')
    );
    await page.getByRole('link', { name: /Tractors/i }).click();
    expect((await catCatalogRes).status()).toBe(200);
    await expect(page).toHaveURL(/\/equipment\?category=Tractors/);

    // 2. Catalog filtering, price range validation, date availability validation, sorting
    const minPriceRes = page.waitForResponse(r =>
      r.url().startsWith(`${API_BASE}/api/equipment`) && r.url().includes('minPrice=500') && !r.url().includes('maxPrice=')
    );
    await page.locator('#catalogMinPrice').fill('500');
    expect((await minPriceRes).status()).toBe(200);
    await page.locator('#catalogMaxPrice').fill('100');
    await expect(page.getByRole('alert')).toContainText(/Max price must be greater than or equal to min price/i);

    const maxPriceRes = page.waitForResponse(r =>
      r.url().startsWith(`${API_BASE}/api/equipment`) && r.url().includes('minPrice=500') && r.url().includes('maxPrice=8000') && !r.url().includes('endDate=')
    );
    await page.locator('#catalogMaxPrice').fill('8000');
    expect((await maxPriceRes).status()).toBe(200);
    await page.locator('#catalogStartDate').fill('2027-03-01');
    await expect(page.getByRole('alert')).toContainText(/both start and end dates/i);

    const dateFilteredRes = page.waitForResponse(r =>
      r.url().startsWith(`${API_BASE}/api/equipment`) &&
      r.url().includes('minPrice=500') &&
      r.url().includes('maxPrice=8000') &&
      r.url().includes('startDate=2027-03-01') &&
      r.url().includes('endDate=2027-03-03')
    );
    await page.locator('#catalogEndDate').fill('2027-03-03');
    expect((await dateFilteredRes).status()).toBe(200);

    const filteredRes = page.waitForResponse(r =>
      r.url().startsWith(`${API_BASE}/api/equipment`) &&
      r.url().includes('minPrice=500') &&
      r.url().includes('maxPrice=8000') &&
      r.url().includes('startDate=2027-03-01') &&
      r.url().includes('endDate=2027-03-03') &&
      r.url().includes('sort=price_desc')
    );
    await page.getByLabel('Sort listings').selectOption('price_desc');
    expect((await filteredRes).status()).toBe(200);

    // Verify Catalog district selector has all 28 AP districts and sends district filter / resets properly
    const catalogDistrictOpts = await page.locator('#catalogDistrict option').allTextContents();
    expect(catalogDistrictOpts.slice(1).length).toBe(28);
    expect(catalogDistrictOpts).toContain('Markapuram');
    expect(catalogDistrictOpts).toContain('Polavaram');
    expect(catalogDistrictOpts).not.toContain('Nashik');
    expect(catalogDistrictOpts).not.toContain('Pune');
    expect(catalogDistrictOpts).not.toContain('Nagpur');

    const distFilterRes = page.waitForResponse(r =>
      r.url().startsWith(`${API_BASE}/api/equipment`) && r.url().includes('district=Polavaram')
    );
    await page.locator('#catalogDistrict').selectOption('Polavaram');
    expect((await distFilterRes).status()).toBe(200);

    const resetFilterRes = page.waitForResponse(r =>
      r.url().startsWith(`${API_BASE}/api/equipment`) && !r.url().includes('district=')
    );
    await page.getByRole('button', { name: 'Reset filters' }).click();
    expect((await resetFilterRes).status()).toBe(200);
    await expect(page.locator('#catalogDistrict')).toHaveValue('');

    // Nonexistent equipment returns 404 and displays missing alert cleanly
    const notFoundRes = page.waitForResponse(r => r.url() === `${API_BASE}/api/equipment/999999`);
    await page.goto('/equipment/999999');
    expect((await notFoundRes).status()).toBe(404);
    await expect(page.getByRole('alert')).toContainText(/not found/i);
    await page.waitForLoadState('networkidle');

    // 3. Register Owner and perform full Owner Equipment CRUD + Pause/Resume + Archive
    await page.goto('/register');
    await page.locator('input[formcontrolname=name]').fill('Suresh Patil');
    await page.locator('input[formcontrolname=email]').fill(ownerEmail);
    await page.locator('input[formcontrolname=password]').fill(password);
    await page.locator('select[formcontrolname=role]').selectOption('Owner');
    await page.locator('select[formcontrolname=district]').selectOption('Visakhapatnam');
    const ownerInit1 = waitForOwnerInit(page);
    await page.locator('form button[type=submit]').click();
    await expect(page).toHaveURL(/\/owner$/);
    await expect(page.getByText('Equipment utilization')).toBeVisible();
    await ownerInit1;
    await page.waitForLoadState('networkidle');

    await page.locator('.portal-nav-btn', { hasText: 'Equipment' }).click();
    await page.getByRole('button', { name: 'Add listing' }).click();
    await page.getByPlaceholder('Name').fill(createdName);
    await page.getByLabel('Equipment district').selectOption('Markapuram');
    await page.getByPlaceholder('Base rent').fill('2400');
    await page.getByPlaceholder('Operator fee').fill('500');
    await page.getByPlaceholder('Deposit').fill('7500');
    // Leave image URL blank to confirm no invented image URL is sent or broken <img> rendered
    await page.getByPlaceholder(/Description/i).fill('Reliable 50 HP orchard tractor for field work.');

    const createResPromise = page.waitForResponse(r => r.url() === `${API_BASE}/api/equipment` && r.request().method() === 'POST');
    const postCreateDashRefresh = page.waitForResponse(r => r.url() === `${API_BASE}/api/dashboards/owner` && r.request().method() === 'GET');
    await page.getByRole('button', { name: 'Save listing' }).click();
    const createRes = await createResPromise;
    expect(createRes.status()).toBe(201);
    expect((await postCreateDashRefresh).status()).toBe(200);
    const createdJson = await createRes.json();
    const createdId = createdJson.data.id as number;
    expect(createdJson.data.image).toBeNull();
    expect(createdJson.data.status).toBe('Pending');

    await expect(page.getByText(createdName)).toBeVisible();
    await expect(page.getByText(/Pending · Available/)).toBeVisible();
    await page.waitForLoadState('networkidle');

    // Owner CAN view own Pending listing via GET /api/equipment/{id} (with Bearer token), no broken <img>
    const ownerDetailRes = page.waitForResponse(r => r.url() === `${API_BASE}/api/equipment/${createdId}` && r.request().method() === 'GET');
    await page.goto(`/equipment/${createdId}`);
    expect((await ownerDetailRes).status()).toBe(200);
    await expect(page.getByRole('heading', { name: createdName })).toBeVisible();
    const brokenImages = await page.evaluate(() =>
      Array.from(document.querySelectorAll('img')).filter(img => !img.complete || img.naturalWidth === 0).length
    );
    expect(brokenImages).toBe(0);
    await page.waitForLoadState('networkidle');

    // Return to /owner to Edit, Pause, Resume, and check Admin endpoint 403 for Owner
    const ownerInitReturn = waitForOwnerInit(page);
    await page.goto('/owner');
    await ownerInitReturn;
    await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();
    await expect(page.getByText('Equipment utilization')).toBeVisible();
    await page.waitForLoadState('networkidle');
    await page.locator('.portal-nav-btn', { hasText: 'Equipment' }).click();
    await expect(page.getByText(createdName)).toBeVisible();

    const row = page.getByRole('row').filter({ hasText: createdName });
    await row.getByRole('button', { name: 'Edit' }).click();
    await page.getByPlaceholder('Name').fill(updatedName);
    await page.getByPlaceholder('Image URL (e.g. https://... or /images/...)').fill('/images/tractor.svg');
    const updateResPromise = page.waitForResponse(r => r.url() === `${API_BASE}/api/equipment/${createdId}` && r.request().method() === 'PUT');
    const postUpdateDashRefresh = page.waitForResponse(r => r.url() === `${API_BASE}/api/dashboards/owner` && r.request().method() === 'GET');
    await page.getByRole('button', { name: 'Save listing' }).click();
    expect((await updateResPromise).status()).toBe(200);
    expect((await postUpdateDashRefresh).status()).toBe(200);
    await expect(page.getByText(updatedName)).toBeVisible();
    await page.waitForLoadState('networkidle');

    // Pause and Resume
    const updatedRow = page.getByRole('row').filter({ hasText: updatedName });
    const pauseResPromise = page.waitForResponse(r => r.url() === `${API_BASE}/api/equipment/${createdId}/availability`);
    const postPauseDashRefresh = page.waitForResponse(r => r.url() === `${API_BASE}/api/dashboards/owner` && r.request().method() === 'GET');
    await updatedRow.getByRole('button', { name: 'Pause' }).click();
    expect((await pauseResPromise).status()).toBe(200);
    expect((await postPauseDashRefresh).status()).toBe(200);
    await expect(updatedRow.getByText(/Pending · Paused/)).toBeVisible();
    await page.waitForLoadState('networkidle');

    const resumeResPromise = page.waitForResponse(r => r.url() === `${API_BASE}/api/equipment/${createdId}/availability`);
    const postResumeDashRefresh = page.waitForResponse(r => r.url() === `${API_BASE}/api/dashboards/owner` && r.request().method() === 'GET');
    await updatedRow.getByRole('button', { name: 'Resume' }).click();
    expect((await resumeResPromise).status()).toBe(200);
    expect((await postResumeDashRefresh).status()).toBe(200);
    await expect(updatedRow.getByText(/Pending · Available/)).toBeVisible();
    await page.waitForLoadState('networkidle');

    // Owner cannot call Admin endpoints (backend enforces 403 Forbidden)
    const ownerToken = await page.evaluate(() => localStorage.getItem('aes_token'));
    const ownerAdminCheck = await page.request.get(`${API_BASE}/api/equipment/admin`, {
      headers: { Authorization: `Bearer ${ownerToken}` }
    });
    expect(ownerAdminCheck.status()).toBe(403);
    const ownerVerifyCheck = await page.request.patch(`${API_BASE}/api/equipment/${createdId}/verify`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
      data: { status: 'Approved', notes: 'Self-approve attempt' }
    });
    expect(ownerVerifyCheck.status()).toBe(403);

    // Owner reloads page and confirms real backend persistence before Archive
    const ownerInit2 = waitForOwnerInit(page);
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();
    await expect(page.getByText('Equipment utilization')).toBeVisible();
    await ownerInit2;
    await page.waitForLoadState('networkidle');
    await page.locator('.portal-nav-btn', { hasText: 'Equipment' }).click();
    await expect(page.getByText(updatedName)).toBeVisible();

    // Archive via DELETE /api/equipment/{id}
    const rowAfterReload = page.getByRole('row').filter({ hasText: updatedName });
    const archiveResPromise = page.waitForResponse(r => r.url() === `${API_BASE}/api/equipment/${createdId}` && r.request().method() === 'DELETE');
    const postArchiveDashRefresh = page.waitForResponse(r => r.url() === `${API_BASE}/api/dashboards/owner` && r.request().method() === 'GET');
    await rowAfterReload.getByRole('button', { name: 'Archive' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Confirm archive' }).click();
    expect((await archiveResPromise).status()).toBe(200);
    expect((await postArchiveDashRefresh).status()).toBe(200);
    await expect(rowAfterReload.getByText(/Archived · Paused/)).toBeVisible();
    await expect(rowAfterReload.getByText('Read-only')).toBeVisible();
    await expect(rowAfterReload.getByRole('button', { name: 'Edit' })).toHaveCount(0);
    await page.waitForLoadState('networkidle');

    // Logout Owner
    await page.getByRole('button', { name: 'Logout' }).click();
    await expect(page).toHaveURL(/\/login$/);

    // 4. Register Farmer and verify Farmer cannot access Owner or Admin UI or APIs
    await page.goto('/register');
    await page.locator('input[formcontrolname=name]').fill('Ravi Kumar');
    await page.locator('input[formcontrolname=email]').fill(farmerEmail);
    await page.locator('input[formcontrolname=password]').fill(password);
    await page.locator('select[formcontrolname=role]').selectOption('Farmer');
    const farmerInit1 = waitForFarmerInit(page);
    await page.locator('form button[type=submit]').click();
    await expect(page).toHaveURL(/\/farmer$/);
    await expect(page.getByText('Refundable deposits held')).toBeVisible();
    await farmerInit1;
    await page.waitForLoadState('networkidle');

    // Guard blocks Farmer from /owner and /admin
    await page.goto('/owner');
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('link', { name: /Tractors/i })).toBeVisible();
    await page.waitForLoadState('networkidle');
    await page.goto('/admin');
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('link', { name: /Tractors/i })).toBeVisible();
    await page.waitForLoadState('networkidle');

    // Farmer token rejected (403) by Owner and Admin endpoints
    const farmerToken = await page.evaluate(() => localStorage.getItem('aes_token'));
    const farmerMineRes = await page.request.get(`${API_BASE}/api/equipment/mine`, {
      headers: { Authorization: `Bearer ${farmerToken}` }
    });
    expect(farmerMineRes.status()).toBe(403);
    const farmerCreateRes = await page.request.post(`${API_BASE}/api/equipment`, {
      headers: { Authorization: `Bearer ${farmerToken}` },
      data: {
        name: 'Unauthorized Listing',
        categoryId: 1,
        district: 'Guntur',
        baseRent: 1000,
        operatorFee: 100,
        deposit: 1000,
        description: 'Should fail'
      }
    });
    expect(farmerCreateRes.status()).toBe(403);
    const farmerVerifyRes = await page.request.patch(`${API_BASE}/api/equipment/${createdId}/verify`, {
      headers: { Authorization: `Bearer ${farmerToken}` },
      data: { status: 'Approved' }
    });
    expect(farmerVerifyRes.status()).toBe(403);
    const farmerCatRes = await page.request.post(`${API_BASE}/api/categories`, {
      headers: { Authorization: `Bearer ${farmerToken}` },
      data: { name: 'ForbiddenCat' }
    });
    expect(farmerCatRes.status()).toBe(403);

    // Farmer cannot view archived/unapproved listing via GET /api/equipment/{id} (404)
    const farmerHiddenRes = page.waitForResponse(r => r.url() === `${API_BASE}/api/equipment/${createdId}`);
    await page.goto(`/equipment/${createdId}`);
    expect((await farmerHiddenRes).status()).toBe(404);

    // Assert zero unexpected errors & verify real backend calls
    expect(pageErrors, 'Uncaught page errors').toEqual([]);
    expect(consoleErrors.filter(e => !e.includes('404 (Not Found)')), 'Unexpected console errors').toEqual([]);
    expect(failedRequests, 'Failed network requests').toEqual([]);

    expect(apiCalls.some(c => c.method === 'GET' && c.url.includes('/api/categories') && c.status === 200)).toBe(true);
    expect(apiCalls.some(c => c.method === 'GET' && c.url.includes('/api/equipment?') && c.status === 200)).toBe(true);
    expect(apiCalls.some(c => c.method === 'GET' && c.url.endsWith(`/api/equipment/${createdId}/reviews`) && c.status === 200)).toBe(true);
    expect(apiCalls.some(c => c.method === 'GET' && c.url.endsWith('/api/equipment/mine') && c.status === 200 && c.hasAuthHeader)).toBe(true);
    expect(apiCalls.some(c => c.method === 'POST' && c.url.endsWith('/api/equipment') && c.status === 201 && c.hasAuthHeader)).toBe(true);
    expect(apiCalls.some(c => c.method === 'PUT' && c.url.endsWith(`/api/equipment/${createdId}`) && c.status === 200 && c.hasAuthHeader)).toBe(true);
    expect(apiCalls.some(c => c.method === 'PATCH' && c.url.endsWith(`/api/equipment/${createdId}/availability`) && c.status === 200 && c.hasAuthHeader)).toBe(true);
    expect(apiCalls.some(c => c.method === 'DELETE' && c.url.endsWith(`/api/equipment/${createdId}`) && c.status === 200 && c.hasAuthHeader)).toBe(true);
  });
});
