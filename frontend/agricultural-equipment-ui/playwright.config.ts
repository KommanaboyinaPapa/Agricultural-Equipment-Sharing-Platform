import { defineConfig } from '@playwright/test';

const appBaseUrl = (process.env['E2E_APP_BASE_URL']?.trim() || 'http://localhost:4200').replace(/\/+$/, '');
const apiBaseUrl = (process.env['E2E_API_BASE_URL']?.trim() || 'http://127.0.0.1:5097').replace(/\/+$/, '');
const useExternalServers = process.env['E2E_USE_EXTERNAL_SERVERS'] === 'true';
const e2eDbConnection = process.env['E2E_DB_CONNECTION']?.trim();

const backendEnv: Record<string, string> = {};
if (e2eDbConnection) {
  backendEnv['ConnectionStrings__DefaultConnection'] = e2eDbConnection;
}
if (process.env['E2E_ADMIN_EMAIL']?.trim()) {
  backendEnv['AdminSeed__Email'] = process.env['E2E_ADMIN_EMAIL'].trim();
}
if (process.env['E2E_ADMIN_PASSWORD']) {
  backendEnv['AdminSeed__Password'] = process.env['E2E_ADMIN_PASSWORD'];
}

export default defineConfig({
  testDir: './e2e',
  timeout: 120_000,
  expect: { timeout: 15_000 },
  globalSetup: './e2e/global-setup.ts',
  use: {
    baseURL: appBaseUrl,
    trace: 'retain-on-failure'
  },
  webServer: useExternalServers
    ? undefined
    : [
        {
          command: `dotnet run --launch-profile http -- --urls ${apiBaseUrl}`,
          cwd: '../../backend/AgriculturalEquipment.API',
          url: `${apiBaseUrl}/api/health`,
          reuseExistingServer: !e2eDbConnection,
          timeout: 120_000,
          env: Object.keys(backendEnv).length > 0 ? backendEnv : undefined
        },
        {
          command: 'npm start -- --configuration=e2e --port 4201',
          url: appBaseUrl,
          reuseExistingServer: true,
          timeout: 120_000
        }
      ]
});
