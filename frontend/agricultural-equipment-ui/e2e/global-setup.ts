export default async function globalSetup(): Promise<void> {
  const apiBase = (process.env['E2E_API_BASE_URL']?.trim() || 'http://127.0.0.1:5097').replace(/\/+$/, '');
  const dbConn = process.env['E2E_DB_CONNECTION']?.trim() || '';

  if (process.env['E2E_ALLOW_MUTATIONS'] !== 'true') {
    throw new Error(
      [
        'Refusing to execute mutating Playwright E2E specs without explicit opt-in.',
        `Current target API: ${apiBase}`,
        'These specs register users, create/archive equipment, bookings, payments, reviews, and disputes.',
        'To protect the primary AgriculturalEquipmentSharingDB database:',
        '  1. Provision a disposable isolated SQL Server database (e.g., AgriculturalEquipmentSharingDB_E2E).',
        '  2. Run EF Core migrations against that database.',
        '  3. Set E2E_DB_CONNECTION, E2E_API_BASE_URL (recommended separate port e.g. http://127.0.0.1:5098),',
        '     E2E_ADMIN_EMAIL, E2E_ADMIN_PASSWORD, and E2E_ALLOW_MUTATIONS=true.',
        '  4. Run: npx playwright test',
        'Note: To only inspect discovered tests safely, run: npx playwright test --list'
      ].join('\n')
    );
  }

  // Hard safety guard: never allow mutating runs against the primary dev API port
  if (/:5097(?:\/|$)/.test(apiBase)) {
    throw new Error(`Refusing to run mutating E2E tests against development API port 5097 (${apiBase}). Use an isolated port such as http://127.0.0.1:5098.`);
  }

  // Hard safety guard: when E2E_DB_CONNECTION is provided, verify it never targets AgriculturalEquipmentSharingDB
  if (dbConn) {
    const dbMatch = dbConn.match(/(?:Database|Initial Catalog)\s*=\s*([^;]+)/i);
    const targetDb = dbMatch?.[1]?.trim() ?? '';
    if (!targetDb || targetDb.toLowerCase() === 'agriculturalequipmentsharingdb') {
      throw new Error(`Refusing to run mutating E2E tests against non-isolated database '${targetDb || '(missing)'}'. Target AgriculturalEquipmentSharingDB_E2E instead.`);
    }
  }
}
