# INSTRUCTIONS.md — Claude Code Operational Rules for Biocost

> **Read this file BEFORE executing any stage from STAGES.md.**
> Every line of code you generate must comply with these rules. No exceptions.

---

## 0. Project Context

Biocost is a productive/academic project for SENA (not a graded rubric exercise — a capstone-style build with potential to scale into a sellable product for aquaculture producers). This shapes priorities: working, correct, maintainable software over ticking rubric boxes. Still write it as if it will be sold — no shortcuts that would embarrass a real client.

**Unit:** "La Bendición", Tasajera, Magdalena — an aquaculture production unit, the first real customer/test case.

**Assumption (flag if wrong):** This is a **monorepo** with two apps:
```
biocost/
├── apps/
│   ├── backend/     # NestJS + Express + TypeORM
│   └── frontend/    # Next.js PWA
├── docker-compose.yml
└── README.md / README.es.md
```

---

## 1. Confirmed Tech Stack

| Layer | Technology | Notes |
|---|---|---|
| Backend framework | NestJS + Express | |
| ORM | **TypeORM** | NOT Prisma, despite the original HU document header mentioning Prisma — this was corrected explicitly by the project owner. Wherever the HU document says "seed de Prisma" or similar, read it as "seed script using TypeORM repositories." |
| Database | PostgreSQL | Local: Docker Compose. Production: Neon (serverless Postgres) |
| Auth | JWT (access token, 15 min) + refresh token (7 days, httpOnly cookie + DB record for revocation) | |
| Password hashing | bcrypt or argon2 | |
| File storage | Backblaze B2 via its S3-compatible API — private bucket; presigned PUT for uploads, presigned GET for reads; only the object key is stored in DB | Switched from Cloudflare R2 (R2 required a payment card). Endpoint/region are configurable, so any S3-compatible provider works |
| Email | Resend | |
| Frontend framework | Next.js | Deployed on Vercel |
| PWA / offline | next-pwa or Workbox (Service Worker) + Dexie.js (IndexedDB wrapper) | |
| Data fetching / sync | TanStack Query | |
| Charts | Recharts or Chart.js | |
| Excel export | exceljs | |
| PDF export | Puppeteer or @react-pdf/renderer | |
| Validation | class-validator (backend DTOs) + Zod (frontend forms, mirroring backend rules where practical) | |
| Local dev DB | Docker Compose (PostgreSQL) | |

---

## 2. Architecture — NestJS Modular Standard (NOT Clean Architecture)

**Decision:** Controller → Service → Repository (TypeORM), standard NestJS module structure. This was an explicit choice by the project owner, not a default.

### Folder structure (per backend module)
```
apps/backend/src/
├── modules/
│   ├── auth/
│   │   ├── auth.controller.ts
│   │   ├── auth.service.ts
│   │   ├── auth.module.ts
│   │   ├── dto/
│   │   ├── entities/
│   │   └── guards/ (module-specific guards only)
│   ├── companies/
│   ├── farms/
│   ├── cycles/
│   ├── transactions/
│   ├── inventory/
│   ├── dashboard/
│   ├── audit-log/
│   ├── file-storage/      # S3-compatible (Backblaze B2) presigned URL service, shared
│   ├── email/              # Resend wrapper, shared
│   └── sync/                # Offline sync queue validation endpoint
├── common/
│   ├── guards/              # JwtAuthGuard, MembershipGuard, RolesGuard
│   ├── decorators/          # @CurrentUser(), @CurrentMembership(), @Roles()
│   ├── interceptors/        # ResponseInterceptor (uniform success format)
│   ├── filters/             # HttpExceptionFilter (uniform error format)
│   ├── pipes/
│   └── entities/            # Base entity (id, createdAt, updatedAt, deletedAt)
├── config/                   # TypeORM config, env validation (Joi or class-validator)
├── database/
│   ├── migrations/           # TypeORM migrations
│   └── seeds/                # Seed script (idempotent)
├── app.module.ts
└── main.ts
```

### Why this architecture (for the README — write both the pros and the cons, then justify)

**Pros to mention:**
- Fast to build and iterate — critical for a single developer delivering 33 user stories across 6 sprints.
- Low ceremony: NestJS's built-in DI container, decorators, and TypeORM repositories cover 90% of what's needed without extra abstraction layers.
- Easy onboarding: any NestJS developer recognizes the pattern immediately — important if this scales into a sellable product and a team joins later.
- TypeORM's Active Record / Data Mapper repository pattern already provides a clean boundary between business logic (services) and persistence (repositories) — sufficient decoupling for this project's actual needs.

**Cons to mention (honestly, briefly):**
- Services are coupled to TypeORM repository APIs directly — swapping ORMs later would require touching every service, not just a persistence layer.
- Business rules and persistence concerns can blend inside services if discipline isn't maintained (no enforced dependency-inversion boundary like Clean Architecture would have).
- Less suited to extremely complex domains with many competing business rules — but Biocost's domain (production cycles, transactions, inventory) is bounded and well understood.

