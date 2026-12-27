# Agricultural Equipment Sharing Platform — Backend API

ASP.NET Core Web API backend for the Agricultural Equipment Sharing Platform, built with a strict N-tier architecture on `.NET 10` (`net10.0`), Entity Framework Core `9.0.23`, and Pomelo MySQL (`9.0.0`) targeting MySQL 8 (`agricultural_equipment_db`).

---

## 1. Architecture & Dependency Flow

The solution follows **N-tier architecture with Dependency Inversion**:

```text
AgriculturalEquipment.API         ──▶ AgriculturalEquipment.Business
        │                                     │
        ▼                                     ▼
AgriculturalEquipment.DataAccess ──▶ AgriculturalEquipment.Domain
```

- **AgriculturalEquipment.Domain**: Entities (`BaseEntity`, `User`, `EquipmentCategory`, `Equipment`, `AvailabilityBlock`, `Booking`, `BookingStatusHistory`, `HandoverLog`, `PaymentRecord`, `Review`, `Dispute`), enums, domain exceptions (`AppException` hierarchy), and repository / `IUnitOfWork` interfaces.
- **AgriculturalEquipment.Business**: Service interfaces, service implementations (`AuthService`, `CategoryService`, `EquipmentService`, `AvailabilityService`, `BookingService`, `InspectionService`, `PaymentService`, `ReviewService`, `DisputeService`, `DashboardService`), `BCryptPasswordHasher`, DTOs, pricing/validation/state-transition rules. Does **not** depend on `DataAccess` or EF Core directly.
- **AgriculturalEquipment.DataAccess**: `ApplicationDbContext`, Fluent API entity configurations (`Configurations/`), repository & `UnitOfWork` implementations, EF Core migrations (`Migrations/`), and `DatabaseSeeder`.
- **AgriculturalEquipment.API**: REST controllers (`Controllers/`), `GlobalExceptionMiddleware`, JWT generation & revocation validation (`Security/`), CORS (`AngularDev`), Swagger/OpenAPI configuration, and DI composition root (`Program.cs`).
- **AgriculturalEquipment.Tests**: Automated xUnit unit tests (SQLite in-memory relational DB) and end-to-end HTTP integration tests (`WebApplicationFactory<Program>`).

---

## 2. Project Structure

```text
backend/
├── AgriculturalEquipment.sln
├── .config/dotnet-tools.json              # Local dotnet-ef 9.0.23 tool manifest
├── AgriculturalEquipment.Domain/
│   ├── Entities/
│   ├── Enums/
│   ├── Exceptions/
│   └── Interfaces/
├── AgriculturalEquipment.Business/
│   ├── DTOs/
│   ├── Interfaces/
│   ├── Mapping/
│   └── Services/
├── AgriculturalEquipment.DataAccess/
│   ├── Configurations/
│   ├── Data/
│   ├── Migrations/
│   └── Repositories/
├── AgriculturalEquipment.API/
│   ├── Controllers/
│   ├── Middleware/
│   ├── Security/
│   ├── appsettings.json
│   └── Program.cs
└── AgriculturalEquipment.Tests/
    ├── Infrastructure/
    ├── Unit/
    └── Integration/
```

---

## 3. Prerequisites

- **.NET SDK:** `10.0.x` (tested on `10.0.405`)
- **Database:** MySQL Server `8.0`+
- **EF Core CLI:** Included via local tool manifest (`dotnet tool restore` installs `dotnet-ef 9.0.23`)

---

## 4. Configuration (MySQL, JWT & Initial Admin)

Committed `appsettings.json` contains **placeholders only** — never commit real database credentials, JWT signing keys, or Admin passwords.

Configure secrets for local development using **User Secrets**, **Environment Variables**, or gitignored **`appsettings.Local.json`** / **`appsettings.Development.local.json`**:

### Option A: Using `dotnet user-secrets` (Recommended for Development)

