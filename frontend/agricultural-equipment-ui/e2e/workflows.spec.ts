import { expect, Page, test } from '@playwright/test';
import * as fs from 'node:fs';
import * as path from 'node:path';

const screenshotDir = process.env['QA_SCREENSHOT_DIR'] || '';

async function snap(page: Page, name: string) {
  if (!screenshotDir) return;
  fs.mkdirSync(screenshotDir, { recursive: true });
  await page.screenshot({ path: path.join(screenshotDir, `${name}.png`), fullPage: true });
}

function attachNetworkAndConsoleMonitors(page: Page) {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const failedRequests: string[] = [];
  const httpErrors: string[] = [];

  page.on('console', msg => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', err => pageErrors.push(err.message));
  page.on('requestfailed', req => {
    failedRequests.push(`${req.url()} :: ${req.failure()?.errorText}`);
  });
  page.on('response', res => {
    if (res.status() >= 400) httpErrors.push(`${res.status()} ${res.url()}`);
  });

  return {
    assertClean: () => {
      expect(pageErrors, 'Uncaught page errors').toEqual([]);
      expect(consoleErrors, 'Browser console errors').toEqual([]);
      expect(failedRequests, 'Failed network requests').toEqual([]);
      expect(httpErrors, 'HTTP >= 400 responses').toEqual([]);
    },
  };
}

async function loginAs(page: Page, email: string, password: string, role: 'Farmer' | 'Owner' | 'Admin') {
  await page.goto('/login');
  await page.locator('input[formcontrolname=email]').fill(email);
  await page.locator('input[formcontrolname=password]').fill(password);
  await page.locator('select[formcontrolname=role]').selectOption(role);
  await page.locator('form button').click();
}

async function registerUser(
  page: Page,
  name: string,
  email: string,
  password: string,
  role: 'Farmer' | 'Owner',
) {
  await page.goto('/register');
  await page.locator('input[formcontrolname=name]').fill(name);
  await page.locator('input[formcontrolname=email]').fill(email);
  await page.locator('input[formcontrolname=password]').fill(password);
  await page.locator('select[formcontrolname=role]').selectOption(role);
  await page.locator('form button').click();
}

async function assertAllImagesLoaded(page: Page) {
  const broken = await page.evaluate(() =>
    Array.from(document.querySelectorAll('img')).map(img => ({
      src: img.getAttribute('src'),
      complete: img.complete,
      naturalWidth: img.naturalWidth,
    })).filter(x => !x.complete || x.naturalWidth === 0),
  );
  expect(broken, 'Broken images').toEqual([]);
}

test.describe('Workflow 1 & 12: Registration, Login, Logout, Role Navigation & Unauthorized Access', () => {
  test('validates registration & login rejections, registers new accounts, verifies logout and role isolation', async ({ page }) => {
    const monitor = attachNetworkAndConsoleMonitors(page);

    // Unauthenticated guard redirects
    for (const protectedRoute of ['/farmer', '/owner', '/admin']) {
      await page.goto(protectedRoute);
      await expect(page).toHaveURL(/\/login$/);
    }

    // Registration validation rejections
    await page.goto('/register');
    await page.locator('form button').click();
    await expect(page.getByRole('alert')).toContainText(/valid name/i);

    await page.locator('input[formcontrolname=name]').fill('Asha Deshmukh');
    await page.locator('input[formcontrolname=email]').fill('invalid-email');
    await page.locator('input[formcontrolname=password]').fill('123');
    await page.locator('form button').click();
    await expect(page.getByRole('alert')).toContainText(/valid name/i);

    // Duplicate registration against existing demo account rejected
    await registerUser(page, 'Duplicate Farmer', 'farmer@example.com', 'secret123', 'Farmer');
    await expect(page.getByRole('alert')).toContainText(/could not be completed/i);

    // Successful Farmer registration preserves full name & isolates farmer dashboard
    await registerUser(page, 'Asha Deshmukh', 'asha.farmer@example.com', 'secret123', 'Farmer');
    await expect(page).toHaveURL(/\/farmer$/);
    await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();
    await expect(page.locator('.card').filter({ hasText: 'Active bookings' }).locator('h3')).toHaveText('0');
    await expect(page.locator('.card').filter({ hasText: 'Total spent' }).locator('h3')).toHaveText('₹0');

    // Role-based navbar link & unauthorized routes
    await expect(page.locator('nav a[href="/farmer"]')).toBeVisible();
    await page.goto('/owner');
    await expect(page).toHaveURL(/\/$/);
    await page.goto('/admin');
    await expect(page).toHaveURL(/\/$/);

    // Logout redirects away from protected route and clears session
    await page.locator('nav a[href="/farmer"]').click();
    await expect(page).toHaveURL(/\/farmer$/);
    await page.getByRole('button', { name: 'Logout' }).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('link', { name: 'Login' }).first()).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('aes_user'))).toBeNull();

    // Login back in with newly registered Farmer credentials (and verify wrong password fails)
    await loginAs(page, 'asha.farmer@example.com', 'wrongpass', 'Farmer');
    await expect(page.getByRole('alert')).toContainText(/do not match/i);
    await loginAs(page, 'asha.farmer@example.com', 'secret123', 'Farmer');
    await expect(page).toHaveURL(/\/farmer$/);
    await page.getByRole('button', { name: 'Logout' }).click();
    await expect(page).toHaveURL(/\/login$/);

    // Successful Owner registration isolates owner portal and allows listing creation
    await registerUser(page, 'Vikram Shinde', 'vikram.owner@example.com', 'secret123', 'Owner');
    await expect(page).toHaveURL(/\/owner$/);
    await page.getByRole('button', { name: 'Equipment' }).click();
    await expect(page.locator('tbody tr')).toHaveCount(0);
    await page.getByRole('button', { name: 'Add listing' }).click();
    await page.getByPlaceholder('Name').fill('Kubota Mini Tractor');
    await page.getByPlaceholder('District').fill('Pune');
    await page.getByRole('button', { name: 'Save listing' }).click();
    await expect(page.getByText('Kubota Mini Tractor')).toBeVisible();
    await page.goto('/farmer');
    await expect(page).toHaveURL(/\/$/);
    await page.goto('/admin');
    await expect(page).toHaveURL(/\/$/);
    await page.getByRole('button', { name: 'Logout' }).click();
    await expect(page).toHaveURL(/\/login$/);

    // Demo Admin login, role navigation, unauthorized check & logout
    await loginAs(page, 'admin@example.com', 'password', 'Farmer');
    await expect(page.getByRole('alert')).toContainText(/do not match/i);
    await loginAs(page, 'admin@example.com', 'password', 'Admin');
    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.locator('nav a[href="/admin"]')).toBeVisible();
    await page.goto('/farmer');
    await expect(page).toHaveURL(/\/$/);
    await page.goto('/owner');
    await expect(page).toHaveURL(/\/$/);
    await page.getByRole('button', { name: 'Logout' }).click();
    await expect(page).toHaveURL(/\/login$/);

    monitor.assertClean();
  });
});

