# GIT_GUIDE.md

Remote: `https://github.com/Andres-1109/biocost`

Branching model: feature branches (`feat/stage-N-*`) are created from `develop`
and merged into `develop` via PR. `main` only receives `develop` once, after all
12 stages are complete and tested (see "Final release" at the bottom).

## Stage 1 — Monorepo Scaffolding & Shared Infrastructure

### Branch (from develop)
```
# One-time bootstrap: develop did not exist, so it was created at the first
# commit (docs) and pushed before the Stage 1 branch.
git branch develop 7597c7b
git push -u origin develop

git checkout feat/stage-1-monorepo-scaffolding
```
For every later stage:
```
git checkout develop
git pull origin develop
git checkout -b feat/stage-N-short-name
```

### Commits
```
chore: scaffold monorepo with backend and frontend apps
chore: configure TypeORM, Docker Compose, and environment variables
feat: add global response interceptor and exception filter
feat: add shared frontend HTTP client with timeout and retry
feat: add Biocost visual identity (palette, fish spinner, bubble background, logo)
feat: add shadcn/ui component library mapped to the Biocost palette
chore: stop tracking generated AGENTS.md
docs: update git flow to develop-based branching
```

### Push
```
git push -u origin feat/stage-1-monorepo-scaffolding
```

### Merge into develop
```
# Create PR on GitHub targeting "develop" (NOT main), merge it, then:
gh pr create --base develop --head feat/stage-1-monorepo-scaffolding
gh pr merge --merge
git checkout develop
git pull origin develop
```

## Stage 2 — Shared Infrastructure: Email, File Storage, Audit Log, Encryption

### Branch (from develop)
```
git checkout develop
git pull origin develop
git checkout -b feat/stage-2-shared-infra
```

### Commits
```
git add apps/backend/package.json package-lock.json apps/backend/src/config/typeorm.config.ts apps/backend/src/database
git commit -m "chore: add TypeORM migration tooling and stage 2 dependencies"

git add apps/backend/src/common/encryption
git commit -m "feat: add AES-256-GCM encryption utility"

git add apps/backend/src/modules/audit-log
git commit -m "feat: add audit log module"

git add apps/backend/src/modules/email
git commit -m "feat: add Resend email module"

git add apps/backend/src/modules/file-storage
git commit -m "feat: add Cloudflare R2 file storage module with presigned URLs"

git add apps/backend/src/app.module.ts apps/backend/src/config/env.validation.ts apps/backend/.env.example
git commit -m "feat: register shared infrastructure modules and validate their env"

git add apps/frontend
git commit -m "feat: add reusable frontend file upload component"

git add GIT_GUIDE.md INSTRUCTIONS.md
git commit -m "docs: update git guide for stage 2"

git add apps/backend/src
git commit -m "style: format backend sources with prettier"

# Storage provider switched from Cloudflare R2 to Backblaze B2 (private bucket)
git add apps/backend/.env.example apps/backend/src/config/env.validation.ts apps/backend/src/modules/file-storage apps/frontend/src
git commit -m "refactor: move file storage to a private Backblaze B2 bucket with presigned reads"

git add INSTRUCTIONS.md STAGES.md
git commit -m "docs: switch storage provider from Cloudflare R2 to Backblaze B2"

git add GIT_GUIDE.md
git commit -m "docs: record stage 2 verification in git guide"
```

### Verification (done before merging)
- Backblaze B2: real PDF uploaded through the presigned PUT URL, read back
  through a presigned GET URL with identical bytes; unsigned read rejected
  (401), confirming the bucket is private.
- Resend: real password-reset test email sent (onboarding@resend.dev sender).
- Audit log: entry written to Postgres and read back.
- Encryption: AES-256-GCM round-trip with the configured ENCRYPTION_KEY.
- Backend unit tests (23) and e2e (2), lint and build for both apps.

### Push
```
git push -u origin feat/stage-2-shared-infra
```

### Merge into develop
```
gh pr create --base develop --head feat/stage-2-shared-infra
gh pr merge --merge
git checkout develop
git pull origin develop
```

### Migrations (from this stage on)
```
npm run migration:generate -w backend -- src/database/migrations/<Name>
npm run migration:run -w backend      # also runs automatically on app boot
npm run migration:revert -w backend
```

## Stage 3 — Auth & Multi-Tenancy (HU-01 to HU-08)

### Branch (from develop)
```
git checkout develop
git pull origin develop
git checkout -b feat/stage-3-auth-multitenancy
```