```powershell
Set-Location "AgriculturalEquipmentSharingPlatform/backend/AgriculturalEquipment.API"
dotnet user-secrets init
dotnet user-secrets set "ConnectionStrings:DefaultConnection" "Server=localhost;Port=3306;Database=agricultural_equipment_db;User=<your_mysql_user>;Password=<your_mysql_password>;"
dotnet user-secrets set "Jwt:Key" "<your_random_signing_key_at_least_32_characters>"
dotnet user-secrets set "AdminSeed:Email" "admin@example.com"
dotnet user-secrets set "AdminSeed:Password" "<strong_admin_password>"
dotnet user-secrets set "AdminSeed:FullName" "Platform Admin"
dotnet user-secrets set "AdminSeed:District" "Guntur"
```

### Option B: Using Environment Variables

```powershell
$env:ConnectionStrings__DefaultConnection = "Server=localhost;Port=3306;Database=agricultural_equipment_db;User=<your_mysql_user>;Password=<your_mysql_password>;"
$env:Jwt__Key = "<your_random_signing_key_at_least_32_characters>"
$env:AdminSeed__Email = "admin@example.com"
$env:AdminSeed__Password = "<strong_admin_password>"
```

---

## 5. Database Creation & Migrations

1. Ensure your MySQL 8 server is running and create the database if needed (or let EF Core create `agricultural_equipment_db` when applying migrations):
   ```sql
   CREATE DATABASE IF NOT EXISTS agricultural_equipment_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
   ```
2. Restore the local EF Core CLI tool and apply migrations:
   ```powershell
   Set-Location "AgriculturalEquipmentSharingPlatform/backend"
   dotnet tool restore
   dotnet tool run dotnet-ef database update `
     --project AgriculturalEquipment.DataAccess/AgriculturalEquipment.DataAccess.csproj `
     --startup-project AgriculturalEquipment.API/AgriculturalEquipment.API.csproj
   ```
3. To generate future migrations:
   ```powershell
   dotnet tool run dotnet-ef migrations add <MigrationName> `
     --project AgriculturalEquipment.DataAccess/AgriculturalEquipment.DataAccess.csproj `
     --startup-project AgriculturalEquipment.API/AgriculturalEquipment.API.csproj `
     --output-dir Migrations
   ```

On startup (`Database:SeedOnStartup = true`), `DatabaseSeeder` automatically seeds default categories (`Tractors`, `Harvesters`, `Tillers`, `Sprayers`) if empty, and creates or synchronizes the initial Admin user **only when non-placeholder `AdminSeed:Email` and `AdminSeed:Password` are configured** (updating placeholder/changed credentials in-place without modifying Farmer or Owner accounts).

---

## 6. Running the API & Swagger

```powershell
Set-Location "AgriculturalEquipmentSharingPlatform/backend"
dotnet run --project AgriculturalEquipment.API/AgriculturalEquipment.API.csproj --launch-profile http -- --urls http://127.0.0.1:5097
```

- **Swagger UI:** `http://127.0.0.1:5097/swagger` (or default `http://localhost:5030/swagger` without `--urls`)
- **OpenAPI JSON:** `/swagger/v1/swagger.json`
- **Health check:** `GET /api/health`
- **CORS:** Configured for `http://localhost:4200` and `http://127.0.0.1:4200` (`Cors:AllowedOrigins`).

---

## 7. Authentication & Role Permissions

- **Password hashing:** BCrypt (`BCrypt.Net-Next`, work factor `11`); password hashes are never returned in API responses.
- **JWT tokens:** Signed with HMAC-SHA256 (`Jwt:Key` required in Production; ephemeral per-process key generated with a warning in Development if unset).
- **Secure logout:** `POST /api/auth/logout` increments `User.TokenVersion` in the database; `JwtBearerEvents.OnTokenValidated` verifies `token_version` against the DB on every authenticated request, immediately invalidating previously issued tokens.
- **Roles:**
  - `Farmer`: Search approved/available equipment, manage own bookings, initiate mock payments, submit reviews on own completed bookings, raise disputes on own bookings, view own Farmer dashboard.
  - `Owner`: Upload equipment images, create/update/pause/archive own equipment, manage maintenance blackouts, approve/reject/complete handover/return inspections & deposit settlements on own equipment bookings, raise disputes on own equipment bookings, view Owner dashboard.
  - `Owner`: Create/update/pause/resume/archive own equipment, manage maintenance/availability blocks, approve/reject/handover/return-inspect/complete bookings for own equipment, settle deposits, view Owner dashboard.
  - `Admin`: Manage categories, approve/reject pending equipment listings, view all bookings/payments/disputes, update/resolve disputes, view Admin analytics dashboard.

