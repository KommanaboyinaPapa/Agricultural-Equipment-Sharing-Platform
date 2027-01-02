# AgriShare — Angular 22 Frontend UI

Single-page application for the **Agricultural Equipment Sharing Platform (AgriShare)** built with **Angular 22**, **TypeScript**, **HTML5**, **SCSS**, **Bootstrap 5** (`^5.3.9`), and **Bootstrap Icons** (`^1.13.2`).

## Features & Architecture

- **Lazy-Loaded Standalone Routes (`src/app/app.routes.ts`):**
  - Public: `/` (`Home`), `/equipment` (`Catalog`), `/equipment/:id` (`EquipmentDetail`), `/login` & `/register` (`Auth`)
  - Protected (`authGuard` / `roleGuard`): `/profile` (`Profile`), `/farmer` (`Farmer`), `/owner` (`Owner`), `/admin` (`Admin`)
- **Theme & Bundle Optimization (`angular.json`, `src/styles.scss`):**
  - Compiled via a single SCSS entry point (`src/styles.scss`) using Bootstrap 5 Sass theme variables (`#174C3A` Forest Green, `#103629` Deep Green, `#E5B54A` Gold, `#F7F8F5` background) with `$enable-dark-mode: false` and unused overlay widgets omitted while retaining Bootstrap 5 utilities and responsive grid.
  - Emits modern `WOFF2` Bootstrap Icons (`134 kB`) with all icon classes available; mobile navigation collapse (`Navbar`) runs natively via Angular signals (`menuOpen`), removing `bootstrap.bundle.min.js`.
- **Canonical Regional Dataset:** Shared 28 Andhra Pradesh districts in `src/app/constants/districts.ts` (`ANDHRA_PRADESH_DISTRICTS`).
- **API Integration:** Connects via `HttpClient` + `jwtInterceptor` (`src/environments/environment.ts`) to `http://127.0.0.1:5097`.

## Prerequisites & Commands

Ensure the `.NET 10` backend API is running at `http://127.0.0.1:5097`.

```powershell
cd frontend/agricultural-equipment-ui
npm install
npm start                             # Dev server at http://localhost:4200
npx tsc -p tsconfig.app.json --noEmit # TypeScript app check
npx tsc -p tsconfig.spec.json --noEmit # TypeScript spec check
npm run build                         # Production bundle in dist/
npm test -- --watch=false             # Vitest unit tests
npx playwright test --workers=1 --reporter=list # Playwright E2E suite
```

## Documentation Links

- Full SRS: [../../SRS.md](../../SRS.md)
- Root project guide: [../../README.md](../../README.md)
- Backend API documentation: [../../backend/README.md](../../backend/README.md)