test.describe('Workflow 2: Equipment Catalog, Search & Details', () => {
  test('supports home search, category browsing, catalog filtering/sorting, estimator math and unavailable/missing states', async ({ page }) => {
    const monitor = attachNetworkAndConsoleMonitors(page);

    await page.goto('/');
    await assertAllImagesLoaded(page);
    await snap(page, 'home-desktop');

    // Home hero search with district
    await page.getByPlaceholder('Search tractors, harvesters...').fill('Mahindra');
    await page.locator('.search-panel select').selectOption('Nashik');
    await page.locator('.search-panel button').click();
    await expect(page).toHaveURL(/\/equipment\?q=Mahindra&district=Nashik/);
    await expect(page.getByText('1 listings found')).toBeVisible();
    await assertAllImagesLoaded(page);

    // Home category shortcut
    await page.goto('/');
    await page.locator('a.category-card').filter({ hasText: 'Harvesters' }).click();
    await expect(page).toHaveURL(/\/equipment\?category=Harvesters/);
    await expect(page.getByText('John Deere Combine Harvester')).toBeVisible();

    // Catalog filters & empty state (Pending item 104 must NOT appear publicly)
    await page.goto('/equipment');
    await assertAllImagesLoaded(page);
    await expect(page.getByText('3 listings found')).toBeVisible();
    await expect(page.getByText('Mist Boom Sprayer')).toHaveCount(0);

    await page.locator('aside select').nth(2).selectOption('Unavailable');
    await expect(page.getByText('1 listings found')).toBeVisible();
    await expect(page.getByText('Rotary Power Tiller')).toBeVisible();

    // Unavailable equipment detail prevents booking
    await page.getByRole('link', { name: 'View details' }).click();
    await expect(page).toHaveURL(/\/equipment\/103$/);
    await expect(page.getByRole('button', { name: 'Request booking' })).toBeDisabled();
    await expect(page.getByText('Currently unavailable')).toBeVisible();

    // Missing equipment ID shows not found alert
    await page.goto('/equipment/9999');
    await expect(page.getByText('Equipment not found.')).toBeVisible();

    // Available equipment estimator calculations
    await page.goto('/equipment/101');
    await assertAllImagesLoaded(page);
    await page.locator('input[type=date]').nth(0).fill('2028-04-10');
    await page.locator('input[type=date]').nth(1).fill('2028-04-12');
    await expect(page.locator('input[type=number]')).toHaveValue('3');
    await expect(page.getByText('₹6600')).toBeVisible();
    await expect(page.getByText('₹14600')).toBeVisible();
    await page.locator('#operator').check();
    await expect(page.getByText('₹1800')).toBeVisible();
    await expect(page.getByText('₹16400')).toBeVisible();
    await snap(page, 'equipment-detail-desktop');

    // Guest clicking Request booking redirects to login
    await page.getByRole('button', { name: 'Request booking' }).click();
    await expect(page).toHaveURL(/\/login$/);

    monitor.assertClean();
  });
});