---

## 8. API Endpoint Reference

All endpoints wrap responses in `ApiResponse<T>`:
```json
{ "success": true, "message": "...", "data": { ... }, "errorCode": null, "errors": null }
```

### Auth (`/api/auth`)

| Method | Endpoint | Role | Request DTO | Response DTO | Key Validation Rules |
|--------|----------|------|-------------|--------------|----------------------|
| `POST` | `/api/auth/register` | Public | `RegisterRequestDto` | `ApiResponse<AuthResponseDto>` | `FullName` (2–120), valid unique `Email`, `Password` (min 6), `Role` in `Farmer\|Owner` (Admin blocked) |
| `POST` | `/api/auth/login` | Public | `LoginRequestDto` | `ApiResponse<AuthResponseDto>` | Valid `Email`, `Password`, optional `Role` must match active user |
| `POST` | `/api/auth/logout` | Authenticated | — | `ApiResponse<object>` | Increments `TokenVersion` to revoke active JWTs |
| `GET` | `/api/auth/me` | Authenticated | — | `ApiResponse<UserProfileDto>` | Requires valid non-revoked JWT |
| `PUT` | `/api/auth/profile` | Authenticated | `UpdateProfileRequestDto` | `ApiResponse<UserProfileDto>` | `FullName` (2–120) |
| `PUT` | `/api/auth/password` | Authenticated | `ChangePasswordRequestDto` | `ApiResponse<object>` | Verifies `CurrentPassword`, `NewPassword` min 6, revokes existing tokens |

### Categories (`/api/categories`)

| Method | Endpoint | Role | Request DTO | Response DTO | Key Validation Rules |
|--------|----------|------|-------------|--------------|----------------------|
| `GET` | `/api/categories` | Public | Query: `activeOnly` | `ApiResponse<IReadOnlyList<CategoryDto>>` | Computes approved listing counts from DB |
| `POST` | `/api/categories` | `Admin` | `CreateCategoryRequestDto` | `ApiResponse<CategoryDto>` | Unique `Name` (2–80) |
| `PUT` | `/api/categories/{id}` | `Admin` | `UpdateCategoryRequestDto` | `ApiResponse<CategoryDto>` | Unique `Name`, valid `id` |

### Equipment (`/api/equipment`)