### Commits
```
git add apps/backend/src/modules/users apps/backend/src/modules/companies apps/backend/src/modules/memberships/entities apps/backend/src/modules/auth/entities apps/backend/src/database/migrations
git commit -m "feat: add User, Company, Membership, RefreshToken entities"

git add apps/backend/src/common/auth apps/backend/src/common/decorators apps/backend/src/common/guards apps/backend/src/modules/health
git commit -m "feat: add membership-scoped guards and custom decorators"

git add apps/backend/src/modules/auth apps/backend/src/common/utils apps/backend/src/app.setup.ts apps/backend/src/main.ts apps/backend/package.json package-lock.json
git commit -m "feat: implement register, login with rate limiting, membership selection, refresh rotation, and password flows"

git add apps/backend/src/modules/memberships apps/backend/src/app.module.ts
git commit -m "feat: implement membership creation, deactivation, and dashboard access toggle"

git add apps/backend/test apps/backend/vitest.config.e2e.ts
git commit -m "test: add auth and multi-tenancy e2e suite on an isolated database"

git add apps/frontend/package.json apps/frontend/.prettierrc apps/frontend/.prettierignore apps/frontend/src/lib apps/frontend/src/components/auth apps/frontend/src/components/providers.tsx apps/frontend/src/components/ui/form-field.tsx apps/frontend/src/components/ui/alert.tsx apps/frontend/src/components/ui/badge.tsx apps/frontend/src/components/ui/sonner.tsx apps/frontend/src/app/layout.tsx "apps/frontend/src/app/(auth)"
git commit -m "feat: add login, register, and membership selector screens"

git add apps/frontend/src/components/layout apps/frontend/src/components/ui/dropdown-menu.tsx apps/frontend/src/components/ui/separator.tsx "apps/frontend/src/app/(app)/layout.tsx" "apps/frontend/src/app/(app)/settings"
git commit -m "feat: add authenticated layout with company switcher"

git add "apps/frontend/src/app/(app)/operators" apps/frontend/src/components/ui
git commit -m "feat: add operator management screen"

git add GIT_GUIDE.md
git commit -m "docs: update git guide for stage 3"
```

### Verification (done before merging)
- Backend e2e against an isolated `biocost_test` database (recreated and
  migrated on every run): register, duplicate email, multi-membership login,
  selection token, scoped token claims, protected routes (401), cross-company
  rejection (403 when another companyId is named, 404 for another company's
  ids), role restriction, company switch re-scoping, refresh rotation and
  replay rejection, deactivation revoking sessions + audit trail, rate limit
  (6th login after 5 failures -> 429), forgot/reset (one-time, newest link
  only, 3 requests / 15 min), change password revoking other sessions, logout.
- Browser run (real Chrome) of the same flows through the UI.

### Push
```
git push -u origin feat/stage-3-auth-multitenancy
```

### Merge into develop, then delete the branch
```
gh pr create --base develop --head feat/stage-3-auth-multitenancy
gh pr merge --merge
git checkout develop
git pull origin develop
git push origin --delete feat/stage-3-auth-multitenancy
git branch -d feat/stage-3-auth-multitenancy
```

### E2E tests (from this stage on)
```
npm run test:e2e -w backend   # needs the docker-compose Postgres running
```

## Stage 4 — Companies & Farms (HU-09, HU-10)

### Branch (from develop)
```
git checkout develop
git pull origin develop
git checkout -b feat/stage-4-companies-farms
```

### Commits
```
git add apps/backend/src/modules/companies apps/backend/src/modules/file-storage
git commit -m "feat: add company profile update with logo upload"

git add apps/backend/src/modules/farms apps/backend/src/database/migrations apps/backend/src/app.module.ts
git commit -m "feat: add farms CRUD with active-cycle deactivation guard"

git add apps/backend/test/companies-farms.e2e-spec.ts
git commit -m "test: add companies and farms e2e suite"

git add apps/frontend
git commit -m "feat: add company profile and farms screens"

git add GIT_GUIDE.md
git commit -m "docs: update git guide for stage 4"
```

### Verification (done before merging)
- Backend e2e (real Postgres `biocost_test` + the real private B2 bucket):
  company update (name/NIT/address/phone, NIT stored as ciphertext and absent
  from the audit log), partial update + clearing, validation, admin-only
  writes, logo keys scoped to the company (another company's key, URLs and
  traversal rejected), real logo upload via presigned PUT, signed GET returning
  the same bytes, unsigned read refused (401), DB stores only the key; farm
  create/list/read/edit, duplicate names (case-insensitive, per company),
  company isolation (404 / 403), operator read-only, soft deactivation with
  audit trail, and deactivation blocked (409) while an active cycle exists
  (simulated: the Cycle entity arrives in Stage 5).
- Real Chrome run of the screens (company profile with logo upload through the
  browser, farms CRUD, blocked-deactivation message, empty state, mobile).
- Known gap: the browser PUT to B2 needs CORS configured on the bucket (the UI
  run intercepts that single request and uploads the same bytes from Node).

### Push
```
git push -u origin feat/stage-4-companies-farms
```

### Merge into develop, then delete the branch
```
gh pr create --base develop --head feat/stage-4-companies-farms
gh pr merge --merge
git checkout develop
git pull origin develop
git push origin --delete feat/stage-4-companies-farms
git branch -d feat/stage-4-companies-farms
```

## Stage 5 — Production Cycles (HU-11, HU-13; HU-12 partial)

### Branch (from develop)
```
git checkout develop
git pull origin develop
git checkout -b feat/stage-5-production-cycles
```

### Commits
```
git add apps/backend/src/modules/cycles/entities apps/backend/src/modules/cycles/dto apps/backend/src/common/utils apps/backend/src/database/migrations
git commit -m "feat: add Cycle entity and creation endpoint"

git add apps/backend/src/modules/cycles apps/backend/src/modules/farms apps/backend/src/app.module.ts
git commit -m "feat: implement cycle closing stub (status transition only)"

git add apps/backend/test/cycles.e2e-spec.ts
git commit -m "feat: add cycle listing with sorting and filtering"

git add apps/frontend
git commit -m "feat: add cycles list, create form, and close-cycle UI"

git add GIT_GUIDE.md
git commit -m "docs: update git guide for stage 5"
```