**Justification to write in the README:** Clean Architecture's extra abstraction (ports/adapters, framework-free domain layer) pays off when swapping infrastructure is a near-term likelihood or the domain logic is large enough to need strict isolation for testability. Neither applies here: the stack (NestJS + TypeORM + PostgreSQL) is fixed for the foreseeable future, the team is one developer under real delivery deadlines, and the business logic, while real, is of moderate complexity. Standard NestJS modular architecture delivers the same practical maintainability with significantly less overhead, which is the right trade-off for this project's actual constraints — not a shortcut, a fit-for-purpose choice.

---

## 3. Multi-Tenancy Model

Core insight: a `User` can belong to **multiple companies** with **different roles** via `Membership`. All business entities are scoped by `companyId`, reachable only through the current session's active membership.

### Entities
- **User** — id, name, email, passwordHash, createdAt, updatedAt
- **Company** — id, name, nit (nullable), address, phone, logoUrl (nullable), createdAt, updatedAt
- **Membership** — id, userId, companyId, role (`ADMIN` | `OPERADOR`), puedeVerDashboard (boolean, default false for OPERADOR), isActive (boolean, soft delete), createdAt, updatedAt
- **Farm** — id, companyId, name, location, isActive (soft delete), createdAt, updatedAt
- **Cycle** (Ciclo) — id, farmId, name, fechaSiembra, fechaCosecha (nullable), status (`ACTIVO` | `CERRADO`), totalIngresos (nullable, snapshot), totalEgresos (nullable), utilidadNeta (nullable), margen (nullable), createdAt, updatedAt
- **Transaction** (Transacción) — id, cycleId (**nullable** — see the cycle-scoping rule in Section 4; null only for ALIMENTO_CONCENTRADO/INSUMOS_QUIMICOS purchases, required for every other category), type (`INGRESO` | `EGRESO`), categoria (enum, see below), insumoId (nullable, FK to Insumo — required if categoria is ALIMENTO_CONCENTRADO/INSUMOS_QUIMICOS), proveedorId (nullable, FK to Proveedor — applicable to ALIMENTO_CONCENTRADO, INSUMOS_QUIMICOS, ALEVINOS, MANO_DE_OBRA, MANTENIMIENTO), especieId (nullable, FK to Especie — required if categoria is ALEVINOS or VENTA_PESCADO), tipoServicioId (nullable, FK to TipoServicio — required if categoria is MANO_DE_OBRA or MANTENIMIENTO), cantidadPeces (nullable integer — required if categoria is ALEVINOS [increments fish stock] or VENTA_PESCADO [decrements fish stock], regardless of whether billed by kg or by unit), monto, cantidad (nullable — generic quantity field, e.g. kilos of feed, or count of "apretar malla x4" for TipoServicio), unidad (nullable), fecha, descripcion (also doubles as the free-text annotation for cost-affecting details on labor/maintenance, e.g. "se necesitaron 2 horas extra"), facturaUrl (nullable), registradoPorUserId, offlineUuid (nullable, for idempotency), syncStatus (`SINCRONIZADA` | `RECHAZADA`, null for server-created), createdAt, updatedAt, deletedAt (soft delete — never hard delete)
- **Insumo** — id, companyId, nombre, categoriaPadre (`ALIMENTO` | `QUIMICO`), unidadMedidaDefault, umbralAlerta (nullable), isActive (soft delete), createdAt, updatedAt
- **Inventario** — id, insumoId, stock (numeric, cached aggregate of its `LoteInventario.cantidadRestante`), lastUpdated
- **AjusteInventario** — id, insumoId, cantidad (positive or negative), motivo, fecha, registradoPorUserId, createdAt
- **Proveedor** — id, companyId, nombre, personaContacto (nullable), telefono (nullable), direccion (nullable), isActive (soft delete), createdAt, updatedAt
- **LoteInventario** (purchase lot — the FIFO costing unit) — id, insumoId, proveedorId, transactionId (FK to the purchase `Transaction`), cantidadComprada, cantidadRestante (decremented by FIFO consumption), precioUnitario, fechaCompra, createdAt
- **ConsumoInventario** (cycle-tied, FIFO-costed consumption event — see Section 4) — id, cycleId, insumoId, cantidad, costoCalculado (sum of quantity × lot price across the lots drawn from), loteBreakdown (jsonb — `[{ loteId, cantidad, precioUnitario }]`, for traceability), registradoPorUserId, fecha, createdAt
- **Especie** (fish species catalog, e.g. "Mojarra roja") — id, companyId, nombre, isActive (soft delete), createdAt, updatedAt
- **ExistenciaPez** (live fish stock per cycle + species) — id, cycleId, especieId, cantidadActual, createdAt, updatedAt
- **PerdidaPez** (mortality/loss — non-financial, decrements fish stock) — id, cycleId, especieId, cantidad, motivo, fecha, registradoPorUserId, createdAt
- **TipoServicio** (grouping catalog for labor/maintenance "tipos", e.g. "Apretar malla", "Cambio de aceite del motor") — id, companyId, nombre, categoriaPadre (`MANO_DE_OBRA` | `MANTENIMIENTO`), isActive (soft delete), createdAt, updatedAt
- **AuditLog** — id, userId, **companyId** (added in Stage 10 — required for company-scoped filtering of the audit log; every write site must set it, and historical rows are backfilled from the audited entity), action (`CREATE` | `UPDATE` | `DELETE` | `ADJUST`), entityName, entityId, previousValue (jsonb, nullable), newValue (jsonb, nullable), timestamp
- **LoginAttempt** — id, email, timestamp, success (boolean) — backs Postgres-based rate limiting (see Section 5)
- **RefreshToken** — id, userId, tokenHash, expiresAt, revokedAt (nullable), createdAt