| Method | Endpoint | Role | Request DTO | Response DTO | Key Validation Rules |
|--------|----------|------|-------------|--------------|----------------------|
| `GET` | `/api/equipment` | Public | Query: `EquipmentSearchQueryDto` | `ApiResponse<PagedResult<EquipmentDto>>` | Approved & available only; supports `hasOperator`, `MaxPrice >= MinPrice`, and `StartDate` + `EndDate` availability filtering |
| `GET` | `/api/equipment/{id}` | Public / Owner / Admin | — | `ApiResponse<EquipmentDto>` | Unapproved/paused visible only to owning Owner or Admin |
| `GET` | `/api/equipment/mine` | `Owner, Admin` | — | `ApiResponse<IReadOnlyList<EquipmentDto>>` | Scoped to authenticated user's `OwnerId` |
| `GET` | `/api/equipment/admin` | `Admin` | Query: `status` | `ApiResponse<IReadOnlyList<EquipmentDto>>` | Optional verification status filter |
| `POST` | `/api/equipment/upload-image` | `Owner, Admin` | Multipart `IFormFile` (`file`) | `ApiResponse<EquipmentImageUploadDto>` | Validates JPG/PNG/WebP magic bytes (`<= 5 MB`), saves to `wwwroot/uploads/equipment/`, returns `/uploads/equipment/...` |
| `POST` | `/api/equipment` | `Owner, Admin` | `CreateEquipmentRequestDto` | `ApiResponse<EquipmentDto>` | `BaseRent > 0`, `OperatorFee >= 0`, `Deposit >= 0`, valid `CategoryId`, valid HTTP/relative `Image`; created as `Pending` |
| `PUT` | `/api/equipment/{id}` | `Owner` | `UpdateEquipmentRequestDto` | `ApiResponse<EquipmentDto>` | Ownership enforced (`403` IDOR check); archived listings immutable |
| `PATCH` | `/api/equipment/{id}/availability` | `Owner` | `UpdateEquipmentAvailabilityStatusDto` | `ApiResponse<EquipmentDto>` | Ownership enforced; archived cannot resume |
| `DELETE` | `/api/equipment/{id}` | `Owner, Admin` | — | `ApiResponse<EquipmentDto>` | Archives listing; rejects if pending/approved/in-use bookings exist |
| `PATCH` | `/api/equipment/{id}/verify` | `Admin` | `VerifyEquipmentRequestDto` | `ApiResponse<EquipmentDto>` | `Status` in `Approved\|Rejected` |
| `GET` | `/api/equipment/{id}/reviews` | Public | — | `ApiResponse<IReadOnlyList<ReviewDto>>` | Equipment must exist |
| `GET` | `/api/equipment/{id}/availability-blocks` | Public | — | `ApiResponse<IReadOnlyList<AvailabilityBlockDto>>` | Equipment must exist |
| `GET` | `/api/equipment/{id}/availability/check` | Public | Query: `startDate`, `endDate` | `ApiResponse<AvailabilityCheckResultDto>` | `endDate >= startDate`, checks active bookings + blackouts |

### Availability & Maintenance (`/api/availability`)

| Method | Endpoint | Role | Request DTO | Response DTO | Key Validation Rules |
|--------|----------|------|-------------|--------------|----------------------|
| `GET` | `/api/availability/mine` | `Owner` | — | `ApiResponse<IReadOnlyList<AvailabilityBlockDto>>` | Scoped to owner's equipment |
| `POST` | `/api/availability` | `Owner` | `CreateAvailabilityBlockRequestDto` | `ApiResponse<AvailabilityBlockDto>` | Ownership enforced; `EndDate >= StartDate`; rejects overlapping blocks or overlapping `Approved`/`InUse` bookings |
| `PUT` | `/api/availability/{id}` | `Owner` | `UpdateAvailabilityBlockRequestDto` | `ApiResponse<AvailabilityBlockDto>` | Ownership enforced; overlap checks re-applied |
| `DELETE` | `/api/availability/{id}` | `Owner` | — | `ApiResponse<object>` | Ownership enforced |

### Bookings & Inspections (`/api/bookings`)

