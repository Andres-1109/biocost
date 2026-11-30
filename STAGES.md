# STAGES.md — Sequential Build Plan for Biocost

> **Before executing any stage, read `INSTRUCTIONS.md` completely.**
> Execute ONE stage at a time. After each stage, update `GIT_GUIDE.md`.
> Model recommendation is noted per stage — switch models with `/model` BETWEEN stages, not mid-stage.

---

## Stage 1 — Monorepo Scaffolding & Shared Infrastructure
**Recommended model: Sonnet**

### Objective
Set up the monorepo, both apps, Docker Compose for local Postgres, and the cross-cutting pieces every later stage depends on.

### Tasks
1. Initialize monorepo (`apps/backend`, `apps/frontend`). Use npm/pnpm workspaces.
2. **Backend:** NestJS + Express scaffold. Install `@nestjs/typeorm`, `typeorm`, `pg`, `@nestjs/jwt`, `@nestjs/passport`, `passport-jwt`, `bcrypt`, `class-validator`, `class-transformer`, `@nestjs/config`.
3. **Frontend:** Next.js scaffold with `next-pwa` installed and a basic `manifest.json` placeholder (full PWA config comes in Stage 9).
4. `docker-compose.yml`: PostgreSQL service with volume, matching the version Neon uses (PostgreSQL 16+).
5. Configure `TypeOrmModule` via `@nestjs/config` with env variables.
6. Create `.env.example` for both apps (see INSTRUCTIONS.md Section 9).
7. Global `ResponseInterceptor` and `HttpExceptionFilter` (Section 8 format).
8. Global `ValidationPipe` (whitelist, forbidNonWhitelisted, transform).
9. Create the base entity class (`id`, `createdAt`, `updatedAt`, `deletedAt`) that other entities extend.
10. **Frontend shared HTTP client:** a single Axios instance (or fetch wrapper) with 45–60s timeout and a retry-once interceptor, per INSTRUCTIONS.md Section 6. This is used by every frontend API call from here on.
11. ESLint + Prettier for both apps.
12. Verify: `docker-compose up` starts Postgres, backend connects, backend and frontend both boot locally.

