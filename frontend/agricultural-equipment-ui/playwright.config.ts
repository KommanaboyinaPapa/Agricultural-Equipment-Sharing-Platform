import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  timeout: 120_000,
  expect: { timeout: 15_000 },
  use: { baseURL: 'http://127.0.0.1:4200', trace: 'retain-on-failure' },
  webServer: [
    {
      command: 'dotnet run --urls http://127.0.0.1:5097',
      cwd: '../../backend/AgriculturalEquipment.API',
      url: 'http://127.0.0.1:5097/api/health',
      reuseExistingServer: true,
      timeout: 120_000
    },
    {
      command: 'npm start -- --host 127.0.0.1 --port 4200',
      url: 'http://127.0.0.1:4200',
      reuseExistingServer: true,
      timeout: 120_000
    }
  ]
});