| Method | Endpoint | Role | Request DTO | Response DTO | Key Validation Rules |
|--------|----------|------|-------------|--------------|----------------------|
| `GET` | `/api/bookings/price-breakdown` | Public | Query: `equipmentId`, `startDate`, `endDate`, `includeOperator` | `ApiResponse<BookingPriceBreakdownDto>` | `endDate >= startDate`, inclusive days <= 365 |
| `POST` | `/api/bookings` | `Farmer` | `CreateBookingRequestDto` | `ApiResponse<BookingDto>` | Serializable transaction; `StartDate >= today`, `EndDate >= StartDate`, approved & available, rejects booking overlaps & maintenance blackouts |
| `GET` | `/api/bookings/{id}` | Authenticated | — | `ApiResponse<BookingDto>` | Farmer of booking, Owner of equipment, or Admin only (`403` otherwise) |
| `GET` | `/api/bookings/farmer` | `Farmer` | — | `ApiResponse<IReadOnlyList<BookingDto>>` | Scoped to authenticated Farmer |
| `GET` | `/api/bookings/owner` | `Owner` | — | `ApiResponse<IReadOnlyList<BookingDto>>` | Scoped to authenticated Owner's equipment |
| `GET` | `/api/bookings/admin` | `Admin` | — | `ApiResponse<IReadOnlyList<BookingDto>>` | All bookings |
| `POST` | `/api/bookings/{id}/approve` | `Owner` | — | `ApiResponse<BookingDto>` | Serializable transaction; `Pending -> Approved`; re-checks approved booking & blackout overlaps |
| `POST` | `/api/bookings/{id}/reject` | `Owner` | `BookingDecisionRequestDto` | `ApiResponse<BookingDto>` | `Pending -> Rejected`; records `DepositRefund` (`MockBookingRefund`) if already paid |
| `POST` | `/api/bookings/{id}/cancel` | `Farmer, Owner, Admin` | `BookingDecisionRequestDto` | `ApiResponse<BookingDto>` | Allowed from `Pending` or `Approved` only (`403` for unrelated users); records `DepositRefund` (`MockBookingRefund`) if already paid |
| `POST` | `/api/bookings/{id}/complete` | `Owner, Admin` | — | `ApiResponse<BookingDto>` | `Returned -> Completed` |
| `POST` | `/api/bookings/{id}/handover` | `Owner` | `CreateHandoverRequestDto` | `ApiResponse<HandoverLogDto>` | `Approved -> InUse`; `MeterReading >= 0`; single handover per booking |
| `POST` | `/api/bookings/{id}/return-inspection` | `Owner` | `CreateReturnInspectionRequestDto` | `ApiResponse<HandoverLogDto>` | `InUse -> Returned`; `MeterReading >= handover.MeterReading`; `LateFee >= 0`; `DamageDescription` required if `DamageReported`; updates `Booking.TotalAmount` |
| `GET` | `/api/bookings/{id}/inspections` | Authenticated | — | `ApiResponse<IReadOnlyList<HandoverLogDto>>` | Farmer, Owner, or Admin of booking |
| `GET` | `/api/bookings/{id}/payments` | Authenticated | — | `ApiResponse<IReadOnlyList<PaymentRecordDto>>` | Farmer, Owner, or Admin of booking |

### Mock Payments (`/api/payments`)

> **Important:** All payment endpoints implement a **mock payment simulation** only. No real payment gateway or card/bank credentials are integrated or stored.

| Method | Endpoint | Role | Request DTO | Response DTO | Key Validation Rules |
|--------|----------|------|-------------|--------------|----------------------|
| `POST` | `/api/payments/mock` | `Farmer` | `InitiatePaymentRequestDto` | `ApiResponse<PaymentRecordDto>` | Booking belongs to Farmer; cannot pay `Rejected`/`Cancelled`; prevents duplicate paid primary payment (`409`); supports `SimulateFailure` |
| `POST` | `/api/payments/deposit-settlement` | `Owner, Admin` | `DepositSettlementRequestDto` | `ApiResponse<PaymentRecordDto>` | Eligible when `Returned`/`Completed` and primary payment `Paid`; `DeductionAmount <= SecurityDepositAmount`; prevents duplicate settlement (`409`) |
| `GET` | `/api/payments/my` | Authenticated | — | `ApiResponse<IReadOnlyList<PaymentRecordDto>>` | Scoped to Farmer/Owner bookings |
| `GET` | `/api/payments/admin` | `Admin` | — | `ApiResponse<IReadOnlyList<PaymentRecordDto>>` | All payment records |

### Reviews & Disputes (`/api/reviews`, `/api/disputes`)