### Verification (done before merging)
- Backend e2e on `biocost_test` (22 cases): create (ACTIVO, no financial
  snapshot), several ACTIVO cycles at once, operators may create, validation
  (blank name, malformed/impossible dates, unknown fields), duplicate names per
  farm (case-insensitive), foreign and deactivated farms refused; list with
  farm/status/planting-date filters (inclusive), whitelisted sorting in both
  directions, invalid params rejected, company isolation; close (admin-only,
  404 across companies, harvest date validation, defaults to today in the
  business time zone, terminal, concurrent closes -> one 200 + one 409, no
  reopen route, audit trail); and the REAL farm deactivation guard now backed by
  the Cycle entity.
- Unit tests for the date helpers (time zone, leap years, impossible dates).
- Real Chrome run, nothing mocked: empty state, create form validation,
  create/duplicate, header sorting, farm/date/status filters, close dialog
  (date validation, confirmation, "pending" result view, pending badges in the
  table), the real "active cycle" block when deactivating a farm, operator
  permissions, mobile layout.
- Closing a cycle only changes status + harvest date; totals stay null until
  Stage 7. "Closed cycle rejects new transactions" can only be verified once
  Stage 7 adds Transaction.

### Push
```
git push -u origin feat/stage-5-production-cycles
```

### Merge into develop, then delete the branch
```
gh pr create --base develop --head feat/stage-5-production-cycles
gh pr merge --merge
git checkout develop
git pull origin develop
git push origin --delete feat/stage-5-production-cycles
git branch -d feat/stage-5-production-cycles
```

## Stage 6 — Providers, Catalogs & Inventory (HU-19, HU-21 to HU-23, HU-34 to HU-38)

### Branch (from develop)
```
git checkout develop
git pull origin develop
git checkout -b feat/stage-6-providers-catalogs-inventory
```

### Commits
```
git add apps/backend/src/common/utils/names.ts apps/backend/src/modules/catalogs
git commit -m "feat: add Proveedor, Especie, and TipoServicio catalogs with deduplicated search"

# Insumo catalog, lots, FIFO consumption, manual adjustment, low-stock alert
# and price history share the inventory module's files, so they land together.
git add apps/backend/src/common/utils/decimal.ts apps/backend/src/common/utils/decimal.spec.ts apps/backend/src/modules/inventory apps/backend/src/modules/cycles
git commit -m "feat: add Insumo catalog, purchase lots, and FIFO consumption engine with adjustments and low-stock alerts"

git add apps/backend/src/modules/fish-stock
git commit -m "feat: add fish stock tracking and mortality/loss recording"

git add apps/backend/src/database/migrations apps/backend/src/app.module.ts
git commit -m "feat: add catalogs and inventory migration with pg_trgm search indexes"

git add apps/backend/test/inventory.e2e-spec.ts
git commit -m "test: add catalogs, FIFO, adjustment and fish stock e2e suite"

git add apps/frontend/src/components/catalogs apps/frontend/src/lib/catalogs apps/frontend/src/lib/use-debounced-value.ts "apps/frontend/src/app/(app)/catalogs" apps/frontend/src/components/ui apps/frontend/src/components/layout apps/frontend/.prettierignore .prettierignore apps/frontend/package.json package-lock.json
git commit -m "feat: add catalog CRUD screens with searchable typeahead select"

git add apps/frontend
git commit -m "feat: add inventory levels, fish stock, mortality, and price-history screens"

git add GIT_GUIDE.md
git commit -m "docs: update git guide for stage 6"
```

### Verification (done before merging)
- Unit: exact decimal arithmetic (no float drift, half-away-from-zero
  rounding), name normalization, and the pure FIFO planner (oldest lot first,
  exact lot exhaustion, spanning lots, cost ≠ average/latest price, empty lots
  skipped, fractional quantities, shortfall priced at the latest lot, $0 with
  no purchases, no input mutation).
- Backend e2e on `biocost_test` (30 cases): near-duplicate names rejected
  (case/accents/punctuation/spacing), typo and prefix search via pg_trgm,
  inactive exact match surfaced; FIFO through the HTTP endpoint with lots
  created out of date order (oldest-first, spanning three lots, shortfall
  warnings, $0 without purchases, breakdown sums to the stored cost);
  concurrent consumptions never over-draw a lot; adjustments leave every
  financial figure (consumption costs, lots, cycle totals) byte-identical, need
  a motivo, are admin-only and can't push stock below zero; low-stock flag;
  insumo price history; fish stock: loss above stock rejected, exactly zero
  allowed, concurrent losses can't go negative, DB CHECK blocks a direct
  negative write; closed cycles / other companies refused.
- Real Chrome run: inline "Crear «…»", near-duplicate and typo found with no
  create offered, duplicate refused, low-stock badge and banner, adjustment
  with mandatory motivo, movements visually distinct by type, price history,
  fish stock, mortality rejection message, operator permissions, mobile.

