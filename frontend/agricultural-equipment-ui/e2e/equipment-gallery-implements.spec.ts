import { expect, test } from '@playwright/test';
import { API_BASE, attachMonitors, makeRunId, waitForOwnerInit } from './test-helpers';

test.describe('Phase 4 Extension (FR-04): Multi-Image Gallery & Compatible Implements', () => {
  test('allows Owner to attach multiple gallery photos and compatible implements and manage primary/order/removal against live backend', async ({ page }, testInfo) => {
    test.setTimeout(90_000);
    const { consoleErrors, pageErrors, failedRequests } = attachMonitors(page);
    const runId = makeRunId(testInfo);
    const ownerEmail = `owner.gallery.${runId}@example.com`;
    const password = 'Password@123';
    const eqName = `Gallery Swaraj ${runId}`;

    await page.goto('/register');
    await page.locator('input[formcontrolname=name]').fill('Gallery Owner');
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
    await page.locator('#ownerBaseRent').fill('2300');
    await page.locator('#ownerOperatorFee').fill('500');
    await page.locator('#ownerDeposit').fill('6000');
    await page.getByPlaceholder(/Description/i).fill('Tractor with gallery images and compatible implements.');

    // Upload two real valid 1x1 PNG images via #ownerGalleryFile -> served at /uploads/equipment/ with 0 console 404s
    const validPngBuffer = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
      'base64'
    );

    const up1Res = page.waitForResponse(r => r.url() === `${API_BASE}/api/equipment/upload-image` && r.request().method() === 'POST');
    await page.locator('#ownerGalleryFile').setInputFiles({ name: 'gallery-one.png', mimeType: 'image/png', buffer: validPngBuffer });
    expect((await up1Res).status()).toBe(201);

    const up2Res = page.waitForResponse(r => r.url() === `${API_BASE}/api/equipment/upload-image` && r.request().method() === 'POST');
    await page.locator('#ownerGalleryFile').setInputFiles({ name: 'gallery-two.png', mimeType: 'image/png', buffer: validPngBuffer });
    expect((await up2Res).status()).toBe(201);
    await expect(page.getByText('Primary', { exact: true })).toBeVisible();

    // Add compatible implement
    await page.locator('#implNameInput').fill('7-ft Rotavator');
    await page.locator('#implTypeInput').fill('Tillage');
    await page.locator('#implSpecInput').fill('48 blades heavy');
    await page.getByRole('button', { name: 'Add implement' }).click();
    await expect(page.getByText('7-ft Rotavator')).toBeVisible();

    const createReq = page.waitForResponse(r => r.url() === `${API_BASE}/api/equipment` && r.request().method() === 'POST');
    await page.getByRole('button', { name: 'Save listing' }).click();
    const createRes = await createReq;
    expect(createRes.status()).toBe(201);
    const created = (await createRes.json()).data;
    expect(created.images.length).toBe(2);
    expect(created.implements.length).toBe(1);
    expect(created.implements[0].name).toBe('7-ft Rotavator');

    // Edit listing -> set second image primary via PATCH /primary -> remove first via DELETE -> reload & verify
    const eqRow = page.getByRole('row').filter({ hasText: eqName });
    await eqRow.getByRole('button', { name: 'Edit' }).click();
    await expect(page.getByRole('button', { name: 'Set primary' })).toBeVisible();

    const primaryRes = page.waitForResponse(r => r.url().includes('/images/') && r.url().endsWith('/primary') && r.request().method() === 'PATCH');
    await page.getByRole('button', { name: 'Set primary' }).first().click();
    expect((await primaryRes).status()).toBe(200);

    const galleryCardRemove = page.locator('.border.rounded.bg-white').getByRole('button', { name: 'Remove' });
    const delRes = page.waitForResponse(r => r.url().includes('/images/') && r.request().method() === 'DELETE');
    await galleryCardRemove.first().click();
    const afterDelBody = await (await delRes).json();
    expect(afterDelBody.success).toBe(true);
    const remainingImageId = afterDelBody.data.images[0]?.id as number | undefined;

    const reloadInit = waitForOwnerInit(page);
    await page.reload();
    await reloadInit;
    await expect(page.getByText('Equipment utilization')).toBeVisible();
    await page.waitForLoadState('networkidle');
    await page.locator('.portal-nav-btn', { hasText: 'Equipment' }).click();
    await page.getByRole('row').filter({ hasText: eqName }).getByRole('button', { name: 'Edit' }).click();
    await expect(page.getByText('7-ft Rotavator')).toBeVisible();
    await expect(page.getByText('Primary', { exact: true })).toHaveCount(1);

    // Delete remaining gallery image (so uploaded file is cleaned from disk) & archive disposable equipment cleanly
    const ownToken = await page.evaluate(() => localStorage.getItem('aes_token'));
    if (remainingImageId) {
      await page.request.delete(`${API_BASE}/api/equipment/${created.id}/images/${remainingImageId}`, {
        headers: { Authorization: `Bearer ${ownToken}` }
      });
    }
    await page.request.delete(`${API_BASE}/api/equipment/${created.id}`, {
      headers: { Authorization: `Bearer ${ownToken}` }
    });

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(failedRequests).toEqual([]);
  });
});