| Method | Endpoint | Role | Request DTO | Response DTO | Key Validation Rules |
|--------|----------|------|-------------|--------------|----------------------|
| `POST` | `/api/reviews` | `Farmer` | `CreateReviewRequestDto` | `ApiResponse<ReviewDto>` | Farmer owns booking, status `Completed`, `Rating` 1–5, 1 review per booking; recalculates `Equipment.AverageRating` & `ReviewCount` |
| `GET` | `/api/reviews/my` | `Farmer` | — | `ApiResponse<IReadOnlyList<ReviewDto>>` | Farmer's submitted reviews |
| `POST` | `/api/disputes` | `Farmer, Owner` | `CreateDisputeRequestDto` | `ApiResponse<DisputeDto>` | Booking's Farmer or Equipment Owner only (`403` otherwise); validates `Reason` and HTTP/relative `EvidenceUrls` |
| `GET` | `/api/disputes/my` | `Farmer, Owner` | — | `ApiResponse<IReadOnlyList<DisputeDto>>` | Disputes involving current user |
| `GET` | `/api/disputes/{id}` | Authenticated | — | `ApiResponse<DisputeDto>` | Involved Farmer/Owner or Admin only |
| `GET` | `/api/disputes` | `Admin` | Query: `status` | `ApiResponse<IReadOnlyList<DisputeDto>>` | Optional `DisputeStatus` filter |
| `PATCH` | `/api/disputes/{id}` | `Admin` | `UpdateDisputeRequestDto` | `ApiResponse<DisputeDto>` | Updates `Status` & `ResolutionNotes`; sets `ResolvedByUserId` and `ResolvedAt` |

### Dashboards (`/api/dashboards`)

| Method | Endpoint | Role | Request DTO | Response DTO | Notes |
|--------|----------|------|-------------|--------------|-------|
| `GET` | `/api/dashboards/farmer` | `Farmer` | Query: `DashboardFilterDto` | `ApiResponse<FarmerDashboardDto>` | Live DB aggregates (`startDate`, `endDate`, `district` filters) |
| `GET` | `/api/dashboards/owner` | `Owner` | Query: `DashboardFilterDto` | `ApiResponse<OwnerDashboardDto>` | Live equipment utilization, maintenance schedules, earnings, pending settlements |
| `GET` | `/api/dashboards/admin` | `Admin` | Query: `DashboardFilterDto` | `ApiResponse<AdminDashboardDto>` | Live user/equipment/booking/revenue/dispute stats & district utilization |

---

## 9. Running Tests

```powershell
Set-Location "AgriculturalEquipmentSharingPlatform/backend"
dotnet test AgriculturalEquipment.Tests/AgriculturalEquipment.Tests.csproj --verbosity normal
```

Tests run against isolated in-memory **SQLite** databases (`SqliteUnitContext` and `CustomWebApplicationFactory`) so development/production MySQL data is never touched.

---

## 10. Known Limitations

- **Mock Payments Only:** No real UPI, Razorpay, Stripe, or banking integration exists; `PaymentRecords` record simulated transactions (`MOCK-TXN-*` / `MOCK-DEP-*` / `MOCK-REF-*`).
- **Pomelo / EF Core Alignment on .NET 10:** `Pomelo.EntityFrameworkCore.MySql` `9.0.0` (the latest stable Pomelo release) targets EF Core `9.0.x`, so EF Core packages are pinned to `9.0.23` while all projects target `net10.0`. `MySqlConnector` is explicitly pinned to `2.6.2` to remediate advisory `GHSA-473q-m89c-ghf8`.
- **Single-Instance JWT Revocation via DB `TokenVersion`:** `Logout` increments `User.TokenVersion` in the database, requiring a fast DB lookup during `OnTokenValidated` (rather than external Redis/token cache).
- **Angular Frontend Integration Completed:** The Angular 22 frontend (`../frontend/agricultural-equipment-ui`) is integrated with all backend APIs across Phases 1–8, standardized on the 28 Andhra Pradesh districts, and covered by Vitest unit and Playwright E2E suites.
- **Image Uploads & Duration Granularity:** Equipment listings support single JPG/PNG/WebP uploads (`<= 5 MB`) stored in `wwwroot/uploads/equipment/` or image URLs (multi-image galleries and dedicated implements tables are not modeled); rentals use inclusive calendar-day durations rather than hourly slots.