### Push
```
git push -u origin feat/stage-6-providers-catalogs-inventory
```

### Merge into develop, then delete the branch
```
gh pr create --base develop --head feat/stage-6-providers-catalogs-inventory
gh pr merge --merge
git checkout develop
git pull origin develop
git push origin --delete feat/stage-6-providers-catalogs-inventory
git branch -d feat/stage-6-providers-catalogs-inventory
```

## Stage 7 — Transactions, Fish Stock Wiring & Cycle Closing (HU-12, HU-14 to HU-18, HU-20)

### Branch (from develop)
```
git checkout develop
git pull origin develop
git checkout -b feat/stage-7-transactions-cycle-closing
```

### Commits
```
git add apps/backend/src/modules/transactions/entities apps/backend/src/modules/inventory/entities/lote-inventario.entity.ts apps/backend/src/modules/catalogs/entities apps/backend/src/modules/inventory/entities/insumo.entity.ts apps/backend/src/database/migrations
git commit -m "feat: add Transaction entity with category-specific fields and offline sync fields"

# Purchases, alevinos/venta, labor/maintenance, invoices and admin-only
# edit/delete all live in the same service and rules table.
git add apps/backend/src/common/utils apps/backend/src/modules/transactions apps/backend/src/modules/inventory/inventory.service.ts apps/backend/src/app.module.ts
git commit -m "feat: implement transactions with per-category side effects, invoices, and admin-only edit/delete with reversal"

git add apps/backend/src/modules/cycles
git commit -m "feat: finalize cycle closing with FIFO-costed financial snapshot"

git add apps/backend/src/modules/catalogs
git commit -m "feat: complete especie and tipo servicio price-history endpoints"

git add apps/backend/test
git commit -m "test: add transactions and cycle closing e2e suite"

git add "apps/frontend/src/app/(app)/transactions" apps/frontend/src/lib/transactions
git commit -m "feat: add dynamic transaction form and list with filters and admin-only edit/delete"

git add apps/frontend
git commit -m "feat: wire finalized financial snapshot into close-cycle screen"

git add GIT_GUIDE.md
git commit -m "docs: update git guide for stage 7"
```

### Verification (done before merging)
- Backend e2e on `biocost_test` (29 new, 110 total) + unit (53):
  - Insumo purchases: lot + stock, `cycleId` always NULL (API refuses a
    cycle; a DB CHECK rejects one even through raw SQL).
  - Alevinos +fish, venta −fish (fish count always required), oversell
    refused with stock untouched; closed cycles refuse new transactions.
  - Labor/maintenance need a tipo de servicio of the right category,
    proveedor and cantidad; plain categories reject extra fields.
  - Invoice: only INVOICE keys issued to the company; the response carries a
    signed URL, the DB only the key.
  - Edit/delete admin-only (operators 403 even on their own); untouched
    purchase lots are replaced exactly, consumed ones refuse quantity/amount/
    date changes and deletion (supplier/notes still editable); fish deltas are
    netted (1000→1200 after 900 sold adds 200) and never go negative;
    soft delete + audit trail; closed-cycle transactions are frozen.
  - Listing filters, operator-without-dashboard sees only their own,
    company isolation, offline UUID idempotency (incl. concurrent).
  - Closing snapshot: ingresos, egresos = direct cycle egresos + FIFO
    consumption cost (raw purchases never included), utilidad, margen
    (null with no ingresos).
- Real Chrome run, nothing mocked: dynamic form per category, inline
  insumo/proveedor/especie/tipo creation, invoice upload to B2, oversell
  message, filters, edit refusal message, delete, operator view, close-cycle
  snapshot, cycle detail result, price histories.

### Push
```
git push -u origin feat/stage-7-transactions-cycle-closing
```

### Merge into develop, then delete the branch
```
gh pr create --base develop --head feat/stage-7-transactions-cycle-closing
gh pr merge --merge
git checkout develop
git pull origin develop
git push origin --delete feat/stage-7-transactions-cycle-closing
git branch -d feat/stage-7-transactions-cycle-closing
```

## Stage 8 — Dashboard & Reports (HU-24, HU-25, HU-26)

### Branch (from develop)
```
git checkout develop
git pull origin develop
git checkout -b feat/stage-8-dashboard-reports
```

### Commits
```
# KPIs + chart series share one endpoint and one set of filters. The
# response interceptor lets StreamableFile (exports) through unwrapped.
git add apps/backend/package.json package-lock.json apps/backend/src/app.module.ts apps/backend/src/common/interceptors/response.interceptor.ts apps/backend/src/modules/dashboard/dto apps/backend/src/modules/dashboard/dashboard.service.ts apps/backend/src/modules/dashboard/dashboard.controller.ts apps/backend/src/modules/dashboard/dashboard.module.ts apps/backend/src/modules/dashboard/reports.service.ts apps/backend/test/dashboard.e2e-spec.ts
git commit -m "feat: add dashboard KPI calculation endpoint"

git add apps/frontend/package.json apps/frontend/src/components/dashboard/charts.tsx apps/frontend/src/lib/dashboard
git commit -m "feat: add dashboard charts for income, expenses, and profit trend"

git add apps/backend/src/modules/dashboard/exports/cycle-pdf.ts
git commit -m "feat: add PDF export with company letterhead"

git add apps/backend/src/modules/dashboard/exports/cycle-excel.ts
git commit -m "feat: add Excel export with transaction detail"

git add apps/frontend/src/components/dashboard/export-buttons.tsx "apps/frontend/src/app/(app)/dashboard/page.tsx" "apps/frontend/src/app/(app)/cycles/[id]/page.tsx"
git commit -m "feat: add dashboard KPI cards and export buttons"

git add GIT_GUIDE.md
git commit -m "docs: update git guide for stage 8"
```

