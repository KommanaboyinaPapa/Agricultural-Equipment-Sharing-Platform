# Agricultural Equipment Sharing Platform (AgriShare)

Full-stack agricultural machinery rental marketplace designed for rural Andhra Pradesh farmers, equipment owners, and platform administrators. Built with **Angular 22**, **Bootstrap 5**, **ASP.NET Core Web API (.NET 10)**, **Entity Framework Core 9**, and **MySQL 8**.

---

## Architecture & Repository Layout

```text
AgriculturalEquipmentSharingPlatform/
├── backend/
│   ├── AgriculturalEquipment.sln
│   ├── AgriculturalEquipment.Domain/       # Entities, enums, domain exceptions, repository interfaces
│   ├── AgriculturalEquipment.DataAccess/   # ApplicationDbContext, EF configurations, MySQL migrations, repositories, seeder
│   ├── AgriculturalEquipment.Business/     # Services, DTOs, pricing/overlap/lifecycle rules
│   ├── AgriculturalEquipment.API/          # REST controllers, JWT auth, Swagger, static uploads, global exception middleware
│   └── AgriculturalEquipment.Tests/        # xUnit unit & integration tests (isolated SQLite test harness)
└── frontend/
    └── agricultural-equipment-ui/          # Angular 22 SPA, Bootstrap 5 UI, Vitest unit tests, Playwright E2E tests
```

> **Note on .NET target version:** While early project specifications referenced .NET 8, this solution targets **`.NET 10` (`net10.0`)** with EF Core 9 and Pomelo MySQL 9.

---

## Prerequisites

- **.NET 10 SDK**
- **MySQL 8** (`agricultural_equipment_db`)
- **Node.js & npm** (for Angular 22 CLI, Vitest, and Playwright)
- **Playwright Chromium browser** (installed for `frontend/agricultural-equipment-ui`)

---

## Backend Setup (`ASP.NET Core Web API + MySQL`)

1. Configure local secrets in `backend/AgriculturalEquipment.API` using `.NET User Secrets` (never commit real credentials):

```powershell
cd backend/AgriculturalEquipment.API
dotnet user-secrets init
dotnet user-secrets set "ConnectionStrings:DefaultConnection" "Server=localhost;Port=3306;Database=agricultural_equipment_db;User=<db_user>;Password=<db_password>;"
dotnet user-secrets set "Jwt:Key" "<your-32-plus-char-jwt-signing-secret>"
dotnet user-secrets set "AdminSeed:Email" "<your-admin-email>"
dotnet user-secrets set "AdminSeed:Password" "<your-strong-admin-password>"
dotnet user-secrets set "AdminSeed:FullName" "Platform Admin"
dotnet user-secrets set "AdminSeed:District" "Guntur"
```

2. Apply Entity Framework Core migrations to MySQL (from `backend/`):

```powershell
dotnet tool restore
dotnet tool run dotnet-ef database update --project AgriculturalEquipment.DataAccess --startup-project AgriculturalEquipment.API
```

3. Run the backend API (`http://127.0.0.1:5097`, or `http://localhost:5030` with the default `http` profile):

```powershell
dotnet run --project AgriculturalEquipment.API/AgriculturalEquipment.API.csproj --launch-profile http -- --urls http://127.0.0.1:5097
```

- **Swagger UI:** `http://127.0.0.1:5097/swagger`
- **Health check:** `http://127.0.0.1:5097/api/health`

On startup (when `Database:SeedOnStartup` is enabled), `DatabaseSeeder` seeds the 4 starter categories (`Tractors`, `Harvesters`, `Tillers`, `Sprayers`) if empty and safely creates or synchronizes the configured `AdminSeed` account without altering Farmer or Owner records.

---

## Frontend Setup (`Angular 22`)

1. Install packages and start the development server (`http://localhost:4200`):

```powershell
cd frontend/agricultural-equipment-ui
npm install
npm start
```

The Angular development environment (`src/environments/environment.ts`) connects to `http://127.0.0.1:5097`.

---

## Key Platform Capabilities

- **Roles & Security:** Farmer, Owner, and Admin role-based authorization (`Admin` self-registration blocked), BCrypt password hashing, JWT Bearer tokens with `district` and `token_version` claims, logout token invalidation, and IDOR checks across bookings, inspections, payments, and disputes.
- **Location Standard:** Shared `ANDHRA_PRADESH_DISTRICTS` constant across all 28 Andhra Pradesh districts (including `Markapuram` and `Polavaram`) on Home, Catalog, Registration, Profile, Owner, Farmer, and Admin views.
- **Equipment & Uploads:** Category management, equipment verification (`Pending -> Approved / Rejected`), keyword/category/district/price/operator (`hasOperator`)/date-availability search with sorting and pagination, plus validated JPG/PNG/WebP image upload (`POST /api/equipment/upload-image`, max 5 MB) served from `/uploads/equipment/`.
- **Bookings & Inspections:** Server-side price breakdown, maintenance blackout calendars, serializable transaction overlap checks, lifecycle transitions (`Pending -> Approved -> InUse -> Returned -> Completed`, plus `Rejected` and `Cancelled`), handover & return meter/damage/late-fee inspections.
- **Mock Payments & Settlements:** Simulated payment workflow only (`MOCK-TXN-...` / `MOCK-DEP-...` / `MOCK-REF-...`). Supports primary booking payment, duplicate payment conflict prevention, deposit settlement deductions, and automatic mock refund creation when an already-paid booking is cancelled or rejected. Does not integrate a live payment gateway or collect card details.
- **Reviews, Disputes & Dashboards:** Verified completed-booking reviews updating average equipment ratings, Farmer and Owner booking disputes with Admin resolution, and live database-backed Farmer, Owner, and Admin analytics.

---

## Testing Commands

### Backend Unit & Integration Tests

```powershell
cd backend
dotnet build AgriculturalEquipment.sln
dotnet test AgriculturalEquipment.Tests/AgriculturalEquipment.Tests.csproj --verbosity normal
```

### Frontend Production Build & Unit Tests

```powershell
cd frontend/agricultural-equipment-ui
npm run build
npm test -- --watch=false
```

### End-to-End Playwright Suite (Live API + Angular Dev Server + MySQL)

Playwright automatically starts both the backend API (`http://127.0.0.1:5097`) and Angular dev server (`http://localhost:4200`) unless reused:

```powershell
cd frontend/agricultural-equipment-ui
npx playwright test --workers=1 --reporter=list
npx playwright test --reporter=list
```

To also run live Admin E2E verification scenarios against your seeded Admin account, set environment variables in your shell session before running Playwright:

```powershell
$env:E2E_ADMIN_EMAIL = "<configured-admin-email>"
$env:E2E_ADMIN_PASSWORD = "<configured-admin-password>"
npx playwright test --reporter=list
```

---

## Further Documentation

- Backend architecture, endpoints, and schema notes: [backend/README.md](backend/README.md)
