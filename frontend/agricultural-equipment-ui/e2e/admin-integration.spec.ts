import { APIRequestContext, expect, test } from '@playwright/test';
import { API_BASE, attachMonitors, findCategoryIdByName, makeRunId } from './test-helpers';

interface AdminE2ECleanupState {
  ownerEmail: string | null;
  farmerEmail: string | null;
  password: string;
  adminEmail: string;
  adminPassword: string;
  createdBookingIds: number[];
  createdEquipmentIds: number[];
  createdCategories: Array<{ id: number; name: string; description: string; icon: string }>;
}

const cleanupByTestId = new Map<string, AdminE2ECleanupState>();

async function loginForCleanup(
  request: APIRequestContext,
  email: string,
  password: string,
  role: 'Owner' | 'Farmer' | 'Admin'
): Promise<string | null> {
  try {
    const res = await request.post(`${API_BASE}/api/auth/login`, {
      data: { email, password, role }
    });
    if (res.status() !== 200) return null;
    return ((await res.json()).data?.token as string | undefined) ?? null;
  } catch {
    return null;
  }
}

test.describe('Part C: Live Admin Workflow E2E Verification', () => {
  test.afterEach(async ({ request }, testInfo) => {
    const state = cleanupByTestId.get(testInfo.testId);
    if (!state) return;
    cleanupByTestId.delete(testInfo.testId);

    // 1. Best-effort cancel only bookings created by this test run (so equipment archive isn't blocked)
    if (state.farmerEmail && state.createdBookingIds.length > 0) {
      const farmerToken = await loginForCleanup(request, state.farmerEmail, state.password, 'Farmer');
      if (farmerToken) {
        for (const bookingId of state.createdBookingIds) {
          try {
            await request.post(`${API_BASE}/api/bookings/${bookingId}/cancel`, {
              headers: { Authorization: `Bearer ${farmerToken}` },
              data: { reason: 'E2E cleanup' }
            });
          } catch {
            // Best-effort cleanup; continue cleaning remaining test records.
          }
        }
      }
    }

    // 2. Best-effort archive only equipment created by this test run
    if (state.ownerEmail && state.createdEquipmentIds.length > 0) {
      const ownerToken = await loginForCleanup(request, state.ownerEmail, state.password, 'Owner');
      if (ownerToken) {
        for (const eqId of state.createdEquipmentIds) {
          try {
            await request.delete(`${API_BASE}/api/equipment/${eqId}`, {
              headers: { Authorization: `Bearer ${ownerToken}` }
            });
          } catch {
            // Best-effort cleanup; continue cleaning remaining test records.
          }
        }
      }
    }

    // 3. Best-effort deactivate any temporary category created by this test run
    if (state.adminEmail && state.adminPassword && state.createdCategories.length > 0) {
      const adminToken = await loginForCleanup(request, state.adminEmail, state.adminPassword, 'Admin');
      if (adminToken) {
        for (const cat of state.createdCategories) {
          try {
            await request.put(`${API_BASE}/api/categories/${cat.id}`, {
              headers: { Authorization: `Bearer ${adminToken}` },
              data: { name: cat.name, icon: cat.icon, description: cat.description, isActive: false }
            });
          } catch {
            // Best-effort cleanup.
          }
        }
      }
    }
  });

  test('verifies real Admin login, dashboard KPIs, equipment approve/reject + catalog exclusion, categories CRUD, dispute resolution, and analytics', async ({ page }, testInfo) => {
    test.setTimeout(120_000);
    const adminEmail = process.env['E2E_ADMIN_EMAIL']?.trim() ?? '';
    const adminPassword = process.env['E2E_ADMIN_PASSWORD'] ?? '';

    expect(
      adminEmail.length > 0 && adminPassword.length > 0,
      'E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD environment variables must be set for live Admin E2E verification.'
    ).toBe(true);

    const { consoleErrors, pageErrors, failedRequests } = attachMonitors(page);
    const runId = makeRunId(testInfo);
    const ownerEmail = `admin.e2e.owner.${runId}@example.com`;
    const farmerEmail = `admin.e2e.farmer.${runId}@example.com`;
    const password = 'Password@123';
    const eqApproveName = `Admin E2E Approve Tractor ${runId}`;
    const eqRejectName = `Admin E2E Reject Sprayer ${runId}`;
    const tempCatName = `E2E Temp Cat ${runId.slice(0, 8)}`;

    const cleanupState: AdminE2ECleanupState = {
      ownerEmail: null,
      farmerEmail: null,
      password,
      adminEmail,
      adminPassword,
      createdBookingIds: [],
      createdEquipmentIds: [],
      createdCategories: []
    };
    cleanupByTestId.set(testInfo.testId, cleanupState);

    try {
      // Setup disposable Owner & Farmer accounts and test data via API
      const regOwnerRes = await page.request.post(`${API_BASE}/api/auth/register`, {
        data: { fullName: 'Admin E2E Owner', email: ownerEmail, password, role: 'Owner', district: 'Guntur' }
      });
      expect(regOwnerRes.status()).toBe(201);
      cleanupState.ownerEmail = ownerEmail;
      const ownerToken = (await regOwnerRes.json()).data.token as string;

      const regFarmerRes = await page.request.post(`${API_BASE}/api/auth/register`, {
        data: { fullName: 'Admin E2E Farmer', email: farmerEmail, password, role: 'Farmer', district: 'Krishna' }
      });
      expect(regFarmerRes.status()).toBe(201);
      cleanupState.farmerEmail = farmerEmail;
      const farmerToken = (await regFarmerRes.json()).data.token as string;

      const catsRes = await page.request.get(`${API_BASE}/api/categories?activeOnly=true`);
      expect(catsRes.status()).toBe(200);
      const categories = (await catsRes.json()).data as Array<{ id: number; name: string }>;
      const tractorCategoryId = findCategoryIdByName(categories, 'Tractors');
      const sprayerCategoryId = findCategoryIdByName(categories, 'Sprayers');

      // Create 2 disposable equipment listings under their explicit matching categories
      const createEq = async (name: string, categoryId: number) => {
        const r = await page.request.post(`${API_BASE}/api/equipment`, {
          headers: { Authorization: `Bearer ${ownerToken}` },
          data: {
            name,
            categoryId,
            district: 'Guntur',
            baseRent: 1800,
            operatorFee: 400,
            deposit: 4000,
            description: `Disposable Admin E2E test equipment (${runId}).`
          }
        });
        expect(r.status()).toBe(201);
        const createdId = (await r.json()).data.id as number;
        cleanupState.createdEquipmentIds.push(createdId);
        return createdId;
      };

      const approveId = await createEq(eqApproveName, tractorCategoryId);
      const rejectId = await createEq(eqRejectName, sprayerCategoryId);

      // 1. Log in as real Admin via UI (/login)
      await page.goto('/login');
      await page.locator('input[formcontrolname=email]').fill(adminEmail);
      await page.locator('input[formcontrolname=password]').fill(adminPassword);
      await page.locator('select[formcontrolname=role]').selectOption('Admin');
      await page.locator('form button[type=submit]').click();
      await expect(page).toHaveURL(/\/admin$/);
      await expect(page.getByText('Total users', { exact: true })).toBeVisible();
      await page.waitForLoadState('networkidle');

      const adminToken = await page.evaluate(() => localStorage.getItem('aes_token'));
      expect(adminToken).toBeTruthy();

      // 2. Detail inspection as Admin on Pending equipment
      await page.goto(`/equipment/${approveId}`);
      await expect(page.getByRole('heading', { name: eqApproveName })).toBeVisible();
      await expect(page.getByText('Pending', { exact: true }).first()).toBeVisible();
      await page.goto('/admin');
      await expect(page.getByText('Total users', { exact: true })).toBeVisible();
      await page.waitForLoadState('networkidle');

      // 3. Pending equipment verification: approve one, reject one
      await page.getByRole('button', { name: 'Verifications' }).click();
      await page.getByRole('button', { name: 'Pending', exact: true }).click();
      await expect(page.getByText(eqApproveName)).toBeVisible();
      await expect(page.getByText(eqRejectName)).toBeVisible();

      const approveRow = page.getByRole('row').filter({ hasText: eqApproveName });
      await approveRow.locator('input').fill('Verified RC and safety check.');
      const approveReq = page.waitForResponse(r => r.url() === `${API_BASE}/api/equipment/${approveId}/verify`);
      const approveDashReq = page.waitForResponse(r => r.url().startsWith(`${API_BASE}/api/dashboards/admin`) && r.request().method() === 'GET');
      const approveCatReq = page.waitForResponse(r => r.url().includes('/api/categories?activeOnly=false') && r.request().method() === 'GET');
      await approveRow.getByRole('button', { name: 'Approve' }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Confirm approve' }).click();
      expect((await approveReq).status()).toBe(200);
      await Promise.all([approveDashReq, approveCatReq]);

      const rejectRow = page.getByRole('row').filter({ hasText: eqRejectName });
      await rejectRow.locator('input').fill('Missing safety guard photos.');
      const rejectReq = page.waitForResponse(r => r.url() === `${API_BASE}/api/equipment/${rejectId}/verify`);
      const rejectDashReq = page.waitForResponse(r => r.url().startsWith(`${API_BASE}/api/dashboards/admin`) && r.request().method() === 'GET');
      const rejectCatReq = page.waitForResponse(r => r.url().includes('/api/categories?activeOnly=false') && r.request().method() === 'GET');
      await rejectRow.getByRole('button', { name: 'Reject' }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Confirm reject' }).click();
      expect((await rejectReq).status()).toBe(200);
      await Promise.all([rejectDashReq, rejectCatReq]);
      await page.waitForLoadState('networkidle');

      // Reload and confirm verification status persisted
      await page.reload();
      await expect(page.getByText('Total users', { exact: true })).toBeVisible();
      await page.waitForLoadState('networkidle');
      await page.getByRole('button', { name: 'Verifications' }).click();
      await page.getByRole('button', { name: 'Approved', exact: true }).click();
      await expect(page.getByText(eqApproveName)).toBeVisible();
      await page.getByRole('button', { name: 'Rejected', exact: true }).click();
      await expect(page.getByText(eqRejectName)).toBeVisible();
      await page.waitForLoadState('networkidle');

      // Verify public catalog shows Approved listing and excludes Rejected listing (cards use cleanDisplayTitle)
      await page.goto(`/equipment?q=${encodeURIComponent(runId)}`);
      await page.waitForLoadState('networkidle');
      const approvedCard = page.getByRole('article').filter({ hasText: 'Admin E2E Approve Tractor' });
      await expect(approvedCard).toBeVisible();
      await expect(approvedCard.locator(`a[href="/equipment/${approveId}"]`)).toBeVisible();
      await expect(page.locator(`a[href="/equipment/${rejectId}"]`)).toHaveCount(0);

      // 4. Create a booking & dispute on approved listing, then resolve it via Admin UI
      const d = new Date(Date.now() + 25 * 86400_000).toISOString().slice(0, 10);
      const bookRes = await page.request.post(`${API_BASE}/api/bookings`, {
        headers: { Authorization: `Bearer ${farmerToken}` },
        data: { equipmentId: approveId, startDate: d, endDate: d, operator: false }
      });
      expect(bookRes.status()).toBe(201);
      const bookingId = (await bookRes.json()).data.id as number;
      cleanupState.createdBookingIds.push(bookingId);

      const dispRes = await page.request.post(`${API_BASE}/api/disputes`, {
        headers: { Authorization: `Bearer ${farmerToken}` },
        data: { bookingId, reason: `Late arrival dispute ${runId}`, evidenceUrls: ['https://example.com/e.png'] }
      });
      expect(dispRes.status()).toBe(201);
      const disputeId = (await dispRes.json()).data.id as number;

      await page.goto('/admin');
      await expect(page.getByText('Total users', { exact: true })).toBeVisible();
      await page.waitForLoadState('networkidle');

      // 5. Category listing + create + update (then deactivate temporary category)
      await page.getByRole('button', { name: 'Categories' }).click();
      await expect(page.getByText('Tractors').first()).toBeVisible();
      await page.getByPlaceholder('New category name').fill(tempCatName);
      await page.getByPlaceholder('Description (optional)').fill('Temporary E2E category');
      const createCatRes = page.waitForResponse(r => r.url() === `${API_BASE}/api/categories` && r.request().method() === 'POST');
      const createCatDashRes = page.waitForResponse(r => r.url().startsWith(`${API_BASE}/api/dashboards/admin`) && r.request().method() === 'GET');
      await page.getByRole('button', { name: 'Add category' }).click();
      const createdCatResp = await createCatRes;
      expect(createdCatResp.status()).toBe(201);
      const createdCatData = (await createdCatResp.json()).data as { id: number; name: string; icon: string; description: string | null };
      cleanupState.createdCategories.push({
        id: createdCatData.id,
        name: createdCatData.name,
        icon: createdCatData.icon,
        description: createdCatData.description ?? 'Temporary E2E category'
      });
      await createCatDashRes;
      const catCard = page.locator('.border.rounded').filter({ hasText: tempCatName });
      await expect(catCard).toBeVisible();
      await catCard.getByRole('button', { name: 'Edit' }).click();
      await page.locator('#catActive').uncheck();
      const updateCatRes = page.waitForResponse(r => r.url().includes('/api/categories/') && r.request().method() === 'PUT');
      const updateCatDashRes = page.waitForResponse(r => r.url().startsWith(`${API_BASE}/api/dashboards/admin`) && r.request().method() === 'GET');
      await page.getByRole('button', { name: 'Save' }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Confirm deactivate' }).click();
      expect((await updateCatRes).status()).toBe(200);
      await updateCatDashRes;
      cleanupState.createdCategories = cleanupState.createdCategories.filter(c => c.id !== createdCatData.id);
      await expect(catCard.getByText('Inactive')).toBeVisible();

      // 6. Dispute filtering & status update/resolution
      await page.getByRole('button', { name: 'Disputes' }).click();
      await page.getByRole('button', { name: 'Open', exact: true }).click();
      const dispRow = page.getByRole('row').filter({ hasText: `Late arrival dispute ${runId}` });
      await expect(dispRow).toBeVisible();
      await dispRow.getByLabel('Dispute status').selectOption('Resolved');
      await dispRow.getByPlaceholder('Resolution notes').fill('Resolved after reviewing delivery log.');
      const patchDispRes = page.waitForResponse(r => r.url() === `${API_BASE}/api/disputes/${disputeId}` && r.request().method() === 'PATCH');
      const patchDispDashRes = page.waitForResponse(r => r.url().startsWith(`${API_BASE}/api/dashboards/admin`) && r.request().method() === 'GET');
      await dispRow.getByRole('button', { name: 'Update' }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Confirm update' }).click();
      expect((await patchDispRes).status()).toBe(200);
      await patchDispDashRes;

      await page.getByRole('button', { name: 'Resolved', exact: true }).click();
      await expect(page.getByRole('row').filter({ hasText: `Late arrival dispute ${runId}` })).toBeVisible();
      await page.waitForLoadState('networkidle');

      // 7. Analytics tab
      await page.getByRole('button', { name: 'Analytics' }).click();
      await expect(page.getByText('District-wise utilization & revenue')).toBeVisible();
      await expect(page.getByText('Category listing breakdown')).toBeVisible();
      await page.waitForLoadState('networkidle');

      expect(pageErrors, 'Uncaught page errors').toEqual([]);
      expect(consoleErrors, 'Console errors').toEqual([]);
      expect(failedRequests, 'Failed network requests').toEqual([]);
    } finally {
      // Cancel disposable booking & archive disposable equipment even when assertions fail
      if (cleanupState.createdBookingIds.length > 0 && cleanupState.farmerEmail) {
        const fToken = await loginForCleanup(page.request, cleanupState.farmerEmail, password, 'Farmer');
        if (fToken) {
          for (const bId of cleanupState.createdBookingIds) {
            try {
              await page.request.post(`${API_BASE}/api/bookings/${bId}/cancel`, {
                headers: { Authorization: `Bearer ${fToken}` },
                data: { reason: 'E2E cleanup' }
              });
            } catch {
              // afterEach will retry cleanup if needed.
            }
          }
          cleanupState.createdBookingIds = [];
        }
      }
      if (cleanupState.createdEquipmentIds.length > 0 && cleanupState.ownerEmail) {
        const oToken = await loginForCleanup(page.request, cleanupState.ownerEmail, password, 'Owner');
        if (oToken) {
          const remaining: number[] = [];
          for (const eqId of cleanupState.createdEquipmentIds) {
            try {
              const delRes = await page.request.delete(`${API_BASE}/api/equipment/${eqId}`, {
                headers: { Authorization: `Bearer ${oToken}` }
              });
              if (delRes.status() !== 200) remaining.push(eqId);
            } catch {
              remaining.push(eqId);
            }
          }
          cleanupState.createdEquipmentIds = remaining;
        }
      }
    }
  });
});
