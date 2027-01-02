# Agricultural Equipment Sharing Platform (AgriShare)

Full-stack agricultural machinery rental marketplace designed for rural Andhra Pradesh farmers, equipment owners, and platform administrators.

> **Status:** Academic / demonstration build with **simulated (mock) payments**. It is **not** deployed to public production and does not process real financial transactions.
> **Full Specification:** See the synchronized Software Requirements Specification in [SRS.md](SRS.md) (`FR-01` through `FR-22`).

---

## Main Features & User Roles

- **Public Marketplace:** Browse `8` active equipment categories, search and filter listings across all **28 Andhra Pradesh districts** (`ANDHRA_PRADESH_DISTRICTS`, including `Markapuram` and `Polavaram`) by keyword, category, district, price range, rental unit (`Daily` / `Hourly`), operator availability (`hasOperator`), and date availability, with server-side sorting and pagination.
- **Farmer:** Register/login, manage profile and password, check availability and server-side price breakdowns, request daily or hourly bookings, cancel eligible bookings (`Pending`/`Approved` pre-start), view booking status timelines and inspection logs, record simulated payments/deposit tracking with duplicate-payment protection, submit verified reviews on `Completed` bookings, and raise disputes.
- **Owner:** Register/login, manage equipment listings (CRUD, pause/resume/archive, up to 10 magic-byte validated gallery photos, compatible implements), configure maintenance blackout calendars, approve/reject/cancel booking requests, record handover and return inspections, settle refundable deposits, view deposit-excluded earnings, and raise booking disputes.
- **Admin:** Access platform governance dashboards (with explicit platform-wide vs. filtered KPI scope and AP vs. legacy non-AP district breakdown), verify equipment (`Pending -> Approved / Rejected`, read-only on `Archived`), manage categories with 4-status counts and deactivation guards, browse server-side paginated Verifications/Bookings/Payments tables (`10`/`20`/`50` rows), resolve disputes, and review district utilization analytics.

---

## Technology Stack (Verified from Project Files)

| Layer | Technologies & Versions |
| --- | --- |
| **Frontend** | Angular `^22.3.0` (`@angular/build` & `@angular/cli` `^22.3.1`), TypeScript `~6.0.2`, RxJS `~7.8.0`, Bootstrap `^5.3.9`, Bootstrap Icons `^1.13.2` |
| **Backend** | ASP.NET Core Web API (`.NET 10`, `net10.0`, SDK `10.0.405`), `Swashbuckle.AspNetCore` `10.3.1`, `Microsoft.AspNetCore.Authentication.JwtBearer` `10.0.16`, `BCrypt.Net-Next` `4.2.1` |
| **Data Access** | Entity Framework Core `10.0.16`, `Microsoft.EntityFrameworkCore.SqlServer` `10.0.16`, local `dotnet-ef` tool `10.0.16`, Microsoft SQL Server 2025 |
| **Testing & Tooling** | xUnit `2.9.3` (`xunit.runner.visualstudio` `3.1.5`), `Microsoft.NET.Test.Sdk` `18.13.0`, `Microsoft.AspNetCore.Mvc.Testing` `10.0.16`, `Microsoft.EntityFrameworkCore.Sqlite` `10.0.16`, `coverlet.collector` `6.0.4`, Vitest `^5.0.0`, `jsdom` `^31.0.0`, Playwright `^1.66.1`, Node.js `v24.15.0`, npm `11.12.1` |

> **SRS Alignment Notes:**
> - Early SRS drafts referenced .NET 8 and MySQL; the implemented application targets **`.NET 10`** with **EF Core `10.0.16`** on **Microsoft SQL Server 2025** (`AgriculturalEquipmentSharingDB`).
> - `8` active categories reconcile earlier SRS counts: `Tractors`, `Harvesters`, `Rotavators`, `Tillers`, `Sprayers`, `Seed Drills`, `Irrigation Pumps`, and `Threshers`.

---

## Architecture & Repository Layout