### Verification (done before merging)
- Backend e2e on `biocost_test` (10 new, 120 total) + unit (53), against a
  hand-computed dataset (two insumo purchases that must never count):
  - KPIs for active cycles: ingresos, egresos (direct + FIFO consumption),
    utilidad, margen, kg sold, costo/kg, fish sold — exact to the cent.
  - `scope=TODOS` adds closed cycles; purchases never leak into egresos.
  - Monthly series with running totals and a gap-free month axis; egresos
    by category including the FIFO consumption bucket; cost per cycle.
  - Cycle and date filters; empty range → zeros and null margen/costo-kg;
    invalid range or scope → 400.
  - Live KPIs of a cycle equal its closing snapshot exactly.
  - Access: operator without `puedeVerDashboard` → 403 (KPIs and exports),
    with it → 200; another company → 404 / zeros.
  - Excel read back with exceljs (sheets, rows, net amounts, FIFO cost,
    company data); PDF header/EOF and the B2 logo embedded as an image.
- Real Chrome run, nothing mocked: KPI cards match the hand math, bar/line/
  pie render with tooltips, date and cycle filters re-scope KPIs and charts,
  PDF and Excel downloaded and opened, export from the cycle detail, mobile
  without horizontal scroll, operator without access sees the lock message.

### Push
```
git push -u origin feat/stage-8-dashboard-reports
```

### Merge into develop, then delete the branch
```
gh pr create --base develop --head feat/stage-8-dashboard-reports
gh pr merge --merge
git checkout develop
git pull origin develop
git push origin --delete feat/stage-8-dashboard-reports
git branch -d feat/stage-8-dashboard-reports
```

## Stage 9 — PWA Offline Mode (HU-27 to HU-30)

### Branch (from develop)
```
git checkout develop
git pull origin develop
git checkout -b feat/stage-9-pwa-offline
```

### Commits
```
# Manifest + icons, Workbox service worker built after `next build`
# (scripts/build-sw.mjs; public/sw.js and public/workbox-v*/ are generated
# and git-ignored), offline indicator state, offline session start.
git add apps/frontend/package.json package-lock.json apps/frontend/.gitignore apps/frontend/eslint.config.mjs apps/frontend/next.config.ts apps/frontend/public/manifest.json apps/frontend/public/icons apps/frontend/scripts apps/frontend/src/app/manifest.ts apps/frontend/src/app/layout.tsx apps/frontend/src/app/offline apps/frontend/src/components/pwa/service-worker-registrar.tsx apps/frontend/src/components/pwa/install-button.tsx apps/frontend/src/components/providers.tsx apps/frontend/src/components/layout/app-header.tsx apps/frontend/src/lib/offline/install.ts apps/frontend/src/lib/offline/connectivity.ts apps/frontend/src/lib/offline/session-snapshot.ts apps/frontend/src/lib/auth/token-store.ts apps/frontend/src/lib/http-client.ts apps/frontend/src/components/auth/auth-provider.tsx
git commit -m "feat: add PWA manifest and service worker caching"

git add apps/frontend/src/lib/offline/db.ts apps/frontend/src/lib/offline/queue.ts apps/frontend/src/lib/transactions/types.ts "apps/frontend/src/app/(app)/transactions/transaction-form.tsx"
git commit -m "feat: add offline transaction queue with Dexie"

git add apps/frontend/src/lib/offline/sync.ts apps/frontend/src/components/pwa/sync-manager.tsx "apps/frontend/src/app/(app)/layout.tsx"
git commit -m "feat: implement warm-up ping and queue flush with backoff retry"

git add apps/backend/src/modules/transactions/transactions.service.ts apps/backend/src/modules/transactions/transactions.controller.ts apps/backend/test/transactions.e2e-spec.ts
git commit -m "feat: add backend idempotency check for offline transaction sync"

git add apps/frontend/src/components/pwa/offline-banner.tsx "apps/frontend/src/app/(app)/transactions/offline-queue.tsx" "apps/frontend/src/app/(app)/transactions/page.tsx"
git commit -m "feat: implement closed-cycle rejection handling for offline transactions"

git add GIT_GUIDE.md
git commit -m "docs: update git guide for stage 9"
```

### Verification (done before merging)
- Backend e2e on `biocost_test` (3 new, 123 total) + unit (53):
  - Queue sync (`X-Offline-Sync: true`) → 201 + `SINCRONIZADA`; a resend
    of the same `offlineUuid` → 200 with the same record; online creates
    keep `syncStatus` null.
  - Queued transaction for a closed cycle → 409 with the cycle's name.
  - Resend after the cycle closed still returns the already-synced record.