### Frontend UI Tasks (this stage: shell only, no real screens yet)
13. Base app shell: root layout, a shared design system starting point (pick a component library — e.g., shadcn/ui or Chakra — and wire it in now so every later stage's UI is consistent, rather than each stage inventing its own styling approach).
14. Placeholder route structure for what's coming: `/login`, `/dashboard`, `/companies`, `/farms`, `/cycles`, `/transactions`, `/inventory`, `/settings` — empty pages for now, just so routing exists before Stage 3 fills in the first real screen.
15. A reusable loading/error boundary component, used by every data-fetching screen from here on.

### Addendum — Brand Identity Patch
If Stage 1 was already executed before INSTRUCTIONS.md Section 15 (UI Visual Identity & Design System) existed, apply it now as a follow-up patch rather than rebuilding the stage: add the Biocost color palette as Tailwind tokens, build the `FishSpinner` and `BubbleBackground` components, swap the loading/error boundary (task 15) to use `FishSpinner`, and apply the palette to the existing app shell. See INSTRUCTIONS.md Section 15 for full detail. Commit: `feat: add Biocost visual identity (palette, fish spinner, bubble background)`.

### Deliverables
- Working monorepo, both apps booting
- Docker Compose with Postgres
- Global interceptor/filter/pipe
- Shared frontend HTTP client with timeout+retry
- App shell, design system choice, placeholder routes
- `GIT_GUIDE.md` created

### Suggested Commits
1. `chore: scaffold monorepo with backend and frontend apps`
2. `chore: configure TypeORM, Docker Compose, and environment variables`
3. `feat: add global response interceptor and exception filter`
4. `feat: add shared frontend HTTP client with timeout and retry`
5. `feat: add app shell, design system, and placeholder routes`

---

## Stage 2 — Shared Infrastructure: Email, File Storage, Audit Log, Encryption
**Recommended model: Opus** — security-sensitive (encryption correctness) and used everywhere downstream; worth getting right once. **Moved ahead of Auth** because HU-04 (password reset) needs the Email module to exist first.

### Objective
Build the cross-cutting modules every later stage will call.

### Tasks
1. **Email module:** Resend wrapper service (`sendPasswordResetEmail`, generic `send`).
2. **File storage module:** Backblaze B2 (S3-compatible, private bucket) presigned URL generation (`getUploadUrl(key)`, `getDownloadUrl(key)`). Client uploads directly to B2; only the object key is persisted, and reads go through short-lived presigned GET URLs.
3. **Audit log module:** `AuditLog` entity + injectable `AuditLogService.log({ userId, action, entityName, entityId, previousValue, newValue })`. Design it to be called from any service without tight coupling.
4. **Encryption utility:** AES-256-GCM helper (`encrypt(plaintext)`, `decrypt(ciphertext)`) using `ENCRYPTION_KEY` from env. Apply to `Company.nit` as the first real usage (Stage 4).
5. Verify: upload a test file to B2 and retrieve a presigned read URL for it; send a test email; write and read back an audit log entry; encrypt/decrypt a round-trip value.

### Frontend UI Tasks
6. **Reusable file upload component:** handles requesting a presigned URL from the backend, uploading directly to B2, and showing upload progress/errors. This single component is reused later for the company logo (Stage 4) and invoice attachments (Stage 7) — build it generically now so it isn't duplicated.

### Deliverables
- Email, file storage, audit log, and encryption modules ready for reuse
- Reusable frontend file upload component
- `GIT_GUIDE.md` updated

### Suggested Commits
1. `feat: add Resend email module`
2. `feat: add Cloudflare R2 file storage module with presigned URLs` (then `refactor: move file storage to a private Backblaze B2 bucket with presigned reads`)
3. `feat: add audit log module`
4. `feat: add AES-256-GCM encryption utility`
5. `feat: add reusable frontend file upload component`

---

## Stage 3 — Auth & Multi-Tenancy (HU-01 to HU-08)
**Recommended model: Opus** — multi-tenant membership resolution, refresh token revocation, and rate limiting interact in ways worth getting right the first time.

### Objective
Full authentication, multi-company membership, and role-based access.

### Tasks
1. Entities: `User`, `Company`, `Membership`, `RefreshToken`, `LoginAttempt` (INSTRUCTIONS.md Section 3).
2. `POST /auth/register` (HU-01): creates User + Company + Membership(ADMIN) atomically (use a transaction).
3. `POST /auth/login` (HU-02): validates credentials, checks `LoginAttempt` rate limit (5 fails / 15 min block). If the user has exactly one active Membership, issues a token pair already scoped to it. If more than one, returns the membership list and requires `POST /auth/select-membership` (see INSTRUCTIONS.md Section 5, "JWT & Sessions — Membership Scoping Mechanism" for the full mechanism).
4. `POST /auth/select-membership`: issues the real access+refresh token pair scoped to the chosen `membershipId`/`companyId`. Also the endpoint used to switch active company mid-session.
5. `POST /auth/refresh` (HU-03): rotates access token from a valid refresh token, preserving the same `membershipId` scope; validates against `RefreshToken` table (not just JWT signature) so revocation works.
6. `POST /auth/forgot-password` + `POST /auth/reset-password` (HU-04): uses Stage 2's Email module for the one-time, 30-min-expiry reset link. Rate limited (3/15min per email).
7. `PATCH /auth/change-password` (HU-05): requires current password, revokes all other refresh tokens for that user on success.
8. `POST /memberships` (HU-06): Admin creates an operator — if email exists as a User already, only create the new Membership; otherwise create User + Membership.
9. `PATCH /memberships/:id/deactivate` (HU-07): soft delete (`isActive = false`), never physical delete. Historical transactions keep showing the user's name.
10. `PATCH /memberships/:id/dashboard-access` (HU-08): toggles `puedeVerDashboard`.
11. **Guards:** `JwtAuthGuard` (global), `MembershipGuard` (reads companyId/role/membershipId from the JWT payload, rejects cross-company access), `RolesGuard` (ADMIN/OPERADOR).
12. **Decorators:** `@CurrentUser()`, `@CurrentMembership()`, `@Roles()`, `@Public()`.
13. Verify: register → login → multi-membership selection → protected route → cross-company access correctly rejected → rate limit triggers after 5 fails → switching membership issues a correctly re-scoped token.

### Frontend UI Tasks
14. **Login page** and **register page** (email/password/company name form, per HU-01).
15. **Membership selector screen** — shown only when login returns more than one active membership; a simple list to pick which company to enter.
16. **Authenticated layout:** nav bar/sidebar with the active company name, a company switcher (calls `/auth/select-membership` again), and a logout action. Every screen built from Stage 4 onward lives inside this layout.
17. **Forgot/reset password pages**, and a **change password** form inside a basic settings/profile page.
18. **Operator management screen** (Admin only): list operators for the active company, create-operator form, deactivate action, and the dashboard-access toggle per operator (HU-06/07/08).
19. Route guarding on the frontend: redirect to `/login` when there's no valid session; redirect away from `/login` when already authenticated.

### Deliverables
- Full auth + multi-tenancy flow working, end to end through the UI
- `GIT_GUIDE.md` updated

### Suggested Commits
1. `feat: add User, Company, Membership, RefreshToken entities`
2. `feat: implement register and login with rate limiting`
3. `feat: implement membership selection and scoped token issuance`
4. `feat: implement refresh token rotation and revocation`
5. `feat: implement forgot/reset/change password flows`
6. `feat: implement membership creation, deactivation, and dashboard access toggle`
7. `feat: add membership-scoped guards and custom decorators`
8. `feat: add login, register, and membership selector screens`
9. `feat: add authenticated layout with company switcher`
10. `feat: add operator management screen`

---

## Stage 4 — Companies & Farms (HU-09, HU-10)
**Recommended model: Sonnet**

### Objective
Company profile management and farm CRUD with the soft-delete guard.

### Tasks
1. `PATCH /companies/me` (HU-09): update name, nit (encrypted via Stage 2's utility), address, phone; logo upload via the file storage module from Stage 2.
2. `POST /farms`, `GET /farms`, `PATCH /farms/:id` (HU-10): name + location, scoped to the active company.
3. `PATCH /farms/:id/deactivate`: blocked with a clear error if the farm has any `Cycle` with `status = ACTIVO` (checked in Stage 5's Cycle entity — if built out of order, stub the check now and finalize in Stage 5).
4. Verify: company update with logo, farm CRUD, deactivation blocked correctly when an active cycle exists.

### Frontend UI Tasks
5. **Company profile screen:** edit form (name, NIT, address, phone) with the Stage 2 file upload component for the logo.
6. **Farms screen:** list, create/edit form, deactivate action with the "has an active cycle" error shown clearly when blocked.

### Deliverables
- Working `/companies` and `/farms` endpoints, with their screens
- `GIT_GUIDE.md` updated

### Suggested Commits
1. `feat: add company profile update with logo upload`
2. `feat: add farms CRUD with active-cycle deactivation guard`
3. `feat: add company profile and farms screens`

---

## Stage 5 — Production Cycles (HU-11, HU-13; HU-12 partial)
**Recommended model: Sonnet**

### Objective
Cycle lifecycle: create, list/compare historically. The close endpoint's full financial calculation is deferred to Stage 7 (see note below).

### Tasks
1. `Cycle` entity (INSTRUCTIONS.md Section 3).
2. `POST /cycles` (HU-11): farm, fechaSiembra, name. Status starts `ACTIVO`. Multiple `ACTIVO` cycles can coexist (one per farm/pond) — they all share the same company-level insumo inventory (this is why purchases aren't cycle-scoped, see INSTRUCTIONS.md Section 4.3).
3. `PATCH /cycles/:id/close` (HU-12) — **stub only here**: Admin only, sets `status = CERRADO` and `fechaCosecha`, blocks further transactions against it. Leave `totalIngresos`/`totalEgresos`/`utilidadNeta`/`margen` as null/zero for now.
4. `GET /cycles` (HU-13): comparative list/table, sortable, filterable by farm and date range.
5. **Note for Stage 7:** once `Transaction`, `ConsumoInventario`, and the alevinos/mano de obra/mantenimiento fields exist, come back and complete the close endpoint's calculation: totalIngresos = sum of INGRESO transactions for the cycle; totalEgresos = sum of EGRESO transactions with that cycleId (alevinos, mano de obra, mantenimiento, servicios, transporte, otros) **plus** the sum of `ConsumoInventario.costoCalculado` for that cycle (the FIFO-costed insumo consumption — NOT the raw purchase amounts, which aren't cycle-scoped).
6. Verify: create cycle, close it (stub), confirm closed cycle rejects new transactions once Stage 7 exists.

### Frontend UI Tasks
7. **Cycles screen:** comparative list/table (sortable, filterable by farm and date range) and a create-cycle form.
8. **Close-cycle action:** trigger with confirmation; the result view shows the financial fields as "pending" or "incomplete" until Stage 7 finalizes the real calculation.

### Deliverables
- Working `/cycles` create/list endpoints, close stub, with their screens
- `GIT_GUIDE.md` updated

### Suggested Commits
1. `feat: add Cycle entity and creation endpoint`
2. `feat: implement cycle closing stub (status transition only)`
3. `feat: add cycle listing with sorting and filtering`
4. `feat: add cycles list, create form, and close-cycle UI`

---

## Stage 6 — Providers, Catalogs & Inventory (HU-19, HU-21 to HU-23, HU-34 to HU-38)
**Recommended model: Opus** — upgraded from Sonnet: FIFO lot costing and the fish-stock/mortality rules are genuinely tricky to get right the first time, and this stage is now a prerequisite for most of Stage 7. **Still ahead of Transactions**, because the purchase flow (Stage 7) needs these catalogs and the FIFO/fish-stock machinery to already exist.

### Objective
Build every shared catalog (`Proveedor`, `Especie`, `TipoServicio`, `Insumo`), the FIFO lot-costing engine for insumo consumption, the live fish-stock tracker, and low-stock alerts. This stage does NOT include the purchase flow itself (that's a side effect of Transaction creation in Stage 7) — it builds everything the purchase flow will call.

### Tasks
1. **Entities:** `Insumo`, `Inventario`, `AjusteInventario`, `Proveedor`, `LoteInventario`, `ConsumoInventario`, `Especie`, `ExistenciaPez`, `PerdidaPez`, `TipoServicio` (INSTRUCTIONS.md Section 3).
2. **Proveedor catalog** (new): `POST /proveedores`, `GET /proveedores/search?q=`, `PATCH /proveedores/:id/deactivate`. Same deduplicated-search pattern as insumos — nombre, personaContacto, telefono, direccion.
3. **Insumo catalog:** `POST /insumos`, `GET /insumos/search?q=` (typeahead, normalized/deduplicated matching — case + whitespace-insensitive, or Postgres `pg_trgm` similarity extension), `PATCH /insumos/:id/deactivate`.
4. **Especie catalog** (new): `POST /especies`, `GET /especies/search?q=`, `PATCH /especies/:id/deactivate`. Same pattern, used for alevinos and fish stock.
5. **TipoServicio catalog** (new): `POST /tipos-servicio`, `GET /tipos-servicio/search?q=`, `PATCH /tipos-servicio/:id/deactivate`. `categoriaPadre` is `MANO_DE_OBRA` or `MANTENIMIENTO`.
6. **FIFO consumption engine** (HU-22): `POST /cycles/:cycleId/consumo-insumo` — given `insumoId` + `cantidad`, draw down `LoteInventario` rows for that insumo ordered by `fechaCompra` ascending until the quantity is covered (possibly spanning several lots), compute `costoCalculado` as the sum of `quantity_drawn × lot.precioUnitario`, store the `loteBreakdown`, decrement each lot's `cantidadRestante` and the aggregate `Inventario.stock`. Non-financial — no `monto` field. If stock is insufficient, allow it with a warning and cost the shortfall at the most recent lot's price (INSTRUCTIONS.md Section 4.4).
7. **Manual adjustment** (HU-21): `POST /insumos/:id/adjust` — positive or negative, requires `motivo`, never touches financial KPIs, writes `AuditLog`, visually distinguishable from purchase/consumption movements in the insumo's history.
8. **Fish stock** (HU-36): `ExistenciaPez` read endpoint (`GET /cycles/:cycleId/peces`) showing current count per especie for that cycle. Increment/decrement logic itself is wired from Stage 7 (alevinos purchase, venta de pescado) and this stage's own mortality endpoint — this stage just needs the entity and the read/query logic in place.
9. **Mortality/loss** (HU-37, new): `POST /cycles/:cycleId/perdida-pez` — especieId, cantidad, motivo (required), fecha. Decrements `ExistenciaPez.cantidadActual` — reject if it would go negative (hard check, not a soft warning). Writes `AuditLog`.
10. **Price history endpoints** (HU-19, HU-34, HU-38): `GET /insumos/:id/price-history` (from `LoteInventario`), `GET /tipos-servicio/:id/price-history` (from `Transaction`, built once Stage 7 exists — stub or implement here reading an empty/placeholder table for now, finalize when Stage 7 lands). `GET /especies/:id/price-history` similarly depends on Stage 7's `Transaction.especieId`.
11. Low-stock alert (HU-23): per-insumo `umbralAlerta`; indicator when `stock < umbralAlerta`.
12. Verify: FIFO draws from the correct (oldest) lot first and spans lots correctly when needed; fish stock never goes negative; manual adjustment never affects financial totals; search endpoints correctly match near-duplicate names.

### Frontend UI Tasks
13. **Catalog CRUD screens** for Proveedores, Insumos, Especies, and Tipos de Servicio: list + create/edit form + deactivate action, each using the typeahead search component (searchable select with inline "create new" option) that Stage 7's transaction form will also reuse.
14. **Inventory levels view:** stock per insumo with a visible low-stock indicator; a manual adjustment form (motivo required), visually distinct from purchase/consumption movements in the history.
15. **Fish stock view:** current `ExistenciaPez` per cycle + especie (read-only here; the numbers move once Stage 7 wires alevinos/venta).
16. **Mortality/loss form:** especie, cantidad, motivo, fecha — with the "cannot go negative" rejection surfaced clearly.
17. **Price-history views** for insumo, especie, and tipo de servicio (will show placeholder/empty data until Stage 7 lands; wire them for real once it does).

### Deliverables
- All catalogs (Proveedor, Insumo, Especie, TipoServicio) with deduplicated search, with their CRUD screens
- FIFO consumption engine with lot breakdown
- Fish stock tracking + mortality recording, with their screens
- Manual adjustments, low-stock alerts, price-history endpoints (fully working once Stage 7 lands)
- `GIT_GUIDE.md` updated

### Suggested Commits
1. `feat: add Proveedor, Especie, and TipoServicio catalogs with deduplicated search`
2. `feat: add Insumo catalog CRUD with deduplicated search`
3. `feat: add LoteInventario and FIFO consumption engine`
4. `feat: add manual inventory adjustment with audit logging`
5. `feat: add fish stock tracking and mortality/loss recording`
6. `feat: add low-stock alert threshold and price-history endpoints`
7. `feat: add catalog CRUD screens with searchable typeahead select`
8. `feat: add inventory levels, fish stock, mortality, and price-history screens`

---

## Stage 7 — Transactions, Fish Stock Wiring & Cycle Closing Finalization (HU-12 finalized, HU-14 to HU-18, HU-20)
**Recommended model: Opus** — cascading logic across the financial transaction, the insumo purchase→lot side effect, alevinos→fish-stock side effect, venta→fish-stock side effect, invoice attachments, role restrictions, audit log, and the cycle-closing formula. Easy to get a direction wrong (purchase vs. consumption, stock increment vs. decrement) — see INSTRUCTIONS.md Section 4.

### Objective
Full transaction CRUD covering every category's specific side effects, then finalize the cycle-closing calculation deferred from Stage 5.

### Tasks
1. `Transaction` entity (INSTRUCTIONS.md Section 3, now with `proveedorId`, `especieId`, `tipoServicioId`, `cantidadPeces`). Include `offlineUuid` and `syncStatus` fields now even though the offline flow isn't built until Stage 9 — the schema needs them from the start.
2. `POST /transactions` (HU-14, HU-15, HU-20) — branch by categoria:
   - **ALIMENTO_CONCENTRADO / INSUMOS_QUIMICOS:** `cycleId` is null. Requires `insumoId` (via Stage 6's search/inline-create) and `proveedorId`. Creates a `LoteInventario` row and increments `Inventario.stock` atomically with the transaction (INSTRUCTIONS.md Section 4.3). Never decrements here.
   - **ALEVINOS:** `cycleId` required. Requires `especieId` (via Stage 6's search/inline-create), `proveedorId`, `cantidadPeces`. Increments `ExistenciaPez.cantidadActual` for that cycle+especie (Section 4.5).
   - **MANO_DE_OBRA / MANTENIMIENTO:** `cycleId` required. Requires `tipoServicioId` (via Stage 6's search/inline-create) and `proveedorId`; `cantidad` for unit-based price comparison; `descripcion` for cost-affecting notes (Section 4.7).
   - **VENTA_PESCADO (INGRESO):** `cycleId` required. Requires `especieId` and `cantidadPeces` regardless of whether billed `por kg` or `por unidad`. Decrements `ExistenciaPez.cantidadActual` — reject if it would go negative.
   - **MANTENIMIENTO / SERVICIOS / TRANSPORTE / OTROS / VENTA_SUBPRODUCTOS / OTROS_INGRESOS:** `cycleId` required, no special side effects beyond the standard fields.
3. Invoice attachment (HU-16): optional `facturaUrl`, via the Stage 2 file storage module. jpg/jpeg/png/pdf, max 5MB.
4. `PATCH /transactions/:id`, `DELETE /transactions/:id` (HU-17): Admin only, never Operador. Only on `ACTIVO` cycles (for cycle-scoped categories) or at any time for insumo purchases (which have no cycle to check against — but still require reversing the correct `LoteInventario`/`ExistenciaPez` side effect). Writes `AuditLog` with previous/new values.
5. `GET /transactions` (HU-18): filters by date range, cycle, categoria, type. An Operador without `puedeVerDashboard` sees only their own registrations.
6. **Finalize `PATCH /cycles/:id/close` (HU-12, deferred from Stage 5):** totalIngresos = sum of INGRESO transactions with that cycleId; totalEgresos = sum of EGRESO transactions with that cycleId (alevinos, mano de obra, mantenimiento, servicios, transporte, otros) **plus** sum of `ConsumoInventario.costoCalculado` for that cycle. Compute utilidadNeta and margen from those.
7. Complete the price-history endpoints stubbed in Stage 6 (`GET /especies/:id/price-history`, `GET /tipos-servicio/:id/price-history`) now that `Transaction` carries the needed fields.
8. Verify: ALL business rules from INSTRUCTIONS.md Section 4, especially: insumo purchases never touch a cycle; alevinos/venta correctly move fish stock; cycle closing sums FIFO-costed consumption, not raw purchase amounts.

### Frontend UI Tasks
9. **Transaction form:** a single dynamic form that changes its required fields by `categoria` (insumo+proveedor selects for purchases, especie+proveedor+cantidadPeces for alevinos, tipoServicio+proveedor+cantidad for mano de obra/mantenimiento, especie+cantidadPeces for venta de pescado, etc.) — reusing Stage 6's searchable-select components with their inline "create new" modals.
10. **Transaction list** with filters (date range, cycle, categoria, type); an Operador without `puedeVerDashboard` sees only their own entries, enforced in the UI as well as the API.
11. **Admin-only edit/delete controls** on the transaction list, hidden entirely for Operador.
12. **Invoice attachment upload** on the transaction form, reusing Stage 2's file upload component.
13. **Finalized close-cycle screen:** replace Stage 5's placeholder financial fields with the real snapshot (totalIngresos, totalEgresos, utilidadNeta, margen).

### Deliverables
- Full transaction lifecycle covering every category's side effects, with its dynamic form and list UI
- Finalized cycle-closing financial snapshot, reflected in the UI
- Working price-history endpoints for insumos, especies, and tipos de servicio
- `GIT_GUIDE.md` updated

### Suggested Commits
1. `feat: add Transaction entity with category-specific fields and offline sync fields`
2. `feat: implement insumo purchase transaction with lot creation`
3. `feat: implement alevinos purchase and venta de pescado with fish stock side effects`
4. `feat: implement mano de obra and mantenimiento transactions with tipo servicio`
5. `feat: add invoice attachment support via file storage module`
6. `feat: implement admin-only edit/delete with side-effect reversal and audit log`
7. `feat: finalize cycle closing with FIFO-costed financial snapshot`
8. `feat: complete especie and tipo servicio price-history endpoints`
9. `feat: add dynamic transaction form with category-dependent fields`
10. `feat: add transaction list with filters and admin-only edit/delete`
11. `feat: wire finalized financial snapshot into close-cycle screen`

---

## Stage 8 — Dashboard & Reports (HU-24 to HU-26)
**Recommended model: Sonnet**

### Objective
KPI dashboard, charts, and Excel/PDF export.

### Tasks
1. `GET /dashboard/kpis` (HU-24): utilidad neta, margen %, costo total por ciclo, costo por kg, ingresos vs egresos acumulados. Filterable by cycle or consolidated across active cycles.
2. Frontend charts (HU-25) with Recharts or Chart.js: bar (ingresos vs egresos por mes), line (evolución de utilidad), pie (distribución de egresos por categoría). All respect the same date/cycle filters as the KPI endpoint.
3. Export endpoints (HU-26): `GET /cycles/:id/export/pdf` (company letterhead from Stage 4's logo/data, KPI summary, transaction table, expense distribution chart) and `GET /cycles/:id/export/excel` (line-by-line transaction detail via exceljs). Uses the file storage module from Stage 2 if the PDF needs to persist a copy; otherwise streams the file directly.
4. Verify: KPIs match manually-calculated test data, charts render correctly, both exports open and contain accurate data.

### Frontend UI Tasks
5. **KPI cards/widgets** on the dashboard screen (utilidad neta, margen %, costo por kg, etc.), alongside the charts from task 2, both respecting the same cycle/date filters.
6. **Export buttons** (PDF, Excel) that trigger the Stage 8 export endpoints and download the result.

### Deliverables
- Working dashboard, charts, and export endpoints, with the full dashboard screen
- `GIT_GUIDE.md` updated

### Suggested Commits
1. `feat: add dashboard KPI calculation endpoint`
2. `feat: add dashboard charts for income, expenses, and profit trend`
3. `feat: add PDF export with company letterhead`
4. `feat: add Excel export with transaction detail`
5. `feat: add dashboard KPI cards and export buttons`

---

## Stage 9 — PWA Offline Mode (HU-27 to HU-30)
**Recommended model: Opus** — the hardest stage by the project's own prioritization notes: Service Worker caching, IndexedDB queue, background sync, idempotency, and conflict resolution all interact.

### Objective
Installable PWA with offline transaction creation and resilient background sync.

### Tasks
1. Complete `manifest.json` (icon, name, colors) and verify the install prompt appears (HU-27).
2. Service Worker (Workbox via `next-pwa`) caches the latest historial and inventario reads; show a clear offline-mode indicator with last-updated timestamp when offline (HU-28).
3. **Offline transaction queue** (HU-29): Dexie.js wraps IndexedDB. Each transaction created offline gets a client-generated UUID (`offlineUuid`) and is stored in a local `PENDIENTE` queue. Creating is the only offline-allowed write — no offline edit/delete. A queued-but-unsynced transaction CAN be deleted locally.
4. **Sync logic** (HU-29/HU-30, per INSTRUCTIONS.md Section 6): on reconnect or app load with a non-empty queue, send the warm-up `GET /health` ping (60–90s timeout) first, then flush the queue with per-item exponential backoff retry on failure.
5. **Backend idempotency** (HU-30): `POST /transactions/sync` (or reuse `POST /transactions` with `offlineUuid` in the body) checks whether that UUID was already processed; if so, returns the existing record instead of duplicating.
6. **Conflict handling** (HU-30): if the transaction's cycle was closed while offline, mark it `RECHAZADA` with a visible reason, keep it locally (don't delete), and surface it in the history of the operator who created it, not just the admin.
7. Verify: install the PWA, go offline, create transactions, reconnect, confirm correct sync — including a deliberately-closed-cycle rejection scenario and a duplicate-UUID resend scenario.

### Deliverables
- Fully working offline-first PWA flow
- `GIT_GUIDE.md` updated

### Suggested Commits
1. `feat: add PWA manifest and service worker caching`
2. `feat: add offline transaction queue with Dexie`
3. `feat: implement warm-up ping and queue flush with backoff retry`
4. `feat: add backend idempotency check for offline transaction sync`
5. `feat: implement closed-cycle rejection handling for offline transactions`

---

## Stage 10 — Audit Trail Finalization & Seed Data (HU-32, HU-33)
**Recommended model: Sonnet**

### Objective
Expose the audit log for review and populate the database with demo data.

### Tasks
1. `GET /audit-log` (HU-32): Admin-only view, filterable, showing user, action, entity, timestamp, before/after values.
2. Seed script (HU-33) using TypeORM repositories (NOT Prisma, despite the original document's wording):
   - 1 demo company, 1 farm
   - Insumo catalog with at least 3 items
   - 2 cycles (1 closed with full history, 1 active)
   - Varied transactions across all categories
   - Inventory with at least one insumo in low-stock alert
   - At least one manual inventory adjustment example
   - Users: `admin@demo.com` / `Demo1234` (ADMIN), `operador@demo.com` / `Demo1234` (OPERADOR)
3. Idempotent: running the seed twice must not duplicate data.
4. Verify: `npm run seed` twice, confirm no duplicates; audit log shows entries generated by the seed's own operations if applicable, or confirm it's excluded from seeding noise.

### Frontend UI Tasks
5. **Audit log viewer screen** (Admin only): filterable table showing user, action, entity, timestamp, and a before/after value diff view.

### Deliverables
- Audit log endpoint, with its viewer screen
- Idempotent seed script
- `GIT_GUIDE.md` updated

### Suggested Commits
1. `feat: add audit log query endpoint`
2. `feat: add idempotent database seed script`
3. `feat: add audit log viewer screen`

---

## Stage 11 — Testing
**Recommended model: Sonnet** (switch to Opus only if coverage of the offline-sync logic specifically turns up issues)

### Objective
Cover the logic most likely to break silently — no fixed coverage target, since there's no rubric, but don't skip this.

### Tasks
1. Cycle state transitions: ACTIVO → CERRADO is terminal, no further transactions accepted.
2. Transaction category → inventory movement: purchase increments `Inventario.stock` and creates a lot, consumption decrements via FIFO and never touches a `Transaction`, manual adjustment never touches financial totals.
3. **FIFO correctness:** consumption draws from the oldest lot first, and correctly spans multiple lots when the oldest alone doesn't cover the requested quantity — assert the computed `costoCalculado` matches the expected weighted cost.
4. **Fish stock integrity:** a sale or mortality record that would push `ExistenciaPez.cantidadActual` negative is rejected; an alevinos purchase and a sale/mortality correctly increment/decrement it.
5. **Cycle closing calculation:** totalEgresos correctly includes FIFO-costed insumo consumption plus direct cycle-scoped egresos, and excludes raw insumo purchase amounts (which aren't cycle-scoped).
6. Membership-based scoping: a user cannot read/write another company's data even with a valid token for a different company.
7. Offline sync idempotency: resubmitting the same `offlineUuid` does not duplicate a transaction.
8. Rate limiting: 5 failed logins blocks the 6th attempt within the window.
9. Use Jest + ts-jest, mocked repositories where reasonable.

### Deliverables
- Test suite covering the five areas above
- `GIT_GUIDE.md` updated

### Suggested Commits
1. `test: add cycle state transition tests`
2. `test: add inventory movement and transaction tests`
3. `test: add multi-tenancy scoping and rate limiting tests`

---

## Stage 12 — Final Polish & Bilingual Documentation
**Recommended model: Sonnet**

### Objective
Prepare all final deliverables: bilingual README, deployment checklist, final cleanup.

### Tasks
1. Write `README.md` (English) and `README.es.md` (Spanish) — same substantive content in both (INSTRUCTIONS.md Section 12):
   - Project description, framed as a real product for aquaculture producers (not only an academic deliverable)
   - Architecture section: name it (NestJS modular standard), list pros/cons, justify the choice (INSTRUCTIONS.md Section 2)
   - Tech stack table
   - Prerequisites and local setup (Docker Compose)
   - Environment variables (both apps)
   - How to run the seed, test credentials
   - Deployment targets: Vercel (frontend), Render (backend), Neon (DB), Backblaze B2 (files), Resend (email)
   - Cold-start note: explain the Render free-tier sleep behavior and how the app handles it (HTTP client timeout/retry + warm-up ping for sync), so evaluators don't mistake a slow first request for a bug
   - How to run tests
   - API endpoint summary table
2. Final review: no leftover `console.log`, no `TODO`s, lint passes, build passes, tests pass.
3. Verify Docker Compose still works end-to-end: `docker-compose down && docker-compose up --build`, seed runs, both apps reachable.
4. Final `GIT_GUIDE.md` update.

### Deliverables
- Bilingual README
- Clean, documented codebase
- Final `GIT_GUIDE.md`

### Suggested Commits
1. `docs: add English README with setup and deployment instructions`
2. `docs: add Spanish README for SENA presentation`
3. `chore: final cleanup and lint fixes`

---

## Execution Checklist

| Stage | Description                                       | Model  | Status |
|-------|-----------------------------------------------------|--------|--------|
| 1     | Monorepo Scaffolding & Shared Infra                  | Sonnet | [ ]    |
| 2     | Email, File Storage, Audit Log, Encryption           | Opus   | [ ]    |
| 3     | Auth & Multi-Tenancy                                 | Opus   | [ ]    |
| 4     | Companies & Farms                                    | Sonnet | [ ]    |
| 5     | Production Cycles (create/list; close stubbed)       | Sonnet | [ ]    |
| 6     | Providers, Catalogs & Inventory (FIFO, fish stock)   | **Opus** | [ ]  |
| 7     | Transactions, Fish Stock Wiring & Close Finalization | Opus   | [ ]    |
| 8     | Dashboard & Reports                                  | Sonnet | [ ]    |
| 9     | PWA Offline Mode                                     | Opus   | [ ]    |
| 10    | Audit Trail Finalization & Seed Data                 | Sonnet | [ ]    |
| 11    | Testing                                              | Sonnet | [ ]    |
| 12    | Final Polish & Bilingual Documentation               | Sonnet | [ ]    |

**Note:** Stage 6 moved from Sonnet to Opus in this revision — FIFO lot costing and the fish-stock/mortality integrity rules warrant it. Opus now covers 4 consecutive stages (2, 3, 6, 7) plus Stage 9 — heavier on the Pro plan's shared weekly pool than the original plan. Consider pacing these across more than one day if usage limits are a concern.