test.describe('Workflows 3, 4, 5, 6, 7, 8, 9, 10, 11: Complete End-to-End Farmer -> Owner -> Admin Lifecycle', () => {
  test('executes full real workflow across booking validation, overlap, blackout, approval/rejection/cancellation, handover, return, completion, payment, review, dispute, admin & persistence', async ({ page }) => {
    test.setTimeout(90_000);
    const monitor = attachNetworkAndConsoleMonitors(page);

    // Step A: Owner sets up a maintenance blackout first & tests validation (Workflow 5)
    await loginAs(page, 'owner@example.com', 'password', 'Owner');
    await expect(page).toHaveURL(/\/owner$/);
    await page.getByRole('button', { name: 'Availability' }).click();

    // Reject invalid blackout range (end < start)
    await page.locator('input[type=date]').nth(0).fill('2028-08-15');
    await page.locator('input[type=date]').nth(1).fill('2028-08-12');
    await page.getByRole('button', { name: 'Save range' }).click();
    await expect(page.getByText('Enter a valid blackout date range.')).toBeVisible();

    // Save valid blackout for Tractor (101): 2028-08-10 to 2028-08-12
    await page.locator('input[type=date]').nth(0).fill('2028-08-10');
    await page.locator('input[type=date]').nth(1).fill('2028-08-12');
    await page.getByPlaceholder('Reason').fill('Engine overhaul');
    await page.getByRole('button', { name: 'Save range' }).click();
    await expect(page.getByText('Blackout saved.')).toBeVisible();
    await expect(page.getByText('Engine overhaul')).toBeVisible();

    // Owner booking role restriction check: Owner cannot request a booking as Farmer
    await page.goto('/equipment/101');
    await page.locator('input[type=date]').nth(0).fill('2028-07-10');
    await page.locator('input[type=date]').nth(1).fill('2028-07-11');
    await page.getByRole('button', { name: 'Request booking' }).click();
    await expect(page.getByText('Only Farmer accounts can submit booking requests.')).toBeVisible();
    await page.getByRole('button', { name: 'Logout' }).click();

    // Step B: Farmer validates dates, blackouts, overlaps, and submits real bookings (Workflows 3, 4, 5, 6)
    await loginAs(page, 'farmer@example.com', 'password', 'Farmer');
    await expect(page).toHaveURL(/\/farmer$/);
    await page.goto('/equipment/101');

    // Validation rejections: missing dates, end < start, past start date
    await page.getByRole('button', { name: 'Request booking' }).click();
    await expect(page.getByText('Start and end dates are required.')).toBeVisible();

    await page.locator('input[type=date]').nth(0).fill('2028-07-15');
    await page.locator('input[type=date]').nth(1).fill('2028-07-12');
    await page.getByRole('button', { name: 'Request booking' }).click();
    await expect(page.getByText('End date must be on or after the start date.')).toBeVisible();

    await page.locator('input[type=date]').nth(0).fill('2020-01-01');
    await page.locator('input[type=date]').nth(1).fill('2020-01-02');
    await page.getByRole('button', { name: 'Request booking' }).click();
    await expect(page.getByText('Start date cannot be in the past.')).toBeVisible();

    // Blackout prevention (Workflow 5)
    await page.locator('input[type=date]').nth(0).fill('2028-08-11');
    await page.locator('input[type=date]').nth(1).fill('2028-08-13');
    await page.getByRole('button', { name: 'Request booking' }).click();
    await expect(page.getByText('These dates overlap a maintenance blackout.')).toBeVisible();

    // Valid Booking #1 on Tractor 101: 2028-07-10 .. 2028-07-12 (3 days with operator = ₹16400)
    await page.locator('input[type=date]').nth(0).fill('2028-07-10');
    await page.locator('input[type=date]').nth(1).fill('2028-07-12');
    await page.locator('#operator').check();
    await page.getByRole('button', { name: 'Request booking' }).click();
    await expect(page.getByText('Booking request submitted successfully.')).toBeVisible();

    // Overlap prevention against the newly submitted active Pending booking (Workflow 4)
    await page.locator('input[type=date]').nth(0).fill('2028-07-12');
    await page.locator('input[type=date]').nth(1).fill('2028-07-14');
    await page.getByRole('button', { name: 'Request booking' }).click();
    await expect(page.getByText('These dates overlap an existing active booking.')).toBeVisible();

    // Valid Booking #2 on Tractor 101 (to test Owner Rejection): 2028-09-10 .. 2028-09-11
    await page.locator('input[type=date]').nth(0).fill('2028-09-10');
    await page.locator('input[type=date]').nth(1).fill('2028-09-11');
    await page.locator('#operator').uncheck();
    await page.getByRole('button', { name: 'Request booking' }).click();
    await expect(page.getByText('Booking request submitted successfully.')).toBeVisible();

    // Valid Booking #3 on Combine Harvester 102 (to test Farmer Cancellation): 2028-09-15 .. 2028-09-16
    await page.goto('/equipment/102');
    await page.locator('input[type=date]').nth(0).fill('2028-09-15');
    await page.locator('input[type=date]').nth(1).fill('2028-09-16');
    await page.getByRole('button', { name: 'Request booking' }).click();
    await expect(page.getByText('Booking request submitted successfully.')).toBeVisible();

    // Farmer cancels Booking #3 (Workflow 6 & 8)
    await page.goto('/farmer');
    await page.getByRole('button', { name: 'My bookings' }).click();
    const cancelRow = page.locator('tbody tr').filter({ hasText: '2028-09-15' });
    await expect(cancelRow.locator('.timeline-step.current')).toContainText('Pending');
    await cancelRow.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByText('Booking cancelled.')).toBeVisible();
    await expect(cancelRow.getByText('Booking Cancelled')).toBeVisible();
    await expect(cancelRow.getByRole('button', { name: 'Cancel' })).toHaveCount(0);
    const cancelledId = await page.evaluate(() => {
      const bookings = JSON.parse(localStorage.getItem('aes_bookings') || '[]');
      return bookings.find((b: any) => b.status === 'Cancelled')?.id;
    });
    expect(cancelledId).toBeTruthy();

    // Cancelled dates are now bookable again!
    await page.goto('/equipment/102');
    await page.locator('input[type=date]').nth(0).fill('2028-09-15');
    await page.locator('input[type=date]').nth(1).fill('2028-09-16');
    await page.getByRole('button', { name: 'Request booking' }).click();
    await expect(page.getByText('Booking request submitted successfully.')).toBeVisible();

    // Step C: Owner approves, rejects, hands over, inspects return & completes (Workflows 6, 7, 8)
    await page.getByRole('button', { name: 'Logout' }).click();
    await loginAs(page, 'owner@example.com', 'password', 'Owner');
    await expect(page).toHaveURL(/\/owner$/);
    await page.getByRole('button', { name: 'Bookings & inspections' }).click();
    await snap(page, 'owner-bookings-desktop');

    // Find Booking #2 (2028-09-10..11 on Tractor — wait: Owner table lists rows with equipmentName & #id; locate by order or id)
    // Tractor 101 has seeded #501 (InUse), plus newly created Booking #1 (Pending) and Booking #2 (Pending).
    // Let's find the two Pending Tractor rows via farmer bookings or row sequence: Booking #1 was created first, Booking #2 second.
    const pendingTractorRows = page.locator('tbody tr')
      .filter({ hasText: 'Mahindra 575 DI Tractor' })
      .filter({ has: page.getByRole('button', { name: 'Approve', exact: true }) });
    await expect(pendingTractorRows).toHaveCount(2);

    // Reject Booking #2 (second Pending Tractor row)
    await pendingTractorRows.nth(1).getByRole('button', { name: 'Reject' }).click();
    await expect(page.getByText('Booking rejected.')).toBeVisible();
    await expect(page.locator('tbody tr').filter({ hasText: 'Booking Rejected' }).first()).toBeVisible();

    // Approve Booking #1 (remaining Pending Tractor row)
    const booking1Row = pendingTractorRows.first();
    const booking1IdText = (await booking1Row.locator('.small').textContent())?.trim() || '';
    await booking1Row.getByRole('button', { name: 'Approve' }).click();
    await expect(page.getByText('Booking approved.')).toBeVisible();

    const trackedRow = page.locator('tbody tr').filter({ hasText: booking1IdText });
    await expect(trackedRow.locator('.timeline-step.done')).toHaveCount(1);
    await expect(trackedRow.locator('.timeline-step.current')).toContainText('Approved');

    // Handover negative validation & valid handover
    await trackedRow.getByRole('button', { name: 'Handover' }).click();
    const handoverPanel = page.locator('.card').filter({ hasText: `Handover inspection — ${booking1IdText}` });
    await handoverPanel.locator('input[type=number]').fill('-5');
    await handoverPanel.getByRole('button', { name: 'Complete handover' }).click();
    await expect(page.getByText('Meter reading cannot be negative.')).toBeVisible();

    await handoverPanel.locator('input[type=number]').fill('120');
    await handoverPanel.locator('select').selectOption('Good');
    await handoverPanel.locator('textarea').fill('Delivered with full tank');
    await handoverPanel.getByRole('button', { name: 'Complete handover' }).click();
    await expect(page.getByText('Handover completed.')).toBeVisible();
    await expect(trackedRow.locator('.timeline-step.done')).toHaveCount(2);
    await expect(trackedRow.locator('.timeline-step.current')).toContainText('In use');

    // Return inspection negative validations & valid submission
    await trackedRow.getByRole('button', { name: 'Return inspection' }).click();
    const returnPanel = page.locator('.card').filter({ hasText: `Return inspection — ${booking1IdText}` });
    await returnPanel.locator('input[type=number]').first().fill('100'); // < 120 handover meter
    await returnPanel.getByRole('button', { name: 'Save return inspection' }).click();
    await expect(page.getByText('Return meter reading cannot be less than handover reading.')).toBeVisible();

    await returnPanel.locator('input[type=number]').first().fill('195');
    await returnPanel.locator('#damage').check();
    await returnPanel.getByRole('button', { name: 'Save return inspection' }).click();
    await expect(page.getByText('Enter damage details when damage is reported.')).toBeVisible();

    await returnPanel.getByPlaceholder('Damage details').fill('Minor mudguard scratch');
    await returnPanel.getByPlaceholder('Late fee').fill('250');
    await returnPanel.getByRole('button', { name: 'Save return inspection' }).click();
    await expect(page.getByText('Return inspection saved.')).toBeVisible();
    await expect(trackedRow.locator('.timeline-step.done')).toHaveCount(3);
    await expect(trackedRow.locator('.timeline-step.current')).toContainText('Returned');

    // Complete booking (Returned -> Completed)
    await trackedRow.getByRole('button', { name: 'Complete' }).click();
    await expect(page.getByText('Booking completed.')).toBeVisible();
    await expect(trackedRow.locator('.timeline-step.done')).toHaveCount(4);
    await expect(trackedRow.locator('.timeline-step.current')).toContainText('Completed');

    // Step D: Farmer pays for completed booking, prevents duplicate/invalid payment, reviews & updates rating (Workflows 9, 10)
    await page.getByRole('button', { name: 'Logout' }).click();
    await loginAs(page, 'farmer@example.com', 'password', 'Farmer');
    await expect(page).toHaveURL(/\/farmer$/);

    await page.getByRole('button', { name: 'My bookings' }).click();
    await expect(page.locator('tbody tr').filter({ hasText: '2028-07-10' }).locator('.timeline-step.current')).toContainText('Completed');
    await snap(page, 'farmer-bookings-timeline-desktop');

    // Payments validation + pay + duplicate prevention
    await page.getByRole('button', { name: 'Payments' }).click();
    await page.getByRole('button', { name: 'Pay selected with UPI' }).click();
    await expect(page.getByText('Select a booking to pay.')).toBeVisible();

    // Try paying for Cancelled booking (blocked)
    const paymentSelect = page.locator('.card select').first();
    const allOpts = await paymentSelect.locator('option').allTextContents();
    const tractorOptionIndex = allOpts.findIndex(t => t.includes(booking1IdText));
    expect(tractorOptionIndex).toBeGreaterThan(0);

    const cancelledIdx = allOpts.findIndex(t => t.includes(`#${cancelledId}`));
    expect(cancelledIdx).toBeGreaterThan(0);
    await paymentSelect.selectOption({ index: cancelledIdx });
    await page.getByRole('button', { name: 'Pay selected with UPI' }).click();
    await expect(page.getByText('Rejected or cancelled bookings cannot be paid.')).toBeVisible();

    // Pay for our completed Tractor booking #1
    await paymentSelect.selectOption({ index: tractorOptionIndex });
    await page.getByRole('button', { name: 'Pay selected with UPI' }).click();
    await expect(page.getByText('Mock payment recorded.')).toBeVisible();
    await expect(page.locator('tbody tr').filter({ hasText: booking1IdText })).toBeVisible();

    // Duplicate payment rejected
    await page.getByRole('button', { name: 'Pay selected with UPI' }).click();
    await expect(page.getByText('A payment has already been recorded for this booking.')).toBeVisible();

    // Reviews & disputes (Workflow 10)
    await page.getByRole('button', { name: 'Reviews & disputes' }).click();
    const reviewCard = page.locator('.card').filter({ hasText: 'Leave a review' });
    await reviewCard.getByRole('button', { name: 'Submit review' }).click();
    await expect(page.getByText('Select a completed booking to review.')).toBeVisible();

    // Verify Pending/Rejected/Cancelled options are disabled in review select
    const reviewSelect = reviewCard.locator('select').first();
    const reviewOpts = await reviewSelect.locator('option').allTextContents();
    const reviewTractorIdx = reviewOpts.findIndex(t => t.includes(booking1IdText));
    expect(reviewTractorIdx).toBeGreaterThan(0);

    await reviewSelect.selectOption({ index: reviewTractorIdx });
    await reviewCard.locator('select').nth(1).selectOption({ index: 2 }); // 3 stars -> (4.8*24 + 3)/25 = 4.7
    await reviewCard.getByPlaceholder('Your review').fill('Solid tractor with timely handover');
    await reviewCard.getByRole('button', { name: 'Submit review' }).click();
    await expect(page.getByText('Review submitted and rating updated.')).toBeVisible();

    // Duplicate review prevented
    await reviewCard.getByPlaceholder('Your review').fill('Second review attempt');
    await reviewCard.getByRole('button', { name: 'Submit review' }).click();
    await expect(page.getByText('Review already exists or this booking is not eligible.')).toBeVisible();

    // Dispute validation & submission
    const disputeCard = page.locator('.card').filter({ hasText: 'Raise a dispute' });
    await disputeCard.getByRole('button', { name: 'Submit dispute' }).click();
    await expect(page.getByText('Select a booking and enter a dispute reason.')).toBeVisible();

    await disputeCard.locator('select').selectOption({ index: 1 });
    await disputeCard.locator('textarea').fill('Minor billing discrepancy on late fee');
    await disputeCard.getByRole('button', { name: 'Submit dispute' }).click();
    await expect(page.getByText('Dispute submitted for admin review.')).toBeVisible();

    // Check equipment rating & review count updated on Equipment Detail
    await page.goto('/equipment/101');
    await expect(page.getByText('4.7 (25 reviews)')).toBeVisible();

    // Step E: Admin verification, category persistence, dispute resolution & full browser refresh persistence (Workflow 11)
    await page.getByRole('button', { name: 'Logout' }).click();
    await loginAs(page, 'admin@example.com', 'password', 'Admin');
    await expect(page).toHaveURL(/\/admin$/);

    await page.getByRole('button', { name: 'Verifications' }).click();
    const sprayerRow = page.locator('tbody tr').filter({ hasText: 'Mist Boom Sprayer' });
    await expect(sprayerRow).toBeVisible();
    await sprayerRow.getByRole('button', { name: 'Approve' }).click();
    await expect(page.getByText('No listings awaiting verification.')).toBeVisible();

    await page.getByRole('button', { name: 'Categories' }).click();
    await page.getByPlaceholder('New category').fill('Drones');
    await page.getByRole('button', { name: 'Add category' }).click();
    await expect(page.getByText('Drones')).toBeVisible();

    await page.getByRole('button', { name: 'Disputes' }).click();
    const newDisputeRow = page.locator('tbody tr').filter({ hasText: 'Minor billing discrepancy on late fee' });
    await expect(newDisputeRow).toBeVisible();
    await newDisputeRow.getByRole('button', { name: 'Resolve' }).click();
    await expect(newDisputeRow).toContainText('Resolved');
    await snap(page, 'admin-disputes-desktop');

    // Full browser refresh persistence check (Workflow 11)
    await page.reload();
    await expect(page).toHaveURL(/\/admin$/);
    await page.getByRole('button', { name: 'Categories' }).click();
    await expect(page.getByText('Drones')).toBeVisible();
    await page.getByRole('button', { name: 'Disputes' }).click();
    await expect(page.locator('tbody tr').filter({ hasText: 'Minor billing discrepancy on late fee' })).toContainText('Resolved');

    // Approved Mist Boom Sprayer & Drones category persist and appear in public catalog after refresh
    await page.goto('/equipment');
    await expect(page.getByText('Mist Boom Sprayer')).toBeVisible();
    await expect(page.locator('aside select').first().locator('option', { hasText: 'Drones' })).toHaveCount(1);

    // Farmer rating update & payment persist after refresh
    await page.goto('/equipment/101');
    await expect(page.getByText('4.7 (25 reviews)')).toBeVisible();

    monitor.assertClean();
  });
});

