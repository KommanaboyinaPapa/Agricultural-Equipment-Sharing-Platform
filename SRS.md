# Software Requirements Specification (SRS)
## Project 51: AgriShare – Agricultural Equipment Sharing Platform

**Document Status:** Synchronized with Current Implementation  
**Repository:** [https://github.com/KommanaboyinaPapa/Agricultural-Equipment-Sharing-Platform](https://github.com/KommanaboyinaPapa/Agricultural-Equipment-Sharing-Platform)  
**Target Region:** All 28 Districts of Andhra Pradesh  
**Payment Mode:** Simulated / Mock Payment Ledger Only (No Live Payment Gateway)

---

## 1. Introduction

### 1.1 Problem Statement
Small and marginal farmers frequently lack capital to purchase specialized agricultural machinery (tractors, harvesters, rotavators, boom sprayers, seed drills, irrigation pumps, and threshers) that are only needed during peak seasonal windows such as land preparation, sowing, crop protection, and harvest. Meanwhile, local equipment owners experience idle machinery capacity between farm schedules and rely on informal phone coordination without standardized pricing, maintenance conflict checks, handover/return condition logs, or deposit tracking.

**AgriShare** provides a structured peer-to-peer digital rental marketplace that connects local agricultural machinery owners and farmers across Andhra Pradesh with verified listings, transparent server-calculated rental charges, strict double-booking prevention, inspection accountability, and administrative governance.

### 1.2 Objectives
1. Connect Farmers, Equipment Owners, and Platform Administrators through role-secured workspaces.
2. Standardize equipment discovery across all **28 districts of Andhra Pradesh** using a single canonical district dataset (`ANDHRA_PRADESH_DISTRICTS`).
3. Ensure listing quality through an Admin verification workflow before public catalog exposure.
4. Guarantee schedule integrity across approved bookings, active rentals, and owner maintenance blackouts using half-open interval overlap checks and serializable booking transactions.
5. Enforce server-side rental pricing (`Daily` and `Hourly`), mandatory meter-reading handover/return inspections, and automatic booking completion (`FR-15`) after return inspection and final settlement.
6. Provide simulated payment tracking, verified completed-rental reviews, dispute escalation, and database-backed dashboards.

### 1.3 Scope & Category Reconciliation
The platform covers public equipment discovery and role-gated workflows (`Farmer`, `Owner`, `Admin`) for end-to-end seasonal machinery rentals:
- **Included in Scope:** Account registration, JWT authentication with server-side session revocation, user profile & district/village management, multi-image machinery galleries (up to 10 images per listing) and compatible implements, public filtered/paginated search, availability calendars, server pricing, booking lifecycle state machine, handover & return inspections, simulated payment/deposit settlement ledger, ratings/reviews, booking disputes, and analytics dashboards.
- **Out of Scope:** Live payment gateway integration (Razorpay, Stripe, live UPI rails, card processing), GPS telematics streaming, and multi-state expansion outside Andhra Pradesh.
- **Equipment Category Count Reconciliation:** Original project drafts referenced `6` deliverables while naming `7` machinery types (`Tractor`, `Harvester`, `Rotavator`, `Sprayer`, `Seed Drill`, `Irrigation Pump`, `Thresher`). The implemented platform reconciles this cleanly in `DatabaseSeeder` by seeding **8 active pluralized categories** so every named SRS equipment type plus pre-existing `Tillers` is preserved:
  1. `Tractors` (`bi-truck`)
  2. `Harvesters` (`bi-grid-3x3`)
  3. `Rotavators` (`bi-disc`)
  4. `Tillers` (`bi-gear-wide-connected`)
  5. `Sprayers` (`bi-moisture`)
  6. `Seed Drills` (`bi-ui-checks-grid`)
  7. `Irrigation Pumps` (`bi-droplet`)
  8. `Threshers` (`bi-cpu`)

---

## 2. Actual Technology Stack & Version Alignment

| Layer | Implemented Technology | Version / Notes |
|-------|------------------------|-----------------|
| **Frontend Framework** | Angular (`@angular/core`, `@angular/router`, `@angular/forms`) | `^22.3.0` (Standalone Components, Signals, lazy-loaded routes) |
| **Frontend Styling & Icons** | HTML5, SCSS, Bootstrap 5, Bootstrap Icons | `bootstrap` `^5.3.9` (modular SCSS), `bootstrap-icons` `^1.13.2` (`.woff2`) |
| **Frontend Language & Testing** | TypeScript, Vitest, Playwright | `typescript` `~6.0.2`, `vitest` `^5.0.0`, `@playwright/test` `^1.66.1` |
| **Backend Runtime & API** | ASP.NET Core Web API | `.NET 10` (`net10.0`, SDK `10.0.405`) |
| **ORM & Database Provider** | Entity Framework Core + SQL Server Provider | `Microsoft.EntityFrameworkCore.SqlServer` `10.0.16` |
| **Relational Database** | Microsoft SQL Server 2025 | Database `AgriculturalEquipmentSharingDB` (Read Committed Snapshot enabled) |
| **Authentication & Hashing** | JWT Bearer (`Microsoft.AspNetCore.Authentication.JwtBearer`) + BCrypt (`BCrypt.Net-Next`) | EF/ASP.NET `10.0.16`, BCrypt `4.2.1` (`WorkFactor 11`) |
| **API Documentation** | Swagger / OpenAPI (`Swashbuckle.AspNetCore`) | `10.3.1` (`/swagger`, `/swagger/v1/swagger.json`) |
| **Source Control** | Git & GitHub | Branch `main` |

> **Stack Evolution Note:** Early project templates referenced `.NET 8` and MySQL. The current production-ready codebase runs on **`.NET 10` (`net10.0`)** with **Entity Framework Core `10.0.16`** and **Microsoft SQL Server 2025** (`AgriculturalEquipmentSharingDB`). All setup instructions, column types, migrations, and configurations in this SRS reflect the SQL Server 2025 and `.NET 10` implementation.

---

## 3. System Architecture (Four-Project N-Tier)

The backend solution (`backend/AgriculturalEquipment.sln`) implements a strict **four-project N-Tier architecture** with Dependency Inversion, plus a dedicated xUnit test project (`AgriculturalEquipment.Tests`):

```text
+-------------------------------------------------------------------------+
|               Angular 22 SPA (frontend/agricultural-equipment-ui)       |
|   HTML5 · SCSS · Bootstrap 5 · Bootstrap Icons · JWT Interceptor        |
+------------------------------------+------------------------------------+
                                     | HTTPS / HTTP REST JSON (ApiResponse<T>)
                                     v
+-------------------------------------------------------------------------+
|  1. AgriculturalEquipment.API (.NET 10 ASP.NET Core Web API)            |
|     - Controllers (8 API controllers) · Swagger/OpenAPI · CORS          |
|     - GlobalExceptionMiddleware · JwtTokenGenerator · Static Uploads    |
+-------------------+-----------------------------------+-----------------+
                    |                                   |
                    v                                   v
+-----------------------------------+   +---------------------------------+
| 2. AgriculturalEquipment.Business |   | 3. AgriculturalEquipment.       |
|    - Service Interfaces & Impls   |   |    DataAccess                   |
|    - BookingCompletionService     |   |    - ApplicationDbContext       |
|    - DTOs & DtoMapper             |   |    - EF Entity Configurations   |
|    - BCryptPasswordHasher         |   |    - Repositories & UnitOfWork  |
|    (No reference to DataAccess)   |   |    - SQL Server Migrations      |
+-------------------+---------------+   |    - DatabaseSeeder / DemoSeed  |
                    |                   +----------------+----------------+
                    |                                    |
                    +----------------+-------------------+
                                     v
+-------------------------------------------------------------------------+
|  4. AgriculturalEquipment.Domain (.NET 10 Class Library)                |
|     - Domain Entities · Enums · BookingOverlapRules                     |
|     - AppException Hierarchy · IRepository / IUnitOfWork Contracts      |
+------------------------------------+------------------------------------+
                                     |
                                     v
+-------------------------------------------------------------------------+
|  Microsoft SQL Server 2025 (AgriculturalEquipmentSharingDB)             |
+-------------------------------------------------------------------------+
```

**Verified Project Dependency References:**
- `AgriculturalEquipment.API` $\rightarrow$ `AgriculturalEquipment.Business`, `AgriculturalEquipment.DataAccess`
- `AgriculturalEquipment.Business` $\rightarrow$ `AgriculturalEquipment.Domain` (strict Dependency Inversion; Business logic has no compile-time reference to EF Core or DataAccess)
- `AgriculturalEquipment.DataAccess` $\rightarrow$ `AgriculturalEquipment.Domain`
- `AgriculturalEquipment.Domain` $\rightarrow$ Zero project dependencies
- `AgriculturalEquipment.Tests` $\rightarrow$ References all 4 layers (xUnit + isolated SQLite relational test harness + `WebApplicationFactory<Program>`)

---

## 4. User Roles, Security & Regional Standard

### 4.1 User Roles & Capabilities
| Role | Access Scope |
|------|--------------|
| **Public (Anonymous)** | View landing page (`/`) and equipment catalog (`/equipment`), inspect approved equipment details (`/equipment/:id`), check price breakdowns and date/time availability, view equipment reviews, register (`Farmer` or `Owner`), log in. |
| **Farmer** | Manage own profile/password (`/profile`), access Farmer Portal (`/farmer`), create bookings (`Daily` or `Hourly`), view own bookings/timeline/inspections/payments, cancel pre-start bookings, initiate simulated mock payments, submit reviews on own completed bookings, raise and track disputes. |
| **Owner** | Manage own profile/password (`/profile`), access Owner Portal (`/owner`), create/update/pause/resume/archive equipment listings, upload and reorder equipment gallery images (up to 10), configure compatible implements, manage maintenance/owner blackout calendars, approve/reject/cancel incoming bookings, perform handover and return inspections, settle deposits, raise/view disputes, view fleet earnings & utilization. |
| **Admin** | Cannot self-register; seeded safely via `AdminSeed` configuration. Access Admin Portal (`/admin`), approve/reject pending equipment listings with verification notes, create/edit/toggle equipment categories, view all platform bookings & cancel eligible reservations, audit all payment records, filter/resolve/dismiss disputes with resolution notes, view platform-wide utilization and revenue analytics. |

### 4.2 Authentication & Security Architecture
- **Password Security:** `BCryptPasswordHasher` hashes passwords using `BCrypt.Net-Next` (`WorkFactor 11`); plaintext passwords are never persisted, and `PasswordHash` is excluded from all API DTOs.
- **JWT Bearer Tokens:** Signed using HMAC-SHA256 (`JwtOptions`: configurable `Issuer`, `Audience`, `Key` >= 32 bytes, `ExpirationMinutes` default `120`). Claims include standard user ID (`sub` / `NameIdentifier`), `email`, `name`, `role`, optional `district`, optional `village`, and `token_version`.
- **Stateful Token Revocation:** `POST /api/auth/logout` and `PUT /api/auth/password` increment `Users.TokenVersion`. `JwtBearerEvents.OnTokenValidated` verifies `token_version` and `IsActive` against the database on every protected request.
- **Authorization & IDOR Prevention:** Role attributes (`[Authorize(Roles = "...")]`) combine with service-layer ownership checks (`equipment.OwnerId == currentUserId`, `booking.FarmerId == currentUserId`, involved booking parties on disputes/inspections/payments).
- **Frontend Protection:** `authGuard`, `roleGuard`, and `jwtInterceptor` enforce route access, attach Bearer tokens cleanly on API calls, and redirect on `401` session expiration.

### 4.3 Canonical Andhra Pradesh District Dataset
All UI selectors and search filters share the immutable constant `ANDHRA_PRADESH_DISTRICTS` (`frontend/agricultural-equipment-ui/src/app/constants/districts.ts`) containing **28 districts**:
`Alluri Sitharama Raju`, `Anakapalli`, `Ananthapuramu`, `Annamayya`, `Bapatla`, `Chittoor`, `Dr. B.R. Ambedkar Konaseema`, `East Godavari`, `Eluru`, `Guntur`, `Kakinada`, `Krishna`, `Kurnool`, `Markapuram`, `Nandyal`, `NTR`, `Palnadu`, `Parvathipuram Manyam`, `Polavaram`, `Prakasam`, `Sri Potti Sriramulu Nellore`, `Sri Sathya Sai`, `Srikakulam`, `Tirupati`, `Visakhapatnam`, `Vizianagaram`, `West Godavari`, and `YSR Kadapa`.

---

## 5. Functional Requirements (FR-01 to FR-22)

| ID | Requirement | Implemented Behavior & Verification Evidence |
|----|-------------|-----------------------------------------------|
| **FR-01** | **User Registration** | `POST /api/auth/register` registers `Farmer` and `Owner` accounts (`Admin` self-registration blocked with validation/error); captures `FullName`, unique normalized `Email`, optional `PhoneNumber`, `District`, `Village`, and BCrypt-hashed `Password`. Frontend reactive validation & API error alerts in `Auth`. |
| **FR-02** | **Authentication and JWT** | `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `PUT /api/auth/profile`, `PUT /api/auth/password`. Emits signed JWT containing user ID, email, name, role, district, village, expiry, and `token_version`. Returns `401` for invalid credentials or revoked/expired tokens. |
| **FR-03** | **Equipment Creation & Management** | Owners create (`POST /api/equipment`), update (`PUT /api/equipment/{id}`), pause/resume (`PATCH /api/equipment/{id}/availability`), and archive (`DELETE /api/equipment/{id}`) equipment with `Name`, `CategoryId`, `District`, optional `LocationDetails`, `RentalUnit` (`Daily` or `Hourly`), `BaseRent`, `OperatorFee`, `Deposit`, `Description`, and JSON `Specifications` (`Power`, `Fuel`, `Brand / Model`, `Capacity`). |
| **FR-04** | **Equipment Images and Attachments** | Supports direct multipart image upload (`POST /api/equipment/upload-image` & `POST /api/equipment/{id}/images/upload`) validated via JPG/PNG/WebP magic bytes ($\le 5$ MB) stored under `wwwroot/uploads/equipment/` (not blobs in SQL Server), plus multi-image gallery URLs (`EquipmentImages`, up to 10 images with primary selection, ordering, and orphan cleanup on delete) and structured attachments (`EquipmentImplements`). |
| **FR-05** | **Equipment Verification** | New listings initialize with `VerificationStatus = Pending`. Admin approves or rejects via `PATCH /api/equipment/{id}/verify` with optional `VerificationNotes`. Unapproved (`Pending`), `Rejected`, `Archived`, and paused (`IsAvailable = false`) listings are excluded from public catalog search. |
| **FR-06** | **Equipment Search** | `GET /api/equipment` supports keyword (`q`), `category`, `district` (exact AP match), `minPrice`, `maxPrice` (`MaxPrice >= MinPrice`), `hasOperator`, `rentalUnit` (`Daily \| Hourly`), `startDate` + `endDate` availability exclusion, `availableOnly`, `sort` (`rating`, `price_asc`, `price_desc`, `newest`), `page`, and `pageSize` returning `PagedResult<EquipmentDto>`. |
| **FR-07** | **Availability & Conflict Exclusion** | Public search (`GET /api/equipment`) and availability checks (`GET /api/equipment/{id}/availability/check`) exclude equipment blocked by `Approved` bookings, `InUse` bookings, `Pending` held requests, or owner `AvailabilityBlocks` (maintenance/owner blocks). |
| **FR-08** | **Server-Side Pricing** | `GET /api/bookings/price-breakdown` and `BookingService.CreateAsync` compute `BaseRentAmount`, `OperatorFeeAmount`, `SecurityDepositAmount`, and `TotalAmount` exclusively on the server using unit rates snapshot at booking time (`Daily`: inclusive calendar days; `Hourly`: rounded decimal hours). Client-submitted totals are ignored/absent from `CreateBookingRequestDto`. |
| **FR-09** | **Double Booking Prevention** | Uses `IsolationLevel.Serializable` database transactions on booking creation and approval together with `BookingOverlapRules` enforcing the half-open interval invariant $A_{\text{start}} < B_{\text{end}} \land A_{\text{end}} > B_{\text{start}}$. Valid adjacent rentals (checkout boundary equals next start) succeed; overlapping bookings or blackouts fail with `409 Conflict`. |
| **FR-10** | **Owner Booking Decisions** | Equipment Owners approve (`POST /api/bookings/{id}/approve`) or reject (`POST /api/bookings/{id}/reject`) `Pending` bookings with optional reason/notes (`BookingDecisionRequestDto`). Approval re-validates interval conflicts inside a serializable transaction; non-owners receive `403`. |
| **FR-11** | **Booking Cancellation** | `POST /api/bookings/{id}/cancel` permits authorized `Farmer`, owning `Owner`, or `Admin` to cancel `Pending` or `Approved` bookings strictly before `Booking.StartDateTime` (`409` once started/active). Records cancellation reason and automatically logs a `DepositRefund` (`MockBookingRefund`) record when primary booking payment was already `Paid`. |
| **FR-12** | **Equipment Handover** | `POST /api/bookings/{id}/handover` requires `Owner` ownership and `Approved` status. Validates `MeterReading >= 0`, `Condition` (`Good \| Fair \| Poor`), optional notes, persists a `HandoverLogs` entry (`InspectionType = Handover`), transitions booking to `InUse`, and writes a `BookingStatusHistories` entry. |
| **FR-13** | **Equipment Return** | `POST /api/bookings/{id}/return-inspection` requires `Owner` ownership and `InUse` status. Validates `MeterReading >= handover.MeterReading`, `LateFee >= 0`, `Condition`, `DamageReported` + required `DamageDescription`, optional `Adjustment` & `AdjustmentReason`, updates `AdditionalChargesAmount` / `AdjustmentAmount` / `TotalAmount`, persists `HandoverLogs` (`InspectionType = Return`), and transitions booking to `Returned` (or `Completed` if settlement prerequisites are already met). |
| **FR-14** | **Payment Records (Simulated Only)** | Simulated payment workflow via `POST /api/payments/mock` (Farmer primary payment with optional `SimulateFailure`), `POST /api/payments/deposit-settlement` (Owner/Admin settlement & deduction calculation), `GET /api/payments/my`, `GET /api/payments/admin`, and `GET /api/bookings/{id}/payments`. Prevents duplicate `Paid` primary payments or settlements (`409`); issues `MOCK-TXN-*` / `MOCK-DEP-*` / `MOCK-REF-*` references without external payment gateways. |
| **FR-15** | **Automatic Booking Completion** | `BookingCompletionService` centralizes completion eligibility: a booking transitions from `Returned` to `Completed` **only** once both a valid `Return` `HandoverLog` and required final payment settlement (including deposit settlement when `SecurityDepositAmount > 0` and zero-balance adjustment handling) are persisted. Both sequences (`Return -> Settle` and `Pay/Settle -> Return`) are handled automatically; manual `POST /api/bookings/{id}/complete` enforces the same gate (`409` if unsatisfied; idempotent if already `Completed`). |
| **FR-16** | **Availability Blocks** | Owners manage equipment blackouts (`GET /api/availability/mine`, `POST /api/availability`, `PUT /api/availability/{id}`, `DELETE /api/availability/{id}`) with `Maintenance` or `OwnerBlocked` types. Enforces equipment ownership, valid date range (`EndDate >= StartDate`), and rejects overlaps against existing blocks or `Approved`/`InUse` bookings. |
| **FR-17** | **Reviews** | Farmers submit reviews (`POST /api/reviews`) strictly for their own `Completed` bookings (`Booking.FarmerId == currentUserId`). Enforces integer rating `1..5`, non-empty comment, and one review per booking via unique index `IX_Reviews_BookingId`. |
| **FR-18** | **Equipment Average Rating** | Submitting a review recalculates and persists `Equipment.AverageRating` (`DECIMAL(3,2)`) and `Equipment.ReviewCount` inside `Equipment` and exposes review lists on `GET /api/equipment/{id}` and `GET /api/equipment/{id}/reviews`. |
| **FR-19** | **Dispute Creation** | Booking Farmer or Equipment Owner can create disputes (`POST /api/disputes`) referencing their booking (`403` for unrelated users), capturing `Reason` and validated HTTP/HTTPS or relative `/...` `EvidenceUrls` (`EvidenceUrlsJson`), and view their disputes via `GET /api/disputes/my` and `GET /api/disputes/{id}`. |
| **FR-20** | **Admin Dispute Resolution** | Admins retrieve all disputes (`GET /api/disputes?status=...`), inspect details (`GET /api/disputes/{id}`), and transition dispute status (`Open`, `UnderReview`, `Resolved`, `Dismissed`) via `PATCH /api/disputes/{id}`, persisting `ResolutionNotes`, `ResolvedByUserId`, and `ResolvedAt`. |
| **FR-21** | **Equipment Categories** | `GET /api/categories` returns categories and dynamic counts of approved listings (`activeOnly` filter supported). Admins create (`POST /api/categories`) and update/toggle active status (`PUT /api/categories/{id}`) with unique name enforcement (`IX_EquipmentCategories_Name`). |
| **FR-22** | **Dashboard Analytics** | `GET /api/dashboards/farmer`, `GET /api/dashboards/owner`, and `GET /api/dashboards/admin` compute live SQL Server aggregates (bookings breakdown, net spent/deposits held, owner earnings, utilization by equipment, maintenance schedules, platform revenue, open/resolved disputes, and district-level utilization) filtered optionally by `startDate`, `endDate`, and `district`. |

---

## 6. Business Rules & State Machine

### 6.1 Rental Duration Rules
- **Daily Mode (`RentalUnit = Daily`):** `StartDate` represents the first occupied calendar day and `EndDate` represents the final occupied calendar day. Duration is `CalculateInclusiveDays(StartDate, EndDate) = (EndDate.DayNumber - StartDate.DayNumber) + 1`, with minimum **1 day** (same-day `StartDate == EndDate` counts as 1 day) and maximum **365 days**.
- **Hourly Mode (`RentalUnit = Hourly`):** Requires `EndDateTime > StartDateTime`, minimum duration **1.00 hour**, maximum **8760 hours**, stored as `DurationUnits` (`DECIMAL(10,2)`).

### 6.2 Booking Overlap Rule (`BookingOverlapRules`)
Daily ranges `[StartDate, EndDate]` map to half-open timestamp intervals `[StartDate 00:00, (EndDate + 1 day) 00:00)` so pricing and occupancy intervals are consistent:
$$A_{\text{start}} < B_{\text{end}} \land A_{\text{end}} > B_{\text{start}}$$
Adjacent bookings where Booking B starts at Booking A's checkout boundary ($B_{\text{start}} = A_{\text{end}}$) do **not** overlap and are allowed. Active reservation statuses blocking dates are `Pending`, `Approved`, and `InUse`; `Returned`, `Completed`, `Rejected`, and `Cancelled` bookings never block future availability.

### 6.3 Booking Lifecycle State Machine
```text
           [Farmer creates booking]
                      |
                      v
                  (Pending)
           /          |          \
     [Approve]    [Reject]     [Cancel before start]
         v            v                v
    (Approved)   (Rejected)      (Cancelled)
      /      \
[Cancel]   [Handover]
    |           |
    v           v
(Cancelled)  (InUse)
                |
        [Return Inspection]
                v
            (Returned)
                |
   [Automatic / Verified FR-15 Gate:
    Return Inspection + Final Settlement]
                v
           (Completed)
```
Every status transition persists an immutable audit record in `BookingStatusHistories`.

---

## 7. SQL Server 2025 Database Design (`AgriculturalEquipmentSharingDB`)

### 7.1 Applied EF Core Migrations (`__EFMigrationsHistory`)
| Migration ID | EF Core ProductVersion | Purpose |
|---|---|---|
| `20270102031204_InitialCreate` | `10.0.16` | Creates all 12 application tables, indexes, constraints, and foreign keys for SQL Server. |
| `20270102034441_EnableReadCommittedSnapshot` | `10.0.16` | Enables `READ_COMMITTED_SNAPSHOT` on SQL Server to improve concurrent read/write throughput. |

### 7.2 Entity-Relationship Diagram
```mermaid
erDiagram
    Users ||--o{ Equipment : "owns (OwnerId)"
    Users ||--o{ Bookings : "books (FarmerId)"
    Users ||--o{ AvailabilityBlocks : "creates (CreatedByUserId)"
    Users ||--o{ BookingStatusHistories : "changes (ChangedByUserId)"
    Users ||--o{ HandoverLogs : "inspects (InspectorUserId)"
    Users ||--o{ PaymentRecords : "pays (PayerUserId)"
    Users ||--o{ Reviews : "writes (FarmerId)"
    Users ||--o{ Disputes : "raises (RaisedByUserId)"
    Users |o--o{ Disputes : "resolves (ResolvedByUserId)"

    EquipmentCategories ||--o{ Equipment : "categorizes"
    Equipment ||--o{ EquipmentImages : "gallery"
    Equipment ||--o{ EquipmentImplements : "attachments"
    Equipment ||--o{ AvailabilityBlocks : "blackouts"
    Equipment ||--o{ Bookings : "reserved by"
    Equipment ||--o{ Reviews : "rated by"

    Bookings ||--o{ BookingStatusHistories : "audit trail"
    Bookings ||--o{ HandoverLogs : "inspections"
    Bookings ||--o{ PaymentRecords : "simulated ledger"
    Bookings ||--o| Reviews : "1 review max"
    Bookings ||--o{ Disputes : "disputes"
```

### 7.3 SQL Server Table Definitions

#### 1. `Users`
| Column | SQL Server Type | Nullable | Constraints / Notes |
|---|---|---|---|
| `Id` | `INT IDENTITY(1,1)` | No | Primary Key (`PK_Users`) |
| `FullName` | `NVARCHAR(120)` | No | User display name |
| `Email` | `NVARCHAR(256)` | No | Unique Index `IX_Users_Email` |
| `PasswordHash` | `NVARCHAR(256)` | No | BCrypt hash (`WorkFactor 11`) |
| `Role` | `NVARCHAR(20)` | No | Enum string (`Farmer`, `Owner`, `Admin`); Index `IX_Users_Role` |
| `PhoneNumber` | `NVARCHAR(30)` | Yes | Optional contact number |
| `District` | `NVARCHAR(100)` | Yes | Preferred AP district |
| `Village` | `NVARCHAR(120)` | Yes | Optional village / mandal details |
| `IsActive` | `BIT` | No | Account active flag |
| `TokenVersion` | `INT` | No | Incremented on logout / password change |
| `CreatedAt`, `UpdatedAt` | `DATETIME2` | No | UTC timestamps |

#### 2. `EquipmentCategories`
| Column | SQL Server Type | Nullable | Notes |
|---|---|---|---|
| `Id` | `INT IDENTITY(1,1)` | No | Primary Key |
| `Name` | `NVARCHAR(80)` | No | Unique Index `IX_EquipmentCategories_Name` |
| `Icon` | `NVARCHAR(60)` | No | Bootstrap Icon class (e.g., `bi-truck`) |
| `Description` | `NVARCHAR(300)` | Yes | Category summary |
| `IsActive` | `BIT` | No | Active visibility flag |
| `CreatedAt`, `UpdatedAt` | `DATETIME2` | No | UTC timestamps |

#### 3. `Equipment`
| Column | SQL Server Type | Nullable | Notes |
|---|---|---|---|
| `Id` | `INT IDENTITY(1,1)` | No | Primary Key |
| `Name` | `NVARCHAR(150)` | No | Listing title |
| `CategoryId` | `INT` | No | FK $\rightarrow$ `EquipmentCategories(Id)` (`NO_ACTION`) |
| `OwnerId` | `INT` | No | FK $\rightarrow$ `Users(Id)` (`NO_ACTION`) |
| `District` | `NVARCHAR(100)` | No | Index `IX_Equipment_District` |
| `LocationDetails` | `NVARCHAR(250)` | Yes | Mandal / landmark |
| `RentalUnit` | `NVARCHAR(20)` | No | `Daily` or `Hourly`; Index `IX_Equipment_RentalUnit` |
| `DailyRate` | `DECIMAL(12,2)` | No | Base rental rate per unit |
| `OperatorDailyFee` | `DECIMAL(12,2)` | No | Optional operator fee per unit |
| `SecurityDeposit` | `DECIMAL(12,2)` | No | Refundable deposit |
| `Description` | `NVARCHAR(2000)` | No | Full machine overview |
| `ImageUrl` | `NVARCHAR(500)` | Yes | Primary image path/URL |
| `SpecificationsJson` | `NVARCHAR(2000)` | No | JSON specifications dictionary |
| `IsAvailable` | `BIT` | No | Owner pause/resume toggle |
| `VerificationStatus` | `NVARCHAR(20)` | No | `Pending`, `Approved`, `Rejected`, `Archived`; composite index with `IsAvailable` |
| `VerificationNotes` | `NVARCHAR(500)` | Yes | Admin verification remarks |
| `AverageRating` | `DECIMAL(3,2)` | No | Computed average (`0.00`–`5.00`) |
| `ReviewCount` | `INT` | No | Total reviews count |
| `CreatedAt`, `UpdatedAt` | `DATETIME2` | No | UTC timestamps |

#### 4. `EquipmentImages` & 5. `EquipmentImplements`
- **`EquipmentImages`**: `Id` (`INT` PK), `EquipmentId` (`INT` FK $\rightarrow$ `Equipment(Id)` `CASCADE`), `ImageUrl` (`NVARCHAR(500)`), `DisplayOrder` (`INT`), `IsPrimary` (`BIT`), `CreatedAt` / `UpdatedAt` (`DATETIME2`); composite index `(EquipmentId, DisplayOrder)`.
- **`EquipmentImplements`**: `Id` (`INT` PK), `EquipmentId` (`INT` FK $\rightarrow$ `Equipment(Id)` `CASCADE`), `Name` (`NVARCHAR(120)`), `ImplementType` (`NVARCHAR(80)`), `Specification` (`NVARCHAR(300) NULL`), `IsIncludedInRate` (`BIT`), `AdditionalRate` (`DECIMAL(12,2)`), `CreatedAt` / `UpdatedAt` (`DATETIME2`).

#### 6. `AvailabilityBlocks`
| Column | SQL Server Type | Nullable | Notes |
|---|---|---|---|
| `Id` | `INT IDENTITY(1,1)` | No | Primary Key |
| `EquipmentId` | `INT` | No | FK $\rightarrow$ `Equipment(Id)` (`CASCADE`) |
| `StartDate`, `EndDate` | `DATE` | No | Inclusive block calendar dates; index `(EquipmentId, StartDate, EndDate)` |
| `BlockType` | `NVARCHAR(30)` | No | `Maintenance` or `OwnerBlocked` |
| `Reason` | `NVARCHAR(300)` | No | Owner blackout description |
| `CreatedByUserId` | `INT` | No | FK $\rightarrow$ `Users(Id)` (`NO_ACTION`) |
| `CreatedAt`, `UpdatedAt` | `DATETIME2` | No | UTC timestamps |

#### 7. `Bookings`
| Column | SQL Server Type | Nullable | Notes |
|---|---|---|---|
| `Id` | `INT IDENTITY(1,1)` | No | Primary Key |
| `EquipmentId` | `INT` | No | FK $\rightarrow$ `Equipment(Id)` (`NO_ACTION`) |
| `FarmerId` | `INT` | No | FK $\rightarrow$ `Users(Id)` (`NO_ACTION`) |
| `RentalUnit` | `NVARCHAR(20)` | No | `Daily` or `Hourly` |
| `StartDate`, `EndDate` | `DATE` | No | Calendar span (indexed with `EquipmentId`, `Status`) |
| `StartDateTime`, `EndDateTime` | `DATETIME2` | No | Normalized half-open interval (indexed with `EquipmentId`, `Status`) |
| `RentalDays` | `INT` | No | Calendar day count |
| `DurationUnits` | `DECIMAL(10,2)` | No | Exact duration (days or hours) |
| `IncludeOperator` | `BIT` | No | Whether operator is included |
| `Status` | `NVARCHAR(20)` | No | Booking status enum string; Index `IX_Bookings_Status` |
| `DailyRateSnapshot`, `OperatorDailyFeeSnapshot` | `DECIMAL(12,2)` | No | Rate locked at creation |
| `BaseRentAmount`, `OperatorFeeAmount`, `SecurityDepositAmount` | `DECIMAL(12,2)` | No | Server-calculated breakdown |
| `AdditionalChargesAmount`, `AdjustmentAmount`, `TotalAmount` | `DECIMAL(12,2)` | No | Return charges, adjustments, grand total |
| `CancellationReason`, `RejectionReason` | `NVARCHAR(500)` | Yes | Optional workflow notes |
| `CreatedAt`, `UpdatedAt` | `DATETIME2` | No | UTC timestamps |

#### 8. `BookingStatusHistories`
| Column | SQL Server Type | Nullable | Notes |
|---|---|---|---|
| `Id` | `INT IDENTITY(1,1)` | No | Primary Key (`PK_BookingStatusHistories`) |
| `BookingId` | `INT` | No | FK $\rightarrow$ `Bookings(Id)` (`CASCADE`); Index `IX_BookingStatusHistories_BookingId` |
| `FromStatus` | `NVARCHAR(20)` | Yes | `NULL` on initial creation, otherwise previous `BookingStatus` |
| `ToStatus` | `NVARCHAR(20)` | No | Target `BookingStatus` |
| `ChangedByUserId` | `INT` | No | FK $\rightarrow$ `Users(Id)` (`NO_ACTION`); Index `IX_BookingStatusHistories_ChangedByUserId` |
| `Notes` | `NVARCHAR(500)` | Yes | Contextual transition/audit notes |
| `ChangedAt` | `DATETIME2` | No | UTC event timestamp |
| `CreatedAt`, `UpdatedAt` | `DATETIME2` | No | UTC timestamps |

#### 9. `HandoverLogs`
| Column | SQL Server Type | Nullable | Notes |
|---|---|---|---|
| `Id` | `INT IDENTITY(1,1)` | No | Primary Key |
| `BookingId` | `INT` | No | FK $\rightarrow$ `Bookings(Id)` (`CASCADE`) |
| `InspectorUserId` | `INT` | No | FK $\rightarrow$ `Users(Id)` (`NO_ACTION`) |
| `InspectionType` | `NVARCHAR(20)` | No | `Handover` or `Return`; Unique `(BookingId, InspectionType)` |
| `MeterReading` | `DECIMAL(12,2)` | No | Engine hour / meter reading |
| `Condition` | `NVARCHAR(20)` | No | `Good`, `Fair`, `Poor`, `Damaged` |
| `Notes`, `DamageDescription`, `AdjustmentReason` | `NVARCHAR(1000/500)` | Yes | Inspection observations |
| `DamageReported` | `BIT` | No | Damage flag |
| `LateFee`, `Adjustment` | `DECIMAL(12,2)` | No | Monetary fees/adjustments |
| `InspectedAt`, `CreatedAt`, `UpdatedAt` | `DATETIME2` | No | UTC timestamps |

#### 10. `PaymentRecords`
| Column | SQL Server Type | Nullable | Notes |
|---|---|---|---|
| `Id` | `INT IDENTITY(1,1)` | No | Primary Key |
| `BookingId` | `INT` | No | FK $\rightarrow$ `Bookings(Id)` (`NO_ACTION`) |
| `PayerUserId` | `INT` | No | FK $\rightarrow$ `Users(Id)` (`NO_ACTION`) |
| `Amount`, `DepositPortion` | `DECIMAL(12,2)` | No | Monetary figures |
| `PaymentMethod` | `NVARCHAR(40)` | No | Simulated method (`UPI`, `MockBankTransfer`, `CashAtHandover`, etc.) |
| `PaymentType` | `NVARCHAR(30)` | No | `BookingPayment`, `DepositSettlement`, `DepositRefund` |
| `Status` | `NVARCHAR(30)` | No | `Paid`, `Failed`, `Refunded`, `DepositSettled` |
| `TransactionReference` | `NVARCHAR(100)` | No | Unique index `IX_PaymentRecords_TransactionReference` (`MOCK-...`) |
| `IsPrimaryBookingPayment` | `BIT` | Yes | Filtered/unique guard `(BookingId, IsPrimaryBookingPayment)` |
| `Notes` | `NVARCHAR(500)` | Yes | Optional simulated payment note |
| `PaidAt`, `CreatedAt`, `UpdatedAt` | `DATETIME2` | No | UTC timestamps |

#### 11. `Reviews` & 12. `Disputes` & 13. `__EFMigrationsHistory`
- **`Reviews`**: `Id` (`INT` PK), `BookingId` (`INT` FK $\rightarrow$ `Bookings(Id)` `NO_ACTION`, Unique `IX_Reviews_BookingId`), `EquipmentId` (`INT` FK $\rightarrow$ `Equipment(Id)` `NO_ACTION`), `FarmerId` (`INT` FK $\rightarrow$ `Users(Id)` `NO_ACTION`), `Rating` (`INT`), `Comment` (`NVARCHAR(1500)`), `CreatedAt` / `UpdatedAt` (`DATETIME2`).
- **`Disputes`**: `Id` (`INT` PK), `BookingId` (`INT` FK $\rightarrow$ `Bookings(Id)` `NO_ACTION`), `RaisedByUserId` (`INT` FK $\rightarrow$ `Users(Id)` `NO_ACTION`), `Reason` (`NVARCHAR(1500)`), `EvidenceUrlsJson` (`NVARCHAR(2000)`), `Status` (`NVARCHAR(20)` — `Open`, `UnderReview`, `Resolved`, `Dismissed`), `ResolutionNotes` (`NVARCHAR(1500) NULL`), `ResolvedByUserId` (`INT NULL` FK $\rightarrow$ `Users(Id)` `SET_NULL`), `ResolvedAt` (`DATETIME2 NULL`), `CreatedAt` / `UpdatedAt` (`DATETIME2`).
- **`__EFMigrationsHistory`**: `MigrationId` (`NVARCHAR(150)` PK), `ProductVersion` (`NVARCHAR(32)`).

---

## 8. Frontend Route Map & REST API Surface

### 8.1 Angular Lazy-Loaded Routes (`app.routes.ts`)
- `/` $\rightarrow$ `Home` (Public hero showcase, 28-district quick search, categories, featured verified fleet)
- `/equipment` $\rightarrow$ `Catalog` (Multi-filter catalog, sort, pagination)
- `/equipment/:id` $\rightarrow$ `EquipmentDetail` (Photo gallery, compatible implements, availability check, price breakdown, booking request form, reviews)
- `/login`, `/register` $\rightarrow$ `Auth` (Login / Farmer & Owner registration with canonical district selector)
- `/profile` $\rightarrow$ `Profile` (`authGuard` — Account update & password change)
- `/farmer` $\rightarrow$ `Farmer` (`authGuard`, `roleGuard('Farmer')` — Overview, Active rentals, Discovery, My bookings, Mock Payments, Reviews & Disputes)
- `/owner` $\rightarrow$ `Owner` (`authGuard`, `roleGuard('Owner')` — Overview, Request queue, Fleet & Gallery/Implements CRUD, Availability calendar, Bookings/Handover/Return/Settlement, Earnings, Disputes)
- `/admin` $\rightarrow$ `Admin` (`authGuard`, `roleGuard('Admin')` — Overview, Verifications, Bookings, Payments, Categories CRUD, Disputes, Analytics)

### 8.2 Backend REST Controllers
- `AuthController`: `/api/auth/*` (`register`, `login`, `logout`, `me`, `profile`, `password`)
- `CategoriesController`: `/api/categories` (`GET`, `POST`, `PUT {id}`)
- `EquipmentController`: `/api/equipment` (`GET`, `{id}`, `mine`, `admin`, image upload/gallery/reorder/delete, `POST`, `PUT {id}`, `PATCH {id}/availability`, `DELETE {id}`, `PATCH {id}/verify`, `{id}/reviews`, `{id}/availability-blocks`, `{id}/availability/check`)
- `AvailabilityController`: `/api/availability` (`mine`, `POST`, `PUT {id}`, `DELETE {id}`)
- `BookingsController`: `/api/bookings` (`price-breakdown`, `POST`, `GET {id}`, `farmer`, `owner`, `admin`, `{id}/approve`, `{id}/reject`, `{id}/cancel`, `{id}/complete`, `{id}/handover`, `{id}/return-inspection`, `{id}/inspections`, `{id}/payments`)
- `PaymentsController`: `/api/payments` (`mock`, `deposit-settlement`, `my`, `admin`)
- `ReviewsAndDisputesController`: `/api/reviews` (`POST`, `my`) & `/api/disputes` (`POST`, `my`, `GET {id}`, `GET`, `PATCH {id}`)
- `DashboardsAndHealthController`: `/api/dashboards` (`farmer`, `owner`, `admin`) & `GET /api/health`

Complete request/response DTO contracts are documented interactively in Swagger (`/swagger`) and in [backend/README.md](backend/README.md).

---

## 9. Setup, Configuration & Verified Test Status

### 9.1 Required Local Configuration
Database connection strings, JWT signing keys (`>= 32` bytes), and Admin/Demo seed passwords must never be hardcoded in tracked files. Configure secrets via `.NET User Secrets` or environment variables:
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

### 9.2 Verified Build & Test Commands
| Suite | Command | Latest Observed Result |
|---|---|---|
| **Backend xUnit Suite** | `dotnet test AgriculturalEquipment.Tests/AgriculturalEquipment.Tests.csproj` (from `backend/`) | **62 passed, 0 failed, 0 skipped** (`net10.0`, SQLite isolated test harness) |
| **Frontend TypeScript Check** | `npx tsc -p tsconfig.app.json --noEmit` & `npx tsc -p tsconfig.spec.json --noEmit` (from `frontend/agricultural-equipment-ui/`) | **0 errors** |
| **Frontend Production Build** | `npm run build` | **Passed** (`587.40 kB` raw / `116.89 kB` estimated transfer initial bundle) |
| **Frontend Vitest Unit Tests** | `npm test -- --watch=false` | **17/17 test files passed, 40/40 tests passed** |
| **Playwright E2E Suite** | `npx playwright test --workers=1 --reporter=list` | **12/12 sequential tests passed** prior to final homepage display-refinement pass (re-run recommended after frontend changes) |