### Transaction Categories
- EGRESO: `ALEVINOS`, `ALIMENTO_CONCENTRADO`, `INSUMOS_QUIMICOS`, `MANO_DE_OBRA`, `MANTENIMIENTO`, `SERVICIOS`, `TRANSPORTE`, `OTROS`
- INGRESO: `VENTA_PESCADO`, `VENTA_SUBPRODUCTOS`, `OTROS_INGRESOS`

### Access Rule (critical — enforce in a dedicated guard)
Every authenticated request to a company-scoped resource must resolve the **active membership** (selected at login if the user has more than one) and every query must be filtered by that membership's `companyId`. Never trust a `companyId` passed from the client without verifying the current user has an active membership for it.

---

## 4. Business Rules

### 4.1 Cycle lifecycle
- A `Cycle` can only receive new transactions while `status = ACTIVO`.
- Closing a cycle (`ACTIVO → CERRADO`) computes and stores a snapshot: totalIngresos, totalEgresos, utilidadNeta, margen. This is a terminal transition — a closed cycle cannot reopen or receive new transactions.
- **Role split (confirmed by the project owner):** either role (`ADMIN` or `OPERADOR`) can create a cycle — operators run the day-to-day pond work. Only `ADMIN` can close a cycle.
- **Implementation note:** because the closing calculation depends on both `Transaction` (Stage 7) and `ConsumoInventario` (Stage 6) existing, the `Cycle` entity and its create/list endpoints are built in Stage 5, but the `PATCH /cycles/:id/close` endpoint's real financial snapshot formula is only finalized in Stage 7, once all its inputs exist. Stage 5 can stub the close endpoint (sets status + fechaCosecha only) and Stage 7 completes the calculation.

### 4.2 Edit/delete restrictions
- An `OPERADOR` can create transactions but never edit or delete them, even their own, once saved online. Only `ADMIN` can edit/delete, and only on transactions belonging to `ACTIVO` cycles.
- Editing/deleting a transaction linked to a purchase lot must correctly reverse that lot's effect on `Inventario.stock` (and the lot itself), and must write an `AuditLog` entry with previous/new values.

### 4.3 Purchase of insumos (Alimento/Químico) — company-level, NOT cycle-scoped
**This is the resolved model — it overrides HU-14's and HU-20's literal, contradictory wording in the original document, confirmed by the project owner:**
- Registering an EGRESO transaction with categoria `ALIMENTO_CONCENTRADO` or `INSUMOS_QUIMICOS` is a **purchase into company-level stock, NOT tied to a cycle** (`cycleId` is null for these). This reflects reality: multiple `Cycle`s can be `ACTIVO` simultaneously (one per pond) and all draw from the same shared feed/chemical inventory — a purchase can't be pre-attributed to one pond before it's actually used.
- Each purchase creates a new `LoteInventario` row: `cantidadComprada` = `cantidadRestante` initially, `precioUnitario` = monto/cantidad, `proveedorId` from a required provider selection, `fechaCompra` = the transaction's date. This is what gives price history its granularity — two purchases of the same insumo on different dates can (and usually will) have different `precioUnitario`.
- `Inventario.stock` for that insumo is incremented by `cantidadComprada`, atomically with saving the transaction and the lot.
- The insumo must be chosen via a **searchable, deduplicated catalog select** (typeahead against `Insumo.nombre`, case/whitespace-insensitive matching, or Postgres `pg_trgm` similarity) — never free text. If it doesn't exist yet, the form offers an inline "add new product" action.
- The provider must be chosen the same way, from the `Proveedor` catalog (same searchable/dedup/inline-create pattern) — this is what later lets the user compare "which provider sells this insumo cheaper."
- Price history: `GET /insumos/:id/price-history` lists that insumo's `LoteInventario` rows sorted by `fechaCompra`, each with `precioUnitario` and `proveedorId` — this is how the user sees "ayer pagué $60.000/kg, hoy $50.000/kg."