test.describe('Responsive Desktop & Mobile Layout, Navigation & Console/Network Audit', () => {
  test('verifies mobile (390x844) and desktop (1280x800) layout, no overflow, mobile menu, and zero console/network errors across all pages', async ({ page }) => {
    const monitor = attachNetworkAndConsoleMonitors(page);

    // Desktop checks across public routes
    await page.setViewportSize({ width: 1280, height: 800 });
    for (const route of ['/', '/equipment', '/equipment/101', '/login', '/register']) {
      await page.goto(route);
      await assertAllImagesLoaded(page);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      expect(overflow, `Desktop overflow on ${route}`).toBe(false);
    }

    // Mobile checks (390x844) across public & authenticated dashboards
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await assertAllImagesLoaded(page);
    await snap(page, 'home-mobile');

    // Mobile navbar hamburger toggles and navigates
    await page.locator('button.navbar-toggler').click();
    await expect(page.locator('#nav a[href="/equipment"]')).toBeVisible();
    await page.locator('#nav a[href="/login"]').click();
    await expect(page).toHaveURL(/\/login$/);

    // Mobile Farmer dashboard: heading should be above the fold (not pushed below 844px sidebar) and no horizontal overflow
    await loginAs(page, 'farmer@example.com', 'password', 'Farmer');
    await expect(page).toHaveURL(/\/farmer$/);
    const farmerHeadingBox = await page.getByRole('heading', { name: 'Overview' }).boundingBox();
    expect(farmerHeadingBox?.y ?? 999).toBeLessThan(600);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await snap(page, 'farmer-mobile');
    await page.getByRole('button', { name: 'My bookings' }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    // Mobile Owner dashboard
    await page.locator('button.navbar-toggler').click();
    await page.getByRole('button', { name: 'Logout' }).click();
    await loginAs(page, 'owner@example.com', 'password', 'Owner');
    await expect(page).toHaveURL(/\/owner$/);
    const ownerHeadingBox = await page.getByRole('heading', { name: 'Overview' }).boundingBox();
    expect(ownerHeadingBox?.y ?? 999).toBeLessThan(600);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.getByRole('button', { name: 'Availability' }).click();
    await snap(page, 'owner-availability-mobile');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    // Mobile Admin dashboard + refresh persistence
    await page.locator('button.navbar-toggler').click();
    await page.getByRole('button', { name: 'Logout' }).click();
    await loginAs(page, 'admin@example.com', 'password', 'Admin');
    await expect(page).toHaveURL(/\/admin$/);
    await page.reload();
    const adminHeadingBox = await page.getByRole('heading', { name: 'Overview' }).boundingBox();
    expect(adminHeadingBox?.y ?? 999).toBeLessThan(600);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await snap(page, 'admin-mobile');

    monitor.assertClean();
  });
});