```text
AgriculturalEquipmentSharingPlatform/
├── SRS.md                                  # Synchronized Software Requirements Specification (FR-01 to FR-22)
├── README.md                               # Project overview, setup, testing, demo flow, and security notes
├── backend/
│   ├── README.md                           # Backend API contracts, schema, and EF Core guide
│   ├── AgriculturalEquipment.sln
│   ├── dotnet-tools.json                   # Local dotnet-ef 10.0.16 tool manifest
│   ├── AgriculturalEquipment.Domain/       # Entities, enums, BookingOverlapRules, exceptions, interfaces
│   ├── AgriculturalEquipment.DataAccess/   # ApplicationDbContext, SQL Server configs/migrations, repositories, seeders
│   ├── AgriculturalEquipment.Business/     # Services, BookingCompletionService, DTOs, BCrypt hasher, lifecycle rules
│   ├── AgriculturalEquipment.API/          # REST controllers, JWT auth, rate limiting, security headers, Swagger, middleware
│   └── AgriculturalEquipment.Tests/        # xUnit unit & integration tests (isolated SQLite test harness)
└── frontend/
    └── agricultural-equipment-ui/          # Angular 22 standalone SPA, Bootstrap 5 SCSS, Vitest & Playwright tests
```

**N-Tier Project Dependencies:**
- `AgriculturalEquipment.API` $\rightarrow$ `AgriculturalEquipment.Business`, `AgriculturalEquipment.DataAccess`
- `AgriculturalEquipment.Business` $\rightarrow$ `AgriculturalEquipment.Domain` (Dependency Inversion; no direct reference to `DataAccess`)
- `AgriculturalEquipment.DataAccess` $\rightarrow$ `AgriculturalEquipment.Domain`

**Database Tables (`AgriculturalEquipmentSharingDB`):**
Managed by EF Core SQL Server migrations (`20270102031204_InitialCreate` and `20270102034441_EnableReadCommittedSnapshot`, with Read Committed Snapshot Isolation enabled):
- `Users`, `EquipmentCategories`, `Equipment`, `EquipmentImages`, `EquipmentImplements`
- `AvailabilityBlocks`, `Bookings`, `BookingStatusHistories`, `HandoverLogs`, `PaymentRecords`
- `Reviews`, `Disputes`, `__EFMigrationsHistory`

---

## Prerequisites

- **.NET 10 SDK** (verified with `10.0.405`)
- **Microsoft SQL Server 2025** (`localhost`, Windows Authentication or least-privilege SQL login)
- **Node.js & npm** (verified with Node `v24.15.0`, npm `11.12.1`)
- **Playwright Chromium browser** (for optional isolated E2E runs)

---

## Installation & Configuration

### Backend (`ASP.NET Core Web API + SQL Server`)

1. Configure local secrets via `.NET User Secrets` inside `backend/AgriculturalEquipment.API` (never commit real credentials):

```powershell
cd backend/AgriculturalEquipment.API
dotnet user-secrets init
dotnet user-secrets set "ConnectionStrings:DefaultConnection" "Server=localhost;Database=AgriculturalEquipmentSharingDB;Trusted_Connection=True;TrustServerCertificate=True;"
dotnet user-secrets set "Jwt:Key" "<your-32-plus-char-jwt-signing-secret>"
dotnet user-secrets set "AdminSeed:Email" "<your-admin-email>"
dotnet user-secrets set "AdminSeed:Password" "<your-strong-admin-password>"
dotnet user-secrets set "AdminSeed:FullName" "Platform Admin"
dotnet user-secrets set "AdminSeed:District" "Guntur"
```

2. Restore the local EF Core tool and apply migrations (from `backend/`):

```powershell
cd backend
dotnet tool restore
dotnet tool run dotnet-ef database update --project AgriculturalEquipment.DataAccess/AgriculturalEquipment.DataAccess.csproj --startup-project AgriculturalEquipment.API/AgriculturalEquipment.API.csproj
```

3. Start the backend API (`http://127.0.0.1:5097`):

```powershell
cd backend
dotnet run --project AgriculturalEquipment.API/AgriculturalEquipment.API.csproj --launch-profile http -- --urls http://127.0.0.1:5097
```

- **Health check:** `http://127.0.0.1:5097/api/health`
- **Swagger UI:** `http://127.0.0.1:5097/swagger` — **enabled in Development** (`appsettings.Development.json`) and **disabled by default in Production** (`"Swagger": { "Enabled": false }` in `appsettings.json`).

On startup (when `Database:SeedOnStartup` is `true`), `DatabaseSeeder` ensures the 8 active equipment categories exist and safely creates or synchronizes the configured `AdminSeed` account without altering Farmer or Owner records.

To optionally seed idempotent Development demo users and listings (Development only, using your own secrets):

```powershell
dotnet user-secrets set "DemoSeed:Enabled" "true"
dotnet user-secrets set "DemoSeed:OwnerPassword" "<your-strong-demo-owner-password>"
dotnet user-secrets set "DemoSeed:FarmerPassword" "<your-strong-demo-farmer-password>"
```