### 4.4 Consumption of insumos — cycle-tied, FIFO-costed, non-financial
- Consumption is a **separate action from purchase** — no money changes hands here (it already did at purchase time). It's tied to a `Cycle` (not to a `Transaction`). Build it as its own endpoint (Stage 6: `POST /cycles/:cycleId/consumo`).
- **FIFO (PEPS — Primero en Entrar, Primero en Salir):** when consumption of quantity Q of an insumo is registered for a cycle, the system draws down from that insumo's `LoteInventario` rows ordered by `fechaCompra` ascending (oldest first), decrementing each lot's `cantidadRestante` until Q is satisfied — possibly spanning multiple lots if the oldest lot alone doesn't cover Q.
- The consumption's **cost** (`ConsumoInventario.costoCalculado`) is the sum of `quantity_drawn_from_lot × lot.precioUnitario` across every lot it drew from — the real cost of what was actually used, not an average or the current/latest price. Store the breakdown (`loteBreakdown` jsonb) for traceability/audit.
- **This `costoCalculado` is what feeds into the cycle's `totalEgresos` at closing time** — not the raw purchase amounts, which aren't attributed to any specific cycle (see 4.3).
- `Inventario.stock` for that insumo is decremented by Q, atomically with creating the `ConsumoInventario` record.
- If stock goes negative after the deduction (not enough in any lot), show a warning but do not block the operation (physical reality may be ahead of digital registration) — in that edge case, cost the shortfall at the most recent lot's price.

### 4.5 Alevinos (fingerlings) — direct cycle cost, with species price history
- Unlike Alimento/Químico, alevinos are NOT rotating inventory — they enter a cycle once, at stocking time, and aren't "consumed" incrementally. So no `LoteInventario`/FIFO model applies here.
- An EGRESO transaction with categoria `ALEVINOS` IS tied directly to a `cycleId` (money spent + fish stocked happen for that specific pond/cycle). It requires `especieId` (from the `Especie` catalog, same searchable/dedup/inline-create pattern), `proveedorId`, and `cantidadPeces`.
- Registering this transaction increments `ExistenciaPez.cantidadActual` for that `cycleId` + `especieId` by `cantidadPeces`.
- Price history: `GET /especies/:id/price-history` lists past `ALEVINOS` transactions for that species, sorted by date, showing `monto`/`cantidadPeces` (price per fish) and `proveedorId` — lets the user compare "alevinos de mojarra me costaron X en abril, Y en septiembre."

### 4.6 Live fish stock & mortality
- `ExistenciaPez` tracks a running count per `cycleId` + `especieId`.
- Increases: an `ALEVINOS` purchase (4.5).
- Decreases: 
  - A `VENTA_PESCADO` INGRESO transaction — **always requires `cantidadPeces`**, regardless of whether the sale is billed `por kg` or `por unidad` (the project owner was explicit: ask for fish count either way, so the stock stays accurate).
  - A `PerdidaPez` record (mortality/loss) — a separate, non-financial action: `cantidad`, `motivo` (required), `fecha`. Decrements `ExistenciaPez.cantidadActual`. Writes to `AuditLog`, same pattern as `AjusteInventario`.