- Real Chrome run (persistent profile; servers stopped to cut the service
  worker's network too), 32/32 checks:
  - Installable: SW active, manifest without errors, no installability
    errors, install button, installed through Chrome (CDP `PWA.install`).
  - Offline reload served by the SW; offline banner with last-updated
    timestamp; cached history and inventory.
  - 4 offline creates queued in IndexedDB (`PENDIENTE`, client UUIDs);
    one deleted locally and never sent.
  - Reconnect: `GET /health` before the first POST; a 503 item backs off
    (retried ≥5 s later) without blocking the others; the closed-cycle item
    is `RECHAZADA` with its reason and kept after reload for its creator;
    the item whose UUID already reached the server is not duplicated.
  - Mobile without horizontal scroll; rejected item discarded by its creator.

### Push
```
git push -u origin feat/stage-9-pwa-offline
```

### Merge into develop, then delete the branch
```
gh pr create --base develop --head feat/stage-9-pwa-offline
gh pr merge --merge
git checkout develop
git pull origin develop
git push origin --delete feat/stage-9-pwa-offline
git branch -d feat/stage-9-pwa-offline
```

## Stage 9 follow-up — Server-side trace of offline rejections (HU-30)

Scope correction from the project owner (INSTRUCTIONS.md Section 6): a
rejected offline transaction must also be visible to the ADMIN, not only on
the operator's device. Done as a targeted fix branch on top of develop.

### Branch (from develop)
```
git checkout develop
git pull origin develop
git checkout -b fix/offline-rejections-admin-trace
```

### Commits
```
# Only the new note; the rest of the local INSTRUCTIONS.md copy is untouched.
git add -p INSTRUCTIONS.md
git commit -m "docs: require a server-side trace of offline rejections visible to admins"

# New offline_rejections table (outside `transactions`, so no total can
# include it), recorded by POST /transactions when a queue sync gets a
# definitive 4xx; GET /offline-rejections for admins.
git add apps/backend/src/modules/transactions/entities/offline-rejection.entity.ts apps/backend/src/modules/transactions/offline-rejections.service.ts apps/backend/src/modules/transactions/transactions.controller.ts apps/backend/src/modules/transactions/transactions.module.ts apps/backend/src/database/migrations/1796091482098-CreateOfflineRejections.ts apps/backend/test/transactions.e2e-spec.ts
git commit -m "feat: persist server-side trace of rejected offline transactions"

git add "apps/frontend/src/app/(app)/transactions/offline-rejections-admin.tsx" "apps/frontend/src/app/(app)/transactions/page.tsx" apps/frontend/src/lib/transactions/api.ts apps/frontend/src/lib/transactions/types.ts
git commit -m "feat: show offline sync rejections to admins"

git add GIT_GUIDE.md
git commit -m "docs: update git guide for offline rejections trace"
```

### Verification (done before merging)
- Backend e2e 124/124 (1 new) + unit 53/53:
  - A queued sale for a closed cycle → 409 and one `offline_rejections` row
    (who, cycle, category, amount, date, reason, status, timestamp) — a
    retry of the same UUID doesn't add another; an online (non-queue)
    refusal isn't recorded; operators get 403 on the list.
  - Cycle snapshot (totalIngresos/totalEgresos/utilidad/margen), dashboard
    KPIs for the cycle and for all cycles, and the transaction count are
    identical before and after the rejection.
- Real Chrome run (Stage 9 script + 3 checks, 35/35): the admin, on another
  browser, sees the operator's rejection with its reason; the closed cycle's
  totals and its dashboard KPIs stay unchanged; the operator's on-device view
  still shows it.

### Push
```
git push -u origin fix/offline-rejections-admin-trace
```

### Merge into develop, then delete the branch
```
gh pr create --base develop --head fix/offline-rejections-admin-trace
gh pr merge --merge
git checkout develop
git pull origin develop
git push origin --delete fix/offline-rejections-admin-trace
git branch -d fix/offline-rejections-admin-trace
```

## Stage 10 — Audit Trail Finalization & Seed Data (HU-32, HU-33)

### Branch (from develop)
```
git checkout develop
git pull origin develop
git checkout -b feat/stage-10-audit-seed
```

### Commits
```
# GET /audit-log (admin only, filterable, paginated). audit_logs gets a
# companyId (every writer now sets it; the migration backfills older rows
# from the audited entity) so an admin only reads their own company.
git add apps/backend/src/modules/audit-log apps/backend/src/database/migrations/1796092382537-AddAuditLogCompany.ts apps/backend/src/modules/catalogs/catalog.service.ts apps/backend/src/modules/companies/companies.service.ts apps/backend/src/modules/cycles/cycles.service.ts apps/backend/src/modules/farms/farms.service.ts apps/backend/src/modules/fish-stock/fish-stock.service.ts apps/backend/src/modules/inventory/inventory.service.ts apps/backend/src/modules/memberships/memberships.service.ts apps/backend/src/modules/transactions/transactions.service.ts apps/backend/test/audit-log.e2e-spec.ts
git commit -m "feat: add audit log query endpoint"

# npm run seed (root or apps/backend)
git add apps/backend/src/database/seeds/seed.ts apps/backend/package.json package.json
git commit -m "feat: add idempotent database seed script"

git add "apps/frontend/src/app/(app)/audit" apps/frontend/src/lib/audit "apps/frontend/src/app/(app)/transactions/offline-rejections-admin.tsx" apps/frontend/src/components/layout/app-header.tsx apps/frontend/scripts/build-sw.mjs
git commit -m "feat: add audit log viewer screen"

git add GIT_GUIDE.md
git commit -m "docs: update git guide for stage 10"
```

### Verification (done before merging)
- Seed run twice on the dev database: the first run created 2 users,
  1 company, 2 memberships, 1 farm, 4 proveedores, 2 especies, 2 tipos de
  servicio, 4 insumos, 2 cycles, 19 transactions (all 11 categories),
  6 FIFO consumptions, 2 fish losses, 1 adjustment and 1 cycle close.
  The second run created nothing: identical row counts in 17 tables,
  audit_logs and refresh_tokens included.
- Seeded figures match a hand calculation:
  - closed cycle: ingresos 18.140.000, egresos 6.179.000 (incl.
    FIFO across two lots), utilidad 11.961.000, margen 65,94 %;
  - two insumos in low-stock alert.
- The seed's 44 operations appear in the audit trail, attributed to the
  demo admin (34) and the demo operator (10).
- Backend e2e 128/128 (4 new: company isolation, before/after values,
  user/entity/action/date filters, pagination, admin only, validation) +
  unit 53/53.
- Real Chrome, 16/16 checks:
  - the demo credentials sign in;
  - the audit screen shows the 44 seed entries;
  - user, action, entity and date filters work;
  - the before/after diff highlights changes (stock 20 → 18,
    ACTIVO → CERRADO with the totals);
  - the offline-rejections tab works;
  - mobile without horizontal scroll;
  - the operator has neither the link nor access.

### Push
```
git push -u origin feat/stage-10-audit-seed
```

### Merge into develop, then delete the branch
```
gh pr create --base develop --head feat/stage-10-audit-seed
gh pr merge --merge
git checkout develop
git pull origin develop
git push origin --delete feat/stage-10-audit-seed
git branch -d feat/stage-10-audit-seed
```

## Stage 11 — Testing

### Branch (from develop)
```
git checkout develop
git pull origin develop
git checkout -b feat/stage-11-testing
```

### Commits
Unit specs sit next to the file they test (`*.spec.ts`), with mocked
repositories built from the shared fakes in `apps/backend/test/unit/fakes.ts`.
The runner is Vitest, which the project has used since Stage 1. Its API
matches Jest's, so the specs read like Jest + ts-jest.
```
# Cycles: ACTIVO → CERRADO, CERRADO is terminal, no writes on a closed cycle.
# The closing snapshot sums FIFO consumption and leaves out raw purchases.
git add apps/backend/test/unit/fakes.ts apps/backend/src/modules/cycles/cycles.service.spec.ts
git commit -m "test: add cycle state transition tests"

# Category → movement (purchase opens a lot; consumption is FIFO and never a
# Transaction; adjustment never touches finance), FIFO through the service,
# fish stock never negative, offline idempotency
git add apps/backend/src/modules/transactions/category-rules.spec.ts apps/backend/src/modules/transactions/transactions.service.spec.ts apps/backend/src/modules/inventory/inventory.service.spec.ts apps/backend/src/modules/fish-stock/fish-stock.service.spec.ts
git commit -m "test: add inventory movement and transaction tests"

# Guards (token-scoped company, forged/foreign tokens, roles) and the login
# rate limit through AuthService.login (5 failures → the 6th is a 429)
git add apps/backend/src/common/guards/tenancy-guards.spec.ts apps/backend/src/modules/auth/auth.service.spec.ts
git commit -m "test: add multi-tenancy scoping and rate limiting tests"

git add GIT_GUIDE.md
git commit -m "docs: update git guide for stage 11"
```

### Run the tests
```
cd apps/backend
npm test            # unit (mocked persistence, no database needed)
npm run test:e2e    # e2e against a fresh biocost_test database (Docker Postgres)
```

### Verification (done before merging)
- Unit: 133/133 (53 → 133, 80 new). E2e: 128/128 against a real Postgres.
- Mutation check: each of these deliberate bugs made the new specs fail.
  Every source file was restored afterwards.
  - FIFO lot order flipped to newest-first
  - cycle close without the consumption cost
  - login limit raised to 6
  - offlineUuid lookup skipped
  - fish-stock `>=` guard removed
  - MembershipGuard company check disabled
- Lint and build pass for the backend and the frontend.

### Push
```
git push -u origin feat/stage-11-testing
```

### Merge into develop, then delete the branch
```
gh pr create --base develop --head feat/stage-11-testing
gh pr merge --merge
git checkout develop
git pull origin develop
git push origin --delete feat/stage-11-testing
git branch -d feat/stage-11-testing
```

## Stage 12 — Final Polish & Bilingual Documentation

### Branch (from develop)
```
git checkout develop
git pull origin develop
git checkout -b feat/stage-12-final-polish
```

### Commits
```
git add README.md
git commit -m "docs: add English README with setup and deployment instructions"

git add README.es.md
git commit -m "docs: add Spanish README for SENA presentation"

# apps/backend/.env.example still listed the old CLOUDFLARE_R2_* keys; it now
# matches env.validation.ts (STORAGE_*, NODE_ENV, DB_SSL)
git add apps/backend/.env.example
git commit -m "fix: align backend env example with the storage configuration"

# e2e specs type-check cleanly:
# - supertest/types.js imported as a type-only import;
# - the refresh cookie is checked before it is used;
# - the exceljs Buffer is cast to the type exceljs declares;
# - @types/pg added, and global-setup's env typed.
# Also: the root scripts use --workspaces instead of the deprecated -ws.
git add apps/backend/test apps/backend/package.json package-lock.json package.json
git commit -m "chore: final cleanup and lint fixes"

git add GIT_GUIDE.md
git commit -m "docs: update git guide for stage 12"
```

### Verification (done before merging)
- Final review:
  - No leftover debugging `console.log`. The only ones left are the
    intended output of command-line scripts: the seed summary and the
    service-worker and icon generators.
  - No `TODO`/`FIXME`. The `TODOS` hits are the dashboard's "all cycles"
    scope value.
- `docker compose down && docker compose up -d --build`:
  - Postgres came back healthy.
  - `npm run seed` reported "Seed already applied: nothing to create", so
    it is still idempotent.
  - The backend (`/health` ok) and the frontend (`/login` 200) both
    answered.
  - The demo admin logged in, scoped to "Piscícola La Bendición (Demo)".
- Root `npm run lint` and `npm run build` pass. The backend type-check
  (`tsc --noEmit`, e2e specs included) shows 0 errors.
- Tests: unit 133/133, e2e 128/128.

### Push
```
git push -u origin feat/stage-12-final-polish
```

### Merge into develop, then delete the branch
```
gh pr create --base develop --head feat/stage-12-final-polish
gh pr merge --merge
git checkout develop
git pull origin develop
git push origin --delete feat/stage-12-final-polish
git branch -d feat/stage-12-final-polish
```

## Final release — develop → main (done 2026-12-09)
Only after Stage 12, with everything tested. `main` did not exist yet on the
remote, so it was created from `develop` at this step.

### Verification (done on develop before the merge)
```
docker compose --env-file apps/backend/.env up -d   # Postgres on 5433
npm test -w backend            # unit: 15 files, 133/133 passed
npm run test:e2e -w backend    # e2e: 8 files, 128/128 passed
npm run lint --workspaces      # backend + frontend: clean
npm run build --workspaces     # backend + frontend: ok
```
The frontend has no automated test suite; lint and the production build
(`next build` + service worker) are its checks.

### Merge
```
git checkout develop
git pull origin develop
git checkout -b main        # first time only; afterwards: git checkout main && git pull origin main
git merge develop
git push -u origin main
```

### Make main the default branch
GitHub had made `develop` the default branch, because it was pushed first.
```
gh repo edit Andres-1109/biocost --default-branch main
gh repo view Andres-1109/biocost --json defaultBranchRef -q .defaultBranchRef.name   # → main
```

### Keep develop
`develop` stays on the remote as the integration branch for later work.
Do not delete it. Future changes keep the same flow: feature branch →
PR into `develop` → merge `develop` into `main` for each release.
```
git ls-remote --heads origin   # develop and main point to the same commit
```

### Sync this guide update
This guide update was committed on `develop` and then merged into `main`,
so the two branches stay identical:
```
git checkout develop
git add GIT_GUIDE.md
git commit -m "docs: record final release to main in git guide"
git push origin develop
git checkout main
git pull origin main
git merge develop
git push origin main
```

## Post-release — Register insumo consumption from the cycle detail

The FIFO consumption endpoint existed since Stage 6, but no screen called it:
a real user had no way to register feed or chemicals used by a cycle.

### Branch (from develop)
```
git checkout develop
git pull origin develop
git checkout -b feat/cycle-consumption-ui
```

### Commits
```
git add apps/backend
git commit -m "feat(inventory): make consumption idempotent by offlineUuid"

git add apps/frontend/src/lib/offline apps/frontend/src/components/pwa apps/frontend/src/app/(app)/transactions/offline-queue.tsx
git commit -m "feat(offline): queue insumo consumptions alongside transactions"

git add apps/frontend/src/lib/inventory "apps/frontend/src/app/(app)/cycles/[id]"
git commit -m "feat(cycles): register consumption from the cycle detail"

git add GIT_GUIDE.md
git commit -m "docs: add cycle consumption UI to git guide"
```

### Verification (done before merging)
- Backend: unit 133/133, e2e 129/129 (new: a resent `offlineUuid` returns the
  original consumption and never draws the stock twice).
- Frontend: lint, type-check and production build pass.
- Against the local API: a consumption from the operator draws the stock
  once, a queue resend returns the same record, and it is listed in the cycle.
- New migration `AddConsumoOfflineUuid` runs on boot (Render applies it on
  deploy).

### Push and PR into develop
```
git push -u origin feat/cycle-consumption-ui
gh pr create --base develop --head feat/cycle-consumption-ui
```

### Release to main (after testing and merging the PR)
```
git checkout main
git pull origin main
git merge develop
git push origin main
```
