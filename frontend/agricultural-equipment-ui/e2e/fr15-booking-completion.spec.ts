import { APIRequestContext, Locator, expect, test } from '@playwright/test';
import { API_BASE, attachMonitors, findCategoryIdByName, makeRunId, waitForFarmerInit, waitForOwnerInit } from './test-helpers';

interface Fr15CleanupState {
  ownerEmail: string | null;
  farmerEmail: string | null;
  password: string;
  createdBookingIds: number[];
  createdEquipmentIds: number[];
}

const fr15CleanupByTestId = new Map<string, Fr15CleanupState>();

async function loginTokenForFr15Cleanup(
  request: APIRequestContext,
  email: string,
  password: string,
  role: 'Owner' | 'Farmer'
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

test.describe('Part D: Live FR-15 Automatic Booking Completion E2E', () => {
  test.afterEach(async ({ request }, testInfo) => {
    const state = fr15CleanupByTestId.get(testInfo.testId);
    if (!state) return;
    fr15CleanupByTestId.delete(testInfo.testId);

    // 1. Best-effort cancel any still-cancellable bookings created in this run
    if (state.farmerEmail && state.createdBookingIds.length > 0) {
      const fToken = await loginTokenForFr15Cleanup(request, state.farmerEmail, state.password, 'Farmer');
      if (fToken) {
        for (const bookingId of state.createdBookingIds) {
          try {
            await request.post(`${API_BASE}/api/bookings/${bookingId}/cancel`, {
              headers: { Authorization: `Bearer ${fToken}` },
              data: { reason: 'E2E cleanup' }
            });
          } catch {
            // Already completed/cancelled or best-effort cleanup.
          }
        }
      }
    }

    // 2. Best-effort archive only equipment created by this test run
    if (state.ownerEmail && state.createdEquipmentIds.length > 0) {
      const oToken = await loginTokenForFr15Cleanup(request, state.ownerEmail, state.password, 'Owner');
      if (oToken) {
        for (const eqId of state.createdEquipmentIds) {
          try {
            await request.delete(`${API_BASE}/api/equipment/${eqId}`, {
              headers: { Authorization: `Bearer ${oToken}` }
            });
          } catch {
            // Continue archiving remaining disposable listings.
          }
        }
      }
    }
  });

  test('verifies Sequence A & Sequence B auto-completion, deposit-settlement gating, zero manual bypass, review unlock, and live dashboards', async ({ page }, testInfo) => {
    test.setTimeout(150_000);
    const adminEmail = process.env['E2E_ADMIN_EMAIL']?.trim() ?? '';
    const adminPassword = process.env['E2E_ADMIN_PASSWORD'] ?? '';

    expect(
      adminEmail.length > 0 && adminPassword.length > 0,
      'E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD environment variables must be set for FR-15 live workflow verification.'
    ).toBe(true);

    const { consoleErrors, pageErrors, failedRequests } = attachMonitors(page);
    const runId = makeRunId(testInfo);
    const ownerEmail = `fr15.e2e.owner.${runId}@example.com`;
    const farmerEmail = `fr15.e2e.farmer.${runId}@example.com`;
    const password = 'Password@123';

    const cleanupState: Fr15CleanupState = {
      ownerEmail: null,
      farmerEmail: null,
      password,
      createdBookingIds: [],
      createdEquipmentIds: []
    };
    fr15CleanupByTestId.set(testInfo.testId, cleanupState);

    try {
      // Login Admin once via API solely to approve disposable test equipment via real verification workflow
      const adminLoginRes = await page.request.post(`${API_BASE}/api/auth/login`, {
        data: { email: adminEmail, password: adminPassword, role: 'Admin' }
      });
      expect(adminLoginRes.status()).toBe(200);
      const adminToken = (await adminLoginRes.json()).data.token as string;

      const ownerReg = await page.request.post(`${API_BASE}/api/auth/register`, {
        data: { fullName: 'FR15 Owner', email: ownerEmail, password, role: 'Owner', district: 'Guntur' }
      });
      expect(ownerReg.status()).toBe(201);
      cleanupState.ownerEmail = ownerEmail;
      let ownerToken = (await ownerReg.json()).data.token as string;

      const farmerReg = await page.request.post(`${API_BASE}/api/auth/register`, {
        data: { fullName: 'FR15 Farmer', email: farmerEmail, password, role: 'Farmer', district: 'Krishna' }
      });
      expect(farmerReg.status()).toBe(201);
      cleanupState.farmerEmail = farmerEmail;
      let farmerToken = (await farmerReg.json()).data.token as string;

      const loginApiToken = async (email: string, role: 'Owner' | 'Farmer') => {
        const loginRes = await page.request.post(`${API_BASE}/api/auth/login`, {
          data: { email, password, role }
        });
        expect(loginRes.status()).toBe(200);
        return (await loginRes.json()).data.token as string;
      };

      const catsRes = await page.request.get(`${API_BASE}/api/categories?activeOnly=true`);
      expect(catsRes.status()).toBe(200);
      const categories = (await catsRes.json()).data as Array<{ id: number; name: string }>;
      const tractorCategoryId = findCategoryIdByName(categories, 'Tractors');
      const tillerCategoryId = findCategoryIdByName(categories, 'Tillers');

      const createAndApprove = async (name: string, categoryId: number, deposit: number) => {
        const createRes = await page.request.post(`${API_BASE}/api/equipment`, {
          headers: { Authorization: `Bearer ${ownerToken}` },
          data: {
            name,
            categoryId,
            district: 'Guntur',
            baseRent: 2000,
            operatorFee: 0,
            deposit,
            description: `FR-15 live test equipment (${runId}).`
          }
        });
        expect(createRes.status()).toBe(201);
        const id = (await createRes.json()).data.id as number;
        cleanupState.createdEquipmentIds.push(id);
        const verifyRes = await page.request.patch(`${API_BASE}/api/equipment/${id}/verify`, {
          headers: { Authorization: `Bearer ${adminToken}` },
          data: { status: 'Approved', notes: 'Approved for FR-15 E2E' }
        });
        expect(verifyRes.status()).toBe(200);
        return id;
      };

      const depEqName = `FR15 Deposit Tractor ${runId}`;
      const noDepEqName = `FR15 ZeroDep Tiller ${runId}`;
      const zeroBalEqName = `FR15 ZeroBalance Tiller ${runId}`;

      const depEqId = await createAndApprove(depEqName, tractorCategoryId, 5000);
      const noDepEqId = await createAndApprove(noDepEqName, tillerCategoryId, 0);
      const zeroBalEqId = await createAndApprove(zeroBalEqName, tillerCategoryId, 0);

      const dSeqA = new Date(Date.now() + 30 * 86400_000).toISOString().slice(0, 10);
      const dSeqB = new Date(Date.now() + 35 * 86400_000).toISOString().slice(0, 10);
      const dZero = new Date(Date.now() + 40 * 86400_000).toISOString().slice(0, 10);

      // --- PART 1 (UI + API): Sequence A on Deposit-backed equipment: Return -> Pay (stays Returned) -> Settle Deposit -> Completed ---
      await page.goto('/login');
      await page.locator('input[formcontrolname=email]').fill(farmerEmail);
      await page.locator('input[formcontrolname=password]').fill(password);
      await page.locator('select[formcontrolname=role]').selectOption('Farmer');
      const farmerInit1 = waitForFarmerInit(page);
      await page.locator('form button[type=submit]').click();
      await expect(page).toHaveURL(/\/farmer$/);
      await farmerInit1;
      await page.waitForLoadState('networkidle');

      await page.goto(`/equipment/${depEqId}`);
      await expect(page.getByRole('heading', { name: depEqName })).toBeVisible();
      await page.locator('#bookingStartDate').fill(dSeqA);
      await page.locator('#bookingEndDate').fill(dSeqA);
      const createBookRes = page.waitForResponse(r => r.url() === `${API_BASE}/api/bookings` && r.request().method() === 'POST');
      await page.getByRole('button', { name: 'Request booking' }).click();
      expect((await createBookRes).status()).toBe(201);
      await expect(page.getByRole('alert')).toContainText(/Booking request #\d+/i);
      const seqABookingId = Number(((await page.getByRole('alert').textContent())?.match(/#(\d+)/))?.[1]);
      expect(seqABookingId).toBeGreaterThan(0);
      cleanupState.createdBookingIds.push(seqABookingId);

      // Also create Sequence B booking (deposit = 0) & ZeroBalance booking via API for Farmer
      const seqBRes = await page.request.post(`${API_BASE}/api/bookings`, {
        headers: { Authorization: `Bearer ${farmerToken}` },
        data: { equipmentId: noDepEqId, startDate: dSeqB, endDate: dSeqB, operator: false }
      });
      expect(seqBRes.status()).toBe(201);
      const seqBBookingId = (await seqBRes.json()).data.id as number;
      cleanupState.createdBookingIds.push(seqBBookingId);

      const zeroRes = await page.request.post(`${API_BASE}/api/bookings`, {
        headers: { Authorization: `Bearer ${farmerToken}` },
        data: { equipmentId: zeroBalEqId, startDate: dZero, endDate: dZero, operator: false }
      });
      expect(zeroRes.status()).toBe(201);
      const zeroBookingId = (await zeroRes.json()).data.id as number;
      cleanupState.createdBookingIds.push(zeroBookingId);

      // Owner logs in via UI to drive Sequence A return & confirm NO manual Complete button
      await page.goto('/farmer');
      await page.waitForLoadState('networkidle');
      await page.getByRole('button', { name: 'Logout' }).click();
      await expect(page).toHaveURL(/\/login$/);

      await page.locator('input[formcontrolname=email]').fill(ownerEmail);
      await page.locator('input[formcontrolname=password]').fill(password);
      await page.locator('select[formcontrolname=role]').selectOption('Owner');
      const ownerInit1 = waitForOwnerInit(page);
      await page.locator('form button[type=submit]').click();
      await expect(page).toHaveURL(/\/owner$/);
      await ownerInit1;
      await page.waitForLoadState('networkidle');

      // Approve & Handover Sequence B + ZeroBalance via API cleanly so we can test both sequences
      const approveAndHandover = async (bookingId: number) => {
        expect((await page.request.post(`${API_BASE}/api/bookings/${bookingId}/approve`, {
          headers: { Authorization: `Bearer ${ownerToken}` }
        })).status()).toBe(200);
        expect((await page.request.post(`${API_BASE}/api/bookings/${bookingId}/handover`, {
          headers: { Authorization: `Bearer ${ownerToken}` },
          data: { meterReading: 100, condition: 'Good' }
        })).status()).toBe(201);
      };
      await approveAndHandover(seqBBookingId);
      await approveAndHandover(zeroBookingId);

      // Owner processes Sequence A in UI: Approve -> Handover -> Return inspection
      await page.locator('.portal-nav-btn', { hasText: 'Bookings' }).click();
      const rowA = page.getByRole('row').filter({ hasText: `#${seqABookingId}` });
      await expect(rowA).toBeVisible();
      await rowA.getByRole('button', { name: 'Approve' }).click();
      await expect(rowA.locator('.timeline-step.current')).toContainText('Approved');

      await rowA.getByRole('button', { name: 'Handover' }).click();
      await page.locator('.card .card').filter({ hasText: 'Handover inspection' }).locator('input[type="number"]').first().fill('50');
      await page.getByRole('button', { name: 'Complete handover' }).click();
      await expect(rowA.locator('.timeline-step.current')).toContainText('In use');

      await rowA.getByRole('button', { name: 'Return inspection' }).click();
      await page.locator('.card .card').filter({ hasText: 'Return inspection' }).locator('input[type="number"]').first().fill('70');
      await page.getByPlaceholder('Late fee').fill('300');
      await page.getByRole('button', { name: 'Save return inspection' }).click();
      await expect(rowA.locator('.timeline-step.current')).toContainText('Returned');
      await expect(rowA.getByText('Awaiting settlement')).toBeVisible();
      await expect(rowA.getByRole('button', { name: 'Complete' })).toHaveCount(0);
      await page.waitForLoadState('networkidle');

      // Manual API completion before payment/settlement is blocked (409 Conflict)
      expect((await page.request.post(`${API_BASE}/api/bookings/${seqABookingId}/complete`, {
        headers: { Authorization: `Bearer ${ownerToken}` }
      })).status()).toBe(409);

      // Farmer pays Sequence A (Returned -> stays Returned because deposit=5000 is still held!) AND Sequence B while InUse
      await page.getByRole('button', { name: 'Logout' }).click();
      await expect(page).toHaveURL(/\/login$/);
      await page.locator('input[formcontrolname=email]').fill(farmerEmail);
      await page.locator('input[formcontrolname=password]').fill(password);
      await page.locator('select[formcontrolname=role]').selectOption('Farmer');
      const farmerInit2 = waitForFarmerInit(page);
      await page.locator('form button[type=submit]').click();
      await expect(page).toHaveURL(/\/farmer$/);
      await farmerInit2;
      await page.waitForLoadState('networkidle');
      farmerToken = (await page.evaluate(() => localStorage.getItem('aes_token'))) ?? '';
      expect(farmerToken).toBeTruthy();

      const selectBookingOption = async (select: Locator, bookingId: number) => {
        const option = select.locator('option').filter({ hasText: new RegExp(`^\\s*#${bookingId}\\b`) }).first();
        await expect(option).toBeAttached();
        const optionText = await option.textContent();
        await select.selectOption({ label: (optionText ?? '').trim() });
      };

      // Sequence B: pay while InUse via UI -> confirm status stays InUse (not Completed)
      await page.locator('.portal-nav-btn', { hasText: 'Payments' }).click();
      await selectBookingOption(page.locator('#paymentBookingSelect'), seqBBookingId);
      await page.getByRole('button', { name: 'Pay (Mock)' }).click();
      await expect(page.locator('.alert[role="status"]')).toContainText(/Mock payment recorded/i);

      const checkSeqBAfterPay = await page.request.get(`${API_BASE}/api/bookings/${seqBBookingId}`, {
        headers: { Authorization: `Bearer ${farmerToken}` }
      });
      expect(checkSeqBAfterPay.status()).toBe(200);
      expect((await checkSeqBAfterPay.json()).data.status).toBe('InUse');

      // Sequence A: pay while Returned -> stays Returned while Rs.5000 deposit is held
      await selectBookingOption(page.locator('#paymentBookingSelect'), seqABookingId);
      await page.getByRole('button', { name: 'Pay (Mock)' }).click();
      await expect(page.locator('.alert[role="status"]')).toContainText(/Mock payment recorded/i);

      const checkSeqAAfterPay = await page.request.get(`${API_BASE}/api/bookings/${seqABookingId}`, {
        headers: { Authorization: `Bearer ${farmerToken}` }
      });
      expect(checkSeqAAfterPay.status()).toBe(200);
      expect((await checkSeqAAfterPay.json()).data.status).toBe('Returned');
      ownerToken = await loginApiToken(ownerEmail, 'Owner');
      expect((await page.request.post(`${API_BASE}/api/bookings/${seqABookingId}/complete`, {
        headers: { Authorization: `Bearer ${ownerToken}` }
      })).status()).toBe(409);
      await page.waitForLoadState('networkidle');

      // Owner logs back in to settle deposit & complete returns
      await page.getByRole('button', { name: 'Logout' }).click();
      await expect(page).toHaveURL(/\/login$/);
      await page.locator('input[formcontrolname=email]').fill(ownerEmail);
      await page.locator('input[formcontrolname=password]').fill(password);
      await page.locator('select[formcontrolname=role]').selectOption('Owner');
      const ownerInit2 = waitForOwnerInit(page);
      await page.locator('form button[type=submit]').click();
      await expect(page).toHaveURL(/\/owner$/);
      await ownerInit2;
      await page.waitForLoadState('networkidle');
      ownerToken = (await page.evaluate(() => localStorage.getItem('aes_token'))) ?? '';
      expect(ownerToken).toBeTruthy();

      await page.locator('.portal-nav-btn', { hasText: 'Bookings' }).click();

      const rowA2 = page.getByRole('row').filter({ hasText: `#${seqABookingId}` });
      await rowA2.getByRole('button', { name: 'Settle deposit' }).click();
      await page.getByPlaceholder('Auto-calculate if empty').fill('300');
      await page.getByPlaceholder('Reason or refund note').fill('Deduct late fee');
      await page.locator('.card .card').filter({ hasText: 'Mock Deposit Settlement' }).getByRole('button', { name: 'Settle deposit' }).click();
      await expect(page.locator('.alert[role="status"]')).toContainText(new RegExp(`Booking #${seqABookingId} is now Completed`));
      await expect(rowA2.locator('.timeline-step.current')).toContainText('Completed');

      const rowB = page.getByRole('row').filter({ hasText: `#${seqBBookingId}` });
      await rowB.getByRole('button', { name: 'Return inspection' }).click();
      await page.locator('.card .card').filter({ hasText: 'Return inspection' }).locator('input[type="number"]').first().fill('125');
      await page.getByRole('button', { name: 'Save return inspection' }).click();
      await expect(page.locator('.alert[role="status"]')).toContainText(/automatically completed/i);
      await expect(rowB.locator('.timeline-step.current')).toContainText('Completed');

      const rowZ = page.getByRole('row').filter({ hasText: `#${zeroBookingId}` });
      await rowZ.getByRole('button', { name: 'Return inspection' }).click();
      await page.locator('.card .card').filter({ hasText: 'Return inspection' }).locator('input[type="number"]').first().fill('110');
      await page.getByPlaceholder('Adjustment (+/-)').fill('-2000');
      await page.getByPlaceholder('Adjustment details').fill('Full waiver');
      await page.getByRole('button', { name: 'Save return inspection' }).click();
      await expect(page.locator('.alert[role="status"]')).toContainText(/automatically completed/i);
      await expect(rowZ.locator('.timeline-step.current')).toContainText('Completed');
      await page.waitForLoadState('networkidle');

      // Verify single Completed history entry & idempotent manual complete
      for (const id of [seqABookingId, seqBBookingId, zeroBookingId]) {
        const bRes = await page.request.get(`${API_BASE}/api/bookings/${id}`, {
          headers: { Authorization: `Bearer ${ownerToken}` }
        });
        const bData = (await bRes.json()).data;
        expect(bData.status).toBe('Completed');
        expect(bData.history.filter((h: { toStatus: string }) => h.toStatus === 'Completed')).toHaveLength(1);

        const idemComplete = await page.request.post(`${API_BASE}/api/bookings/${id}/complete`, {
          headers: { Authorization: `Bearer ${ownerToken}` }
        });
        expect(idemComplete.status()).toBe(200);
        expect((await idemComplete.json()).data.history.filter((h: { toStatus: string }) => h.toStatus === 'Completed')).toHaveLength(1);
      }

      // Farmer submits review for auto-completed Sequence A booking -> equipment rating updates!
      await page.getByRole('button', { name: 'Logout' }).click();
      await expect(page).toHaveURL(/\/login$/);
      await page.locator('input[formcontrolname=email]').fill(farmerEmail);
      await page.locator('input[formcontrolname=password]').fill(password);
      await page.locator('select[formcontrolname=role]').selectOption('Farmer');
      const farmerInit3 = waitForFarmerInit(page);
      await page.locator('form button[type=submit]').click();
      await expect(page).toHaveURL(/\/farmer$/);
      await farmerInit3;
      await page.waitForLoadState('networkidle');
      farmerToken = (await page.evaluate(() => localStorage.getItem('aes_token'))) ?? '';
      expect(farmerToken).toBeTruthy();

      await page.locator('.portal-nav-btn', { hasText: 'Reviews & disputes' }).click();
      const reviewCard = page.locator('.card').filter({ hasText: 'Leave a review' });
      await selectBookingOption(reviewCard.locator('select').first(), seqABookingId);
      await reviewCard.getByPlaceholder('Your review (at least 3 characters)').fill('Smooth tractor handover and auto-completed settlement.');
      const revPost = page.waitForResponse(r => r.url() === `${API_BASE}/api/reviews` && r.request().method() === 'POST');
      await reviewCard.getByRole('button', { name: 'Submit review' }).click();
      expect((await revPost).status()).toBe(201);
      await page.waitForLoadState('networkidle');

      // Confirm equipment rating updated via API
      const ratedEq = await page.request.get(`${API_BASE}/api/equipment/${depEqId}`);
      expect((await ratedEq.json()).data.rating).toBe(5);

      // Verify Farmer & Owner dashboard stats reflect 3 completed bookings
      const farmerDash = await page.request.get(`${API_BASE}/api/dashboards/farmer`, {
        headers: { Authorization: `Bearer ${farmerToken}` }
      });
      expect(farmerDash.status()).toBe(200);
      expect((await farmerDash.json()).data.completedBookings).toBe(3);

      ownerToken = await loginApiToken(ownerEmail, 'Owner');
      const ownerDash = await page.request.get(`${API_BASE}/api/dashboards/owner`, {
        headers: { Authorization: `Bearer ${ownerToken}` }
      });
      expect(ownerDash.status()).toBe(200);
      const ownerDashData = (await ownerDash.json()).data;
      expect(ownerDashData.completedRentals).toBe(3);
      expect(ownerDashData.pendingSettlements).toBe(0);

      expect(pageErrors, 'Uncaught page errors').toEqual([]);
      expect(consoleErrors.filter(e => !e.includes('409 (Conflict)')), 'Unexpected console errors').toEqual([]);
      expect(failedRequests, 'Failed network requests').toEqual([]);
    } finally {
      if (cleanupState.createdBookingIds.length > 0 && cleanupState.farmerEmail) {
        const fToken = await loginTokenForFr15Cleanup(page.request, cleanupState.farmerEmail, password, 'Farmer');
        if (fToken) {
          for (const bId of cleanupState.createdBookingIds) {
            try {
              await page.request.post(`${API_BASE}/api/bookings/${bId}/cancel`, {
                headers: { Authorization: `Bearer ${fToken}` },
                data: { reason: 'E2E cleanup' }
              });
            } catch {
              // afterEach handles remaining cleanup best-effort.
            }
          }
          cleanupState.createdBookingIds = [];
        }
      }
      if (cleanupState.createdEquipmentIds.length > 0 && cleanupState.ownerEmail) {
        const oToken = await loginTokenForFr15Cleanup(page.request, cleanupState.ownerEmail, password, 'Owner');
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