- `ExistenciaPez.cantidadActual` should never be allowed to go negative from a sale or loss that exceeds it — validate and reject with a clear error (this is a hard integrity check, unlike the soft warning for insumo stock in 4.4, because a fish count can't physically go negative the way a feed-tracking estimate might drift).

### 4.7 Mano de obra & Mantenimiento — grouped by type, with provider/contractor
- Both categories require `tipoServicioId` from the `TipoServicio` catalog (categoriaPadre `MANO_DE_OBRA` or `MANTENIMIENTO`), same searchable/dedup/inline-create pattern as Insumo. Only genuinely identical repair/work types should share a `TipoServicio` row — don't force-group dissimilar work.
- Both also take `proveedorId` (the `Proveedor` catalog is reused here for the contractor/worker who performed the service) and `cantidad` (e.g., "4" for "apretar malla x4", "1" for a single repair) so price history is comparable per unit of work, not just a lump sum.
- The existing `descripcion` field is where cost-affecting details go (e.g., "el tornillo no quería salir, se necesitaron 2 horas extra") — no new field needed, just emphasized here because this use case is why the project owner cares about it.
- Price history: `GET /tipos-servicio/:id/price-history` lists past transactions for that `tipoServicioId`, sorted by date, showing `monto`, `cantidad`, `proveedorId`, `descripcion`.
- These remain directly cycle-scoped (`cycleId` required) — they're not rotating inventory like insumos.

### 4.8 Other rules
- Manual inventory adjustments (`AjusteInventario`) never affect financial KPIs (ingresos/egresos) — only `Inventario.stock`. Always require a `motivo` and always write to `AuditLog`. (Note: `AjusteInventario` does not create/modify `LoteInventario` rows — it's a simpler flat correction, separate from the lot-based purchase/consumption flow. If precise lot-level correction is ever needed, that's a future enhancement, not MVP scope.)
- A `Farm` can only be deactivated (soft delete) if it has no `Cycle` with `status = ACTIVO`.
- Membership deactivation (soft delete) must never cascade-delete the user's historical transactions — display `registradoPorUserId`'s name even if the membership is later deactivated.
- **Cycle-scoping summary (for quick reference):** `cycleId` is NULL only for EGRESO transactions with categoria `ALIMENTO_CONCENTRADO` or `INSUMOS_QUIMICOS`. It is REQUIRED for every other transaction: `ALEVINOS`, `MANO_DE_OBRA`, `MANTENIMIENTO`, `SERVICIOS`, `TRANSPORTE`, `OTROS`, and both INGRESO categories (`VENTA_PESCADO`, `VENTA_SUBPRODUCTOS`, `OTROS_INGRESOS`).

---

## 5. Security

### Rate limiting (Postgres-based, NOT Redis)
The project's Render plan does not include Redis. Implement rate limiting using the `LoginAttempt` table:
- Login (HU-02): after 5 consecutive failed attempts for the same email within a rolling window, block login attempts for that email for 15 minutes. Query `LoginAttempt` for recent failures before processing a login.
- Password reset request (HU-04): max 3 requests per email per 15 minutes, same mechanism.

### Hybrid encryption (HU-31)
- Passwords: bcrypt or argon2 hash. Never reversible, never logged.
- Reversible sensitive fields (e.g., `Company.nit` if treated as sensitive): AES-256-GCM symmetric encryption, key from environment variable (`ENCRYPTION_KEY`), never hardcoded. Store IV alongside ciphertext.
- Transport: HTTPS enforced on both Vercel (frontend) and Render (backend) — no plaintext HTTP in production.

### JWT & Sessions — Membership Scoping Mechanism
`Membership` links a `User` to a `Company` and carries the role for THAT company. One user can have several `Membership` rows (different companies, possibly different roles). The JWT must be scoped to one membership at a time:

- **Login** validates email/password only. If the user has exactly **one** active `Membership`, the access token issued immediately embeds `{ userId, membershipId, companyId, role }` — ready to use.
- If the user has **more than one** active `Membership`, login returns the list of memberships (company name + role) instead of a scoped token, and the client must call `POST /auth/select-membership` with the chosen `membershipId`. That call issues the real access + refresh token pair, scoped to that membership.
- The **refresh token also embeds `membershipId`**, not just `userId` — so a silent token refresh re-issues an access token for the SAME company, and the user is never forced to re-select every 15 minutes.
- To **switch companies** mid-session, call `/auth/select-membership` again with a different `membershipId` (requires a currently valid session) — this issues a new token pair scoped to the new company. The previous company's tokens remain valid independently until they expire.
- `MembershipGuard` reads `companyId`/`role`/`membershipId` straight from the verified JWT payload — no extra DB roundtrip per request. On refresh, re-check that the membership is still `isActive` (in case it was deactivated mid-session).
- Access token: 15 min expiry, returned in response body.
- Refresh token: 7 day expiry, stored as httpOnly cookie AND as a hashed record in the `RefreshToken` table (so it can be revoked server-side).
- Changing password (HU-05) revokes all other active refresh tokens for that user except the current session.
- Admin can revoke a specific user's active sessions (HU-03).

### Audit Log
Every CREATE/UPDATE/DELETE on transactions, every manual inventory adjustment, and every membership deactivation writes to `AuditLog` with before/after values where applicable. Build this as a shared, injectable `AuditLogService` from early on — do not bolt it on at the end.

### File storage access — private bucket, presigned reads (not a public bucket)
**This supersedes any earlier assumption of a public bucket/public URL.** The object storage bucket (Cloudflare R2, Backblaze B2, or whichever S3-compatible provider ends up used) is **private**. There is no `*_PUBLIC_URL` env var and no permanently-public file URL.
- Upload (already built in Stage 2): the backend issues a short-lived **presigned PUT URL**; the client uploads directly to it.
- **Read (new requirement):** the backend also issues a short-lived **presigned GET URL** whenever a stored file needs to be shown (company logo, invoice attachment). The database only ever stores the object's storage **key/path** (e.g. `companies/{id}/logo.png`) — never a public URL — in fields like `Company.logoUrl` or `Transaction.facturaUrl` (the field names stay the same for continuity with the HU document, but they hold a key, not a public URL).
- Any API response that includes a stored file reference must resolve that key into a fresh presigned GET URL (short expiry, e.g. 5–15 minutes) before returning it to the frontend — never return the raw key to the client, and never cache a resolved URL past its expiry.
- This is the correct pattern regardless of provider, and avoids needing a public/paid bucket tier on providers (e.g. Backblaze B2) that require billing information to enable public bucket access.

---

## 6. HTTP Client Pattern (Frontend) — Cold Start Resilience

**Context:** The backend runs on Render's free/basic tier, which sleeps after ~15 minutes of inactivity. A cold start can take 30–60 seconds to respond.

### Global rule (applies to every API call)
- Configure a single shared HTTP client instance (Axios or a fetch wrapper) with:
  - Timeout: 45–60 seconds for ALL requests (not just sync).
  - A response/error interceptor that retries once automatically on timeout or network error, using the same generous timeout.
  - A loading indicator that appears if a request takes longer than ~2–3 seconds (so a cold start doesn't look like a frozen app).
- Do **not** implement a separate warm-up ping before every ordinary endpoint call — the generous timeout plus single retry already absorbs the cold start transparently.

### Dedicated pattern — Offline Sync Queue only (HU-29/HU-30)
- When connectivity returns (or on app load if the local queue is non-empty), first send a lightweight `GET /health` ping with a long timeout (60–90s) to confirm the server is awake.
- Only after that ping succeeds, flush the queued offline transactions one by one (or in a batch endpoint if you build one).
- Each queued transaction carries a client-generated UUID (`offlineUuid`) used as an idempotency key server-side — if the same UUID arrives twice (retry after a dropped response), the backend must detect and not duplicate it.
- If an individual transaction fails to sync (not a cold-start issue, a real error), apply exponential backoff (5s, 15s, 30s...) before retrying that specific item — do not block the rest of the queue.
- If the cycle associated with a queued transaction was closed while the operator was offline, mark it `RECHAZADA` with a visible reason, keep it locally (do not delete it), and show the rejection to the operator who created it (not only the admin).
- **Confirmed by the project owner:** a rejection must also be visible to the ADMIN, not only stored on the operator's own device. The device-only version (nothing persisted server-side) was tried first and rejected — if the operator's device is lost or its storage is cleared, the admin would have zero trace that a real-world sale/expense never made it into the system. The backend must persist a minimal rejection record (e.g. a row in `AuditLog`, or a small dedicated table — implementer's choice) carrying: who created it, the cycle, the attempted category/amount/date, the rejection reason, and the timestamp. This record must NOT feed into any financial total (ingresos/egresos/utilidad) — it's a trace, not a transaction. Surface it to the admin (e.g. in the audit log viewer from Stage 10, or a dedicated "offline rejections" view) in addition to the existing on-device view the operator already sees.

---

## 7. Offline-First Rules (PWA)

- Transactions can be **created** offline. They cannot be **edited or deleted** while offline (avoids concurrency conflicts).
- An offline transaction CAN be deleted locally, but only while it is still unsynced in the local queue.
- Local states: `PENDIENTE` (in local queue, not yet sent) → `SINCRONIZADA` (confirmed by server) or `RECHAZADA` (server rejected it, reason shown).
- The Service Worker must cache the latest reads of historial and inventario so they're viewable offline, with a visible "last updated" timestamp and an offline-mode indicator.

---

## 8. API Response Format

Apply a uniform response shape via a global interceptor and exception filter (same rationale as any production API — consistency makes frontend error handling simpler):

```json
{ "success": true, "data": {}, "timestamp": "2026-11-29T19:00:00.000Z" }
```
```json
{ "success": false, "message": "El ciclo ya está cerrado", "statusCode": 409, "path": "/cycles/12/transactions", "timestamp": "2026-11-29T19:00:00.000Z" }
```

No business/validation/auth error should surface as HTTP 500.

---

## 9. Environment Variables

`.env.example` (backend):
```
PORT=3001
DB_HOST=localhost
DB_PORT=5432
DB_USERNAME=postgres
DB_PASSWORD=postgres
DB_NAME=biocost
JWT_ACCESS_SECRET=change-this-secret
JWT_ACCESS_EXPIRES_IN=15m
JWT_REFRESH_SECRET=change-this-other-secret
JWT_REFRESH_EXPIRES_IN=7d
ENCRYPTION_KEY=change-this-32-byte-key
STORAGE_ENDPOINT=https://s3.us-east-005.backblazeb2.com
STORAGE_REGION=us-east-005
STORAGE_BUCKET_NAME=biocost-storage
STORAGE_ACCESS_KEY_ID=
STORAGE_SECRET_ACCESS_KEY=
RESEND_API_KEY=
EMAIL_FROM=Biocost <onboarding@resend.dev>
FRONTEND_URL=http://localhost:3000
```

`.env.example` (frontend):
```
NEXT_PUBLIC_API_URL=http://localhost:3001
```

---

## 10. Testing

No formal rubric mandates a coverage percentage, but write tests anyway for a project that may scale into a sold product — focus on the logic most likely to break silently:
- Cycle state transitions (ACTIVO → CERRADO, and that CERRADO is terminal).
- Transaction category → inventory movement logic (purchase vs. consumption, don't conflate them).
- Membership-based access scoping (a user cannot read/write another company's data).
- Offline sync idempotency (same `offlineUuid` submitted twice does not duplicate).
- Rate limiting logic (5 failed logins blocks the 6th attempt).

Use **Vitest** (backend) — switched from the originally-planned Jest/ts-jest because the project has used Vitest consistently since Stage 1; its API matches Jest's closely, and running two test runners side by side would add nothing. Keep tests next to the file they test (`*.spec.ts`).

---

## 11. Language & Naming

- All code, comments, variable/class names, and commit messages: **English**.
- Conventional Commits convention, in English (`feat:`, `fix:`, `docs:`, `chore:`, `test:`, `refactor:`).
- Domain terms that are inherently Spanish business vocabulary already used by the client (e.g., field names like `fechaSiembra`, `motivo`) may stay in Spanish **only where Section 3's entity definitions above already use Spanish** — for consistency with those definitions. Everything else (functions, services, classes, comments) is English.

---

## 12. Documentation Deliverable (Final Stage)

Produce **two README files with the same substantive content**:
- `README.md` — English, standard GitHub README conventions.
- `README.es.md` — Spanish, for presentation to SENA instructors.

Both must include: project description (framed as a real, potentially sellable solution for aquaculture producers, not just an academic exercise), the architecture section from Section 2 above (name it, list pros/cons, justify the choice), tech stack, prerequisites, local setup (Docker Compose), environment variables, how to run the seed, test credentials (`admin@demo.com` / `Demo1234`, `operador@demo.com` / `Demo1234`), deployment targets (Vercel / Render / Neon / Backblaze B2 / Resend), and how to run tests.

---

## 13. Git Flow & Commit Guide

Remote repository: `https://github.com/Andres-1109/biocost`

**Branching model (revised — this supersedes any earlier "direct to main" instruction):**
- `develop` is the integration branch. Every stage's feature branch merges into `develop`, never directly into `main`.
- `main` only receives a merge from `develop` once ALL 12 stages are complete, tested, and the app is ready for production/deployment — a single milestone merge at the very end of the project, not per stage.
- Per stage: create a feature branch off `develop` (not off `main`), do the work, commit, push, open a PR against `develop`, merge into `develop` once reviewed/verified.

After completing each stage, generate/update `GIT_GUIDE.md` in the project root with:
- Branch name: `feat/stage-{N}-{short-description}`, branched from `develop`
- Exact git commands (checkout, add, commit, push, PR into `develop`)
- Conventional Commit messages in English
- Multiple commits per stage when it produces multiple logical units

```
## Stage N — Title

### Branch (from develop)
git checkout develop
git pull origin develop
git checkout -b feat/stage-N-short-name

### Commits
git add .
git commit -m "feat: description of logical unit one"

git add .
git commit -m "feat: description of logical unit two"

### Push
git push -u origin feat/stage-N-short-name

### Merge into develop
# Create PR on GitHub targeting "develop" (NOT main), then:
git checkout develop
git pull origin develop
```

**Final milestone only (after Stage 12, everything tested):**
```
## Final release — develop → main
git checkout main
git pull origin main
git merge develop
git push origin main
```
**Note:** since `develop` is pushed first, GitHub sets it as the repository's default branch. Once `main` is created at this final step, manually switch the repository's default branch to `main` in GitHub settings — it does not happen automatically.

---

## 15. UI Visual Identity & Design System

**Context:** Biocost should feel like a live, thriving aquaculture product — not a generic admin panel. The project owner provided the actual "La Bendición" sign as the visual reference: a hand-carved wooden plank, bold sky-blue lettering with a white/light outline giving it a raised/carved look, light-blue bubble accents scattered around the text, and a silver-gray jumping fish carved into each end of the plank (dark charcoal fins/gills/eye, simple scale-line texture on the body). The palette and motifs below are extracted directly from that sign — this is the actual brand now, not a placeholder.

### Palette (extracted from the sign)
- **Primary (sign-blue):** medium sky blue, `#4F9FD6`–`#5CA8DE` range — headers, primary buttons, active nav state, links. This is the dominant color of the lettering itself.
- **Ink/outline:** near-white (`#F5F5F0`) used as the "carved highlight" edge on the primary blue (e.g. a subtle inset/outline on headings or key UI accents) — a direct nod to the sign's white-outlined letters. Use sparingly, not as a general border color.
- **Fish silver-gray:** `#B9C2C6`–`#D6DADC` range, body of the fish motif, with **charcoal** (`#2E2E2E`–`#3A3A3A`) for fin/gill/eye detail and scale linework.
- **Wood/earth accent (secondary, use sparingly):** warm weathered wood tone, `#8C6B4A`–`#A9825A` range. Do NOT use as a general UI background (too heavy for readability in CRUD screens) — reserve it for a textured hero/header band on the login page and similar "brand moment" spots, echoing the plank itself.
- **Bubble blue:** very light blue/near-white (`#DFF0FA`), used only for the bubble motif, never as body text or large fills.
- Define all of the above as Tailwind theme tokens / CSS variables (light mode by default), not hardcoded hex values scattered through components. Ordinary screens (tables, forms) stay on a clean white/light-gray base with the sign-blue as the accent — the wood tone and heavier fish/bubble treatment are reserved for brand moments (login, dashboard header, empty states), per the scope discipline below.

### Typography
Clean modern sans-serif (e.g. Inter) for all UI text — do not try to imitate the sign's hand-painted lettering in running text; it works as a logo/wordmark treatment (see Logo below), not as a body font, which would hurt legibility.

### Logo / wordmark — IMPORTANT distinction
The "La Bendición" sign belongs to one specific customer (the first/reference farm), not to the Biocost product. Biocost is multi-tenant — other companies using it are not La Bendición — so that literal sign must NOT be used as the app-wide logo in the global header/login seen by every company.
- **App-wide Biocost logo (final asset, provided):** `biocost-logo.png` — a matching sign generated in the exact same carved-wood/sky-blue/silver-fish/bubble style, reading "BioCost" instead of "La Bendición". Place it at `apps/frontend/public/brand/biocost-logo.png` and use it as the literal logo in the global header and login page (same usage as described earlier for a photographed sign asset — crop/size cleanly for header use, don't flatten into a redrawn vector).
- **La Bendición's own sign photo** (`la-bendicion-sign.jpg`) is only appropriate as that specific company's `Company.logoUrl` — i.e., uploaded through the normal company-profile logo upload (Stage 4, HU-09) like any customer would upload their own logo. It must never appear in the global app chrome.

### Signature motifs (build once, reuse everywhere)
- **`<FishSpinner />`** — replaces every generic loading spinner (including the shared loading/error boundary component from Stage 1): a silver-gray jumping fish, styled like the one on the sign (simple scale-line texture, charcoal fin/eye detail), swimming/leaping in a smooth circular loop. Build with Framer Motion or CSS keyframes — lightweight, no large asset files. This is the single most visible "not generic" touch the owner asked for.
- **`<BubbleBackground />`** — a handful of small, low-opacity bubbles (bubble-blue, per the palette) slowly rising, used as subtle background decoration on the login/register pages and the dashboard header — directly echoing the bubbles painted around the sign's lettering. Must stay subtle — this is ambience, not a distraction from real data.
- **Empty-state illustrations** — simple pond/bubble-themed illustrations in the same silver-fish style (not generic "no data" icons) for empty lists (cycles, transactions, inventory, etc.).
- **Micro-interactions** — a gentle "ripple" hover effect on primary buttons/cards, subtle scale-on-hover for clickable cards. Apply consistently via shared component variants, not ad hoc per screen.

### Implementation approach
- Build on the shadcn/ui + Tailwind foundation already chosen in Stage 1. Add the palette as Tailwind theme tokens and the motifs above as a small shared set of components under `apps/frontend/src/components/brand/` (`fish-spinner.tsx`, `bubble-background.tsx`, empty-state illustrations) — every later stage imports from here instead of inventing its own loading/empty states.
- Use Framer Motion for the animated pieces (fish spinner, hover micro-interactions) — it's lightweight and standard with Next.js.
- **Scope discipline:** these motifs are the signature layer — loading states, empty states, auth pages, dashboard ambience. Ordinary CRUD tables and forms (catalogs, transaction lists, etc.) stay clean and functional with the brand palette applied, not covered in fish — the goal is "feels alive and on-brand," not decorative overload that gets in the way of data entry.

### Reference assets
- `biocost-logo.png` — the app-wide Biocost logo (see Logo/wordmark above). Place at `apps/frontend/public/brand/biocost-logo.png` before the Stage 1 addendum.
- `la-bendicion-sign.jpg` — the original sign this section's palette/motifs are extracted from, and the specific company logo for La Bendición. It is NOT the app logo. It should be placed wherever the owner uploads it as La Bendición's own company logo (Stage 4 flow), not in the global `brand/` folder.

### Stage 1 addendum (apply retroactively — Stage 1 was already executed before this section existed)
Since Stage 1's scaffold, app shell, and placeholder routes already exist, do NOT rebuild them. Add a follow-up patch:
1. Add the palette above as Tailwind theme tokens.
2. Build `FishSpinner` and `BubbleBackground` under `apps/frontend/src/components/brand/`.
3. Swap the shared loading/error boundary component (Stage 1, task 15) to use `FishSpinner` instead of a generic spinner.
4. Apply the palette to the existing app shell (nav/header) built in Stage 1, using `biocost-logo.png` as the logo in the global header and login page — not the La Bendición photo (see the Logo/wordmark distinction above).
Commit: `feat: add Biocost visual identity (palette, fish spinner, bubble background, logo)`.

---

## 14. Stage Execution Protocol

1. Read `STAGES.md` and identify the current stage.
2. Read this `INSTRUCTIONS.md` fully before writing code.
3. Execute ONLY the current stage. Do not jump ahead.
4. After completing a stage, update `GIT_GUIDE.md`.
5. Run lint and build before marking a stage complete.
6. Report what was built, files created/modified, and any decisions made — especially anywhere this document left something ambiguous.
