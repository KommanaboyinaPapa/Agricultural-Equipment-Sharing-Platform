import { Page, TestInfo } from '@playwright/test';

export const API_BASE = 'http://127.0.0.1:5097';

export interface RecordedApiCall {
  method: string;
  url: string;
  status: number;
  hasAuthHeader: boolean;
}

/** Generate a collision-free identifier across parallel Playwright workers and retries. */
export function makeRunId(testInfo: TestInfo): string {
  const rand = Math.random().toString(36).slice(2, 7);
  return `${Date.now()}-${testInfo.parallelIndex}-${testInfo.retry}-${rand}`;
}

/** Attach console, uncaught page error, failed request, and backend API call listeners. */
export function attachMonitors(page: Page) {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const failedRequests: string[] = [];
  const apiCalls: RecordedApiCall[] = [];

  page.on('console', msg => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });
  page.on('pageerror', err => pageErrors.push(err.message));
  page.on('requestfailed', req => {
    failedRequests.push(`${req.method()} ${req.url()} :: ${req.failure()?.errorText}`);
  });
  page.on('response', res => {
    const req = res.request();
    const url = req.url();
    if (url.startsWith(`${API_BASE}/api/`)) {
      apiCalls.push({
        method: req.method(),
        url,
        status: res.status(),
        hasAuthHeader: Boolean(req.headers()['authorization']?.startsWith('Bearer '))
      });
    }
  });

  return { consoleErrors, pageErrors, failedRequests, apiCalls };
}

/** Wait for all initial /farmer dashboard & portal API requests to settle before reloading or leaving. */
export function waitForFarmerInit(page: Page) {
  return Promise.all([
    page.waitForResponse(r => r.url().endsWith('/api/dashboards/farmer') && r.request().method() === 'GET'),
    page.waitForResponse(r => r.url().endsWith('/api/bookings/farmer') && r.request().method() === 'GET'),
    page.waitForResponse(r => r.url().endsWith('/api/payments/my') && r.request().method() === 'GET'),
    page.waitForResponse(r => r.url().endsWith('/api/reviews/my') && r.request().method() === 'GET'),
    page.waitForResponse(r => r.url().endsWith('/api/disputes/my') && r.request().method() === 'GET')
  ]);
}

/** Wait for all initial /owner dashboard & portal API requests to settle before reloading or leaving. */
export function waitForOwnerInit(page: Page) {
  return Promise.all([
    page.waitForResponse(r => r.url().endsWith('/api/dashboards/owner') && r.request().method() === 'GET'),
    page.waitForResponse(r => r.url().endsWith('/api/equipment/mine') && r.request().method() === 'GET'),
    page.waitForResponse(r => r.url().endsWith('/api/availability/mine') && r.request().method() === 'GET'),
    page.waitForResponse(r => r.url().endsWith('/api/bookings/owner') && r.request().method() === 'GET'),
    page.waitForResponse(r => r.url().endsWith('/api/disputes/my') && r.request().method() === 'GET')
  ]);
}