### Frontend (`Angular 22`)

Install dependencies and start the development server (`http://localhost:4200`):

```powershell
cd frontend/agricultural-equipment-ui
npm install
npm start
```

- Local development configuration (`src/environments/environment.development.ts`) targets `http://127.0.0.1:5097`.
- **Production API URL:** `src/environments/environment.ts` currently holds the local placeholder `http://127.0.0.1:5097` and **must be replaced with your production HTTPS API URL** before deploying.
- Isolated E2E configuration (`src/environments/environment.e2e.ts`) targets `http://127.0.0.1:5098`.

---

## Testing & Verification

Latest verified results (Phase 1 production hardening complete):

| Suite | Command | Result |
| --- | --- | --- |
| **Backend (xUnit + SQLite)** | `dotnet test AgriculturalEquipment.Tests/AgriculturalEquipment.Tests.csproj` | **92/92 passed** (`0` failed, `0` skipped) |
| **Frontend TypeScript** | `npx tsc -p tsconfig.app.json --noEmit` & `npx tsc -p tsconfig.spec.json --noEmit` | **0 errors** |
| **Frontend Unit Tests (Vitest)** | `npm test -- --watch=false` | **57/57 passed** across **20 files** |
| **Angular Production Build** | `npm run build` | **PASS** (`588.38 kB` initial raw / `117.17 kB` transfer; existing `88.38 kB` warning over `500.00 kB` raw budget) |
| **Playwright E2E (isolated DB)** | `npx playwright test --workers=1 --reporter=line` *(see safety setup below)* | **12/12 passed** on previous isolated run (`AgriculturalEquipmentSharingDB_E2E`, ports `5098`/`4201`) |

### Backend Commands

```powershell
cd backend
dotnet build AgriculturalEquipment.sln
dotnet test AgriculturalEquipment.Tests/AgriculturalEquipment.Tests.csproj --verbosity minimal
```

### Frontend Commands

```powershell
cd frontend/agricultural-equipment-ui
npx tsc -p tsconfig.app.json --noEmit
npx tsc -p tsconfig.spec.json --noEmit
npm test -- --watch=false
npm run build
npx playwright test --list
```

### Isolated Playwright E2E Safety Requirements

Playwright specs register users, create/archive equipment, bookings, simulated payments, reviews, and disputes. A global safety guard (`e2e/global-setup.ts`) **blocks execution** unless `E2E_ALLOW_MUTATIONS=true`, and rejects port `5097` and the primary database name `AgriculturalEquipmentSharingDB`.

**Never run mutating E2E tests against the development database.** Use a separate database and dedicated ports:

1. Provision a disposable SQL Server database (e.g., `AgriculturalEquipmentSharingDB_E2E`) and apply EF Core migrations using `--connection`.
2. Start an isolated API on port `5098` (pointing to `AgriculturalEquipmentSharingDB_E2E`, `DemoSeed__Enabled=false`, CORS allowing `http://localhost:4201`, and a temporary `AdminSeed` account).
3. Start Angular with the E2E environment on port `4201`: `npm start -- --configuration=e2e --port 4201`.
4. Run Playwright with explicit isolated variables:

```powershell
cd frontend/agricultural-equipment-ui
$env:E2E_USE_EXTERNAL_SERVERS = "true"
$env:E2E_APP_BASE_URL = "http://localhost:4201"
$env:E2E_API_BASE_URL = "http://127.0.0.1:5098"
$env:E2E_DB_CONNECTION = "Server=localhost;Database=AgriculturalEquipmentSharingDB_E2E;Trusted_Connection=True;TrustServerCertificate=True;"
$env:E2E_ADMIN_EMAIL = "<isolated-e2e-admin-email>"
$env:E2E_ADMIN_PASSWORD = "<isolated-e2e-admin-password>"
$env:E2E_ALLOW_MUTATIONS = "true"
npx playwright test --workers=1 --reporter=line
```

---

## Academic Demo Workflow

Walk through these steps using your locally configured accounts and existing records:

1. **Public Marketplace (`/` → `/equipment`):** Showcase the 28 Andhra Pradesh district selector, category browsing, search filters, sorting, pagination, and Equipment Detail views.
2. **Authentication (`/register` → `/login`):** Highlight Farmer/Owner-only self-registration (no Admin option), semantic headings, phone validation, and password complexity hints.
3. **Farmer Portal (`/farmer`):** Present Overview KPIs (`Pending` vs. `Active rentals`), booking history and status timeline, simulated payment ledger & deposit tracking, and review/dispute eligibility.
4. **Owner Portal (`/owner`):** Present equipment management (gallery & implements), maintenance blackout calendar, booking approval/handover/return inspection workflow, FR-15 automatic completion explanation, and deposit-excluded earnings.
5. **Admin Portal (`/admin`):** Walk through Overview KPIs (platform-wide vs. filtered scopes, AP vs. legacy non-AP districts), paginated Verifications (`Read-only` on `Archived`), Bookings, and Payments tables, Categories management, Disputes center, and district utilization Analytics.

---

## Screenshots

Screenshots are not yet checked into this repository. Recommended captures to add later (e.g., under `docs/screenshots/`):

- `[Placeholder]` Public Home Page & Featured Equipment (Desktop & Mobile)
- `[Placeholder]` Equipment Catalog with Andhra Pradesh District & Filter Sidebar
- `[Placeholder]` Equipment Detail, Gallery, Blackout Calendar & Price Breakdown
- `[Placeholder]` Farmer Dashboard, Bookings Timeline & Simulated Payment Ledger
- `[Placeholder]` Owner Dashboard, Fleet Management & Handover/Return Inspection
- `[Placeholder]` Admin Overview, Paginated Verification Queue & Analytics

---

## Payment Simulation Disclaimer

AgriShare implements a **Simulated / Mock Payment System** (`MOCK-TXN-...`, `MOCK-DEP-...`, `MOCK-REF-...`) strictly for academic and demonstration workflows:

- No real money, UPI rails, bank accounts, or card credentials are processed or stored.
- Mock records support duplicate-payment prevention, simulated failure/retry testing, security deposit holds, deductions, and refund ledger entries.
- A live payment gateway integration with signed webhook verification is required before any real commercial use.

---

## Security Features & Production Deployment Limitations

**Implemented Security Controls:**
- BCrypt password hashing (`WorkFactor 11`) and JWT Bearer authentication validating issuer, audience, signing key (`>= 32` bytes outside Development), expiry, and server-side `token_version` revocation on logout/password change.
- Role-based authorization (`Farmer`, `Owner`, `Admin`) plus IDOR checks across bookings, inspections, payments, gallery images, and disputes.
- Password complexity (`8–100` chars with upper, lower, and digit) enforced on registration and password change (legacy logins preserved); tightened phone validation (`7–15` digits, rejects punctuation-only values).
- Fixed-window IP rate limiting (`AuthPolicy`) on registration and login returning HTTP `429` JSON `RATE_LIMITED`.
- HTTP security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, and scoped `Content-Security-Policy` headers), HSTS outside Dev/Testing, explicit proxy-only `ForwardedHeaders` handling (disabled unless `KnownProxies`/`KnownNetworks` are configured), and CORS without `AllowCredentials`.
- Parameterized EF Core LINQ queries (no raw SQL), magic-byte image upload validation (`<= 5 MB`, JPG/PNG/WebP, GUID filenames), protocol-relative (`//`, `/\`) and unsafe-scheme rejection on dispute evidence URLs, and a `timeout` fallback on `AuthService.initializeSession()`.

**Before Public Production Deployment:**
- Replace `src/environments/environment.ts` `apiBaseUrl` with your real HTTPS production API URL.
- Supply `Jwt:Key`, `ConnectionStrings:DefaultConnection` (least-privilege SQL login), `AdminSeed:*`, exact HTTPS `Cors:AllowedOrigins`, and proxy `ForwardedHeaders:KnownProxies`/`KnownNetworks` via secret manager or environment variables; keep `Swagger:Enabled=false`.
- Configure a reverse-proxy CSP for the Angular frontend, automated SQL Server backups/restore drills, external object storage for `wwwroot/uploads/equipment/`, centralized logging/monitoring, CI/CD deployment manifests, and a real payment gateway with webhook verification.

---

## Image Attribution

Third-party and generated equipment photo attributions are documented in [frontend/agricultural-equipment-ui/public/images/photos/ATTRIBUTIONS.md](frontend/agricultural-equipment-ui/public/images/photos/ATTRIBUTIONS.md) (keep this file alongside the photos).

---

## Additional Documentation

- Software Requirements Specification: [SRS.md](SRS.md)
- Backend API, schema, and migrations guide: [backend/README.md](backend/README.md)
- Frontend UI and styling architecture guide: [frontend/agricultural-equipment-ui/README.md](frontend/agricultural-equipment-ui/README.md)
