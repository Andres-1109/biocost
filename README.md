# Biocost

**Production cost control for aquaculture farms.** Biocost tracks what each
production cycle (a pond, from stocking to harvest) really costs and earns.
It covers money spent on fingerlings, labor and maintenance, feed and
chemicals drawn from a shared inventory at their real FIFO cost, live fish
counts, sales, and the profit and margin when the cycle closes. It runs as an
installable web app that keeps working offline at the pond and syncs when the
signal comes back.

> 🇪🇸 Versión en español: [README.es.md](README.es.md)

---

## Why it exists

Small and mid-sized fish farms usually run their numbers on paper or in a
spreadsheet. Feed is bought in bulk for several ponds at a time and at
changing prices, so "how much did this pond cost me?" ends up as a guess.
Biocost answers it exactly:

- **Real cost per cycle.** Feed and chemicals go into company stock when
  bought. Each pond is charged only for what it consumes, at the price of
  the lots it actually drew from (FIFO / PEPS), not an average.
- **Price history.** See what you paid per kg of feed, per fingerling, or per
  unit of work, by supplier and by date, so you know who sells cheaper.
- **Built for the field.** Operators register sales and expenses on a phone
  at the pond, even offline. The admin sees the numbers, the audit trail and
  any offline record the server had to reject.
- **Multi-company from day one.** One account can work for several farms
  with a different role in each, and every company's data is isolated.

The first production user is **"La Bendición"** (Tasajera, Magdalena,
Colombia). The project started as a SENA capstone, but it is designed and
built as a product that can be sold to other aquaculture producers.

## Features

| Area | What it does |
|---|---|
| Accounts & companies | Register a company and its admin. Invite operators. One user can belong to several companies, and the role is set per company. Users can switch company mid-session, change or reset their password, and admins can revoke sessions. |
| Farms & cycles | Farms and their production cycles. Closing a cycle (ACTIVO → CERRADO, terminal) freezes a financial snapshot: income, expenses, net profit and margin. Cycles can be compared side by side. |
| Transactions | A single form adapts to the category: insumo purchases, fingerlings, labor, maintenance, services, transport, fish sales and more. Each category has its own required fields and side effects. Invoices can be attached. Only admins can edit or delete. |
| Inventory | Purchase lots, FIFO consumption per cycle, manual adjustments with a required reason, and low-stock alerts. |
| Fish stock | Live count per cycle and species. It goes up with fingerlings and down with sales and losses, and it can never go negative. |
| Catalogs | Suppliers, insumos, species and service types, with typo-tolerant, de-duplicated search and inline "create new". |
| Dashboard & reports | KPIs (net profit, margin, cost per cycle, cost per kg), income/expense charts, and per-cycle export to PDF (company letterhead) and Excel. |
| Offline PWA | Installable app. Recent reads are cached. Transactions created offline are queued and synced idempotently. Records rejected because their cycle closed are kept and shown to the operator and the admin. |
| Audit trail | Every create, update, delete and adjustment, with before/after values. Admins can filter it by user, entity, action and date. |

---

## Architecture

### Monorepo

```
biocost/
├── apps/
│   ├── backend/      # NestJS + Express + TypeORM (REST API)
│   └── frontend/     # Next.js PWA
├── docker-compose.yml  # local PostgreSQL
├── README.md / README.es.md
├── INSTRUCTIONS.md / STAGES.md / GIT_GUIDE.md
```

### Backend: standard NestJS modular architecture

Biocost uses NestJS's **standard modular architecture**:
**Controller → Service → Repository (TypeORM)**, with one module per
business area (`auth`, `companies`, `farms`, `cycles`, `transactions`,
`inventory`, `fish-stock`, `catalogs`, `dashboard`, `audit-log`,
`file-storage`, `email`, …). Cross-cutting pieces live in `common/`:
- guards: `JwtAuthGuard`, `MembershipGuard` and `RolesGuard`;
- decorators;
- a response interceptor and an exception filter that give every endpoint a
  uniform response shape;
- shared utilities.

It is deliberately **not** Clean Architecture. The project owner chose this
explicitly.

**Pros**
- Fast to build and iterate. This matters for a single developer
  delivering 33 user stories across six sprints.
- Low ceremony. Nest's DI container, decorators and TypeORM repositories
  cover nearly everything without extra abstraction layers.
- Easy onboarding. Any NestJS developer recognizes the layout immediately,
  which matters if the product grows and a team joins.
- TypeORM repositories already separate business logic (services) from
  persistence cleanly enough for this domain.

**Cons**
- Services call TypeORM APIs directly. Swapping the ORM would mean touching
  every service, not just a persistence layer.
- Nothing structurally stops business rules and persistence details from
  mixing inside a service. Keeping them apart takes discipline.
- Less suited to very large domains with many competing rules.

**Why it is the right fit.** Clean Architecture's extra layers (ports and
adapters, a framework-free domain) pay off in two cases: when swapping
infrastructure is a near-term likelihood, or when the domain is big enough
to need strict isolation. Neither is true here. The stack (NestJS +
TypeORM + PostgreSQL) is fixed for the foreseeable future, there is one
developer working to real deadlines, and the domain is real but of moderate
complexity. The standard modular architecture gives the same practical
maintainability with much less overhead. It is a deliberate fit for these
constraints, not a shortcut.

### Key design points

- **Multi-tenancy by membership.** A user's access token is scoped to one
  membership `{ userId, membershipId, companyId, role }`. Every query is
  filtered by that `companyId`, and a `companyId` sent by the client is
  never trusted.
- **Purchase ≠ consumption.**
  - Buying feed or chemicals is a company-level purchase with no cycle. It
    opens a lot and raises stock.
  - Consuming it is a separate, non-financial action tied to a cycle. Its
    cost is computed FIFO across lots.
  - The cycle's expenses include that FIFO cost, never the raw purchase
    amounts.
- **Exact money.** All amounts are calculated with integer arithmetic over
  scaled decimals, so there is no floating-point drift.
- **Concurrency.** Row locks and conditional updates mean two
  consumptions can't draw from the same lot, a sale can't race a cycle
  close, and fish stock can't go negative. A database `CHECK` constraint
  backs up the stock rule.

---

## Tech stack

| Layer | Technology |
|---|---|
| Backend | NestJS 12 (Express), TypeORM, PostgreSQL 16, class-validator, Joi (env validation) |
| Auth | JWT access token (15 min) + refresh token (7 days, httpOnly cookie, stored hashed for revocation); bcrypt |
| Security | Postgres-backed rate limiting, AES-256-GCM for sensitive fields (company NIT) |
| Files | Backblaze B2 (S3-compatible API), private bucket, presigned upload and download URLs |
| Email | Resend |
| Reports | @react-pdf/renderer (PDF), exceljs (Excel) |
| Frontend | Next.js 16, React 19, Tailwind CSS 4, shadcn/ui, Framer Motion, TanStack Query, Axios, Zod, Recharts |
| Offline | Service worker (Workbox), Dexie.js (IndexedDB) |
| Tests | Vitest (unit + e2e), Supertest |
| Local DB | Docker Compose |

## Prerequisites

- **Node.js 20.9+** (developed on Node 24) and **npm 10+**
- **Docker** with Docker Compose (local PostgreSQL)
- Optional: a Backblaze B2 bucket and a Resend API key. Without them the app
  still runs locally: uploads return a clear "storage not configured" error,
  and emails (password reset) are written to the backend log.

## Local setup

```bash
# 1. Install dependencies (npm workspaces: both apps at once)
git clone https://github.com/Andres-1109/biocost.git
cd biocost
npm install

# 2. Environment files
cp apps/backend/.env.example apps/backend/.env
cp apps/frontend/.env.example apps/frontend/.env.local
# Set ENCRYPTION_KEY in apps/backend/.env:
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"

# 3. Start PostgreSQL
docker compose up -d
# If port 5432 is already in use, create a root .env with DB_PORT=5433
# and set DB_PORT=5433 in apps/backend/.env as well.

# 4. Load demo data (also applies the migrations)
npm run seed

# 5. Run both apps (two terminals)
npm run dev:backend    # http://localhost:3001  (GET /health → ok)
npm run dev:frontend   # http://localhost:3000
```

Database migrations run automatically when the backend starts.

## Environment variables

**Backend**: `apps/backend/.env` (template: `apps/backend/.env.example`).

| Variable | Purpose |
|---|---|
| `NODE_ENV` | `development` / `production` / `test`. In production the storage and email keys become mandatory. |
| `PORT` | API port (default `3001`) |
| `DB_HOST`, `DB_PORT`, `DB_USERNAME`, `DB_PASSWORD`, `DB_NAME` | PostgreSQL connection |
| `DB_SSL` | `true` for Neon |
| `JWT_ACCESS_SECRET`, `JWT_ACCESS_EXPIRES_IN` | Access token (default `15m`) |
| `JWT_REFRESH_SECRET`, `JWT_REFRESH_EXPIRES_IN` | Refresh token (default `7d`) |
| `ENCRYPTION_KEY` | 32 random bytes (base64 or hex) for AES-256-GCM |
| `STORAGE_ENDPOINT`, `STORAGE_REGION`, `STORAGE_BUCKET_NAME` | S3-compatible bucket (Backblaze B2) |
| `STORAGE_ACCESS_KEY_ID`, `STORAGE_SECRET_ACCESS_KEY` | Bucket credentials |
| `RESEND_API_KEY`, `EMAIL_FROM` | Transactional email |
| `FRONTEND_URL` | Allowed CORS origin; also used to build the password-reset link |

**Frontend**: `apps/frontend/.env.local` (template: `apps/frontend/.env.example`).

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_API_URL` | Backend base URL, e.g. `http://localhost:3001` |

## Demo data (seed)

```bash
npm run seed      # from the repository root (or from apps/backend)
```

The seed builds **"Piscícola La Bendición (Demo)"** through the app's own
services, so every side effect is the real one. It is **idempotent**:
running it again creates nothing. It contains:
- one farm and two cycles (one closed with its full history, one active);
- transactions in all 11 categories;
- FIFO consumption across several lots;
- fish stock and losses;
- a manual adjustment;
- insumos in low-stock alert;
- audit-trail entries.

### Test credentials

| Role | Email | Password |
|---|---|---|
| Admin | `admin@demo.com` | `Demo1234` |
| Operator | `operador@demo.com` | `Demo1234` |

## Running the tests

```bash
cd apps/backend
npm test            # unit tests: mocked persistence, no database needed
npm run test:e2e    # e2e: real HTTP + PostgreSQL (Docker must be running)
npm run test:cov    # unit tests with coverage
```

- The **e2e** suite creates a separate `biocost_test` database from scratch
  and applies every migration, so it never touches your development data.
- The **unit** tests cover the rules most likely to break silently:
  - cycle state transitions (CERRADO is terminal);
  - the closing formula (FIFO cost in, raw purchases out);
  - purchase vs. consumption vs. adjustment;
  - FIFO lot order and multi-lot costing;
  - fish stock never going negative;
  - company isolation;
  - offline-sync idempotency;
  - the login rate limit (5 failures block the 6th attempt).

Lint and build both apps from the root with `npm run lint` and
`npm run build`.

---

## Deployment

| Piece | Service | Notes |
|---|---|---|
| Frontend | **Vercel** | Root directory `apps/frontend`; set `NEXT_PUBLIC_API_URL` to the Render URL. HTTPS by default. |
| Backend | **Render** (web service) | Build: `npm ci && npm run build -w backend`. Start: `npm run start:prod -w backend`. Set `NODE_ENV=production`, `FRONTEND_URL` = the Vercel URL, and every variable above. Migrations run on boot. |
| Database | **Neon** (serverless PostgreSQL 16) | Use the Neon host and credentials in `DB_*` and set `DB_SSL=true`. Run the seed once only if you want demo data. |
| Files | **Backblaze B2** | **Private** bucket. Only object keys are stored in the database. Reads use presigned URLs that expire in minutes. Add a CORS rule allowing `PUT` from the Vercel origin, because browsers upload directly. |
| Email | **Resend** | Verify a sending domain and set `EMAIL_FROM` on it. `onboarding@resend.dev` only delivers to the account owner. |

In production the refresh cookie is `Secure; SameSite=None`, so the API
must be served over HTTPS (Render does this by default).

### Cold starts on Render's free tier

Render's free tier **puts the backend to sleep after about 15 minutes
without traffic**, and the first request then takes **30–60 seconds**.
This is expected, not a bug. The app absorbs it as follows:

- **Every API call:** a 60-second timeout with one automatic retry. A
  loading indicator (the jumping fish) appears after about 2.5 seconds, so
  a cold start never looks like a frozen screen.
- **Offline sync:**
  1. Before flushing the offline queue, the app sends a warm-up
     `GET /health` with a 90-second timeout.
  2. Only then does it send the queued transactions.
  3. A failed item is retried with exponential backoff (5 s, 15 s, 30 s,
     … up to 5 minutes) without blocking the rest of the queue.

If you evaluate the deployed app, the first click after a pause may be
slow. The following ones are fast.

---

## API summary

All endpoints except those marked *public* require `Authorization: Bearer
<access token>`, and all of them are scoped to the token's company.
Successful responses have the shape `{ success, data, timestamp }`. Errors
have the shape `{ success: false, message, statusCode, path, timestamp }`.
In the Role column, *Admin* means admin only, and *any* means admin or
operator.

| Method | Path | Role | Purpose |
|---|---|---|---|
| GET | `/health` | public | Liveness / warm-up ping |
| POST | `/auth/register` | public | Create user + company + admin membership |
| POST | `/auth/login` | public | Login, rate limited. Returns a session, or a membership list to choose from |
| POST | `/auth/select-membership` | selection token / any | Pick or switch the active company |
| POST | `/auth/refresh` | public (cookie) | Rotate the refresh token, keeping the same company |
| POST | `/auth/logout` | public (cookie) | Revoke the session |
| GET | `/auth/me` | any | Current user and membership |
| POST | `/auth/forgot-password`, `/auth/reset-password` | public | One-time reset link (30 min, max 3 per 15 min) |
| PATCH | `/auth/change-password` | any | Change password; revokes the user's other sessions |
| GET, POST | `/memberships` | Admin | List / invite operators |
| PATCH | `/memberships/:id/deactivate`, `/memberships/:id/dashboard-access` | Admin | Deactivate a member; toggle dashboard access |
| POST | `/memberships/:id/revoke-sessions` | Admin | Sign a member out everywhere |
| GET / PATCH | `/companies/me` | any / Admin | Company profile (NIT encrypted, logo) |
| POST | `/files/presign` | any | Presigned upload URL (logo, invoice) |
| GET, POST, PATCH | `/farms`, `/farms/:id`, `/farms/:id/deactivate` | read: any; write: Admin | Farms. Deactivation is blocked while a cycle is active |
| GET, POST | `/cycles`, `/cycles/:id` | any | List (sortable, filterable) / create cycles |
| PATCH | `/cycles/:id/close` | Admin | Close a cycle and store its financial snapshot |
| GET, POST | `/cycles/:cycleId/consumo-insumo` | any | FIFO insumo consumption for a cycle |
| GET | `/cycles/:cycleId/peces`, `/cycles/:cycleId/perdidas-peces` | any | Fish stock and losses |
| POST | `/cycles/:cycleId/perdida-pez` | any | Record mortality or loss |
| GET, POST | `/transactions`, `/transactions/:id` | any | List (filters) / create. Also the offline-sync endpoint (`offlineUuid`) |
| PATCH, DELETE | `/transactions/:id` | Admin | Edit / delete, reversing their side effects exactly |
| GET | `/offline-rejections` | Admin | Offline records the server rejected |
| GET, POST, PATCH | `/insumos`, `/insumos/search`, `/insumos/:id`, `/insumos/:id/(de)activate` | read/create: any; edit: Admin | Insumo catalog |
| GET | `/inventario`, `/insumos/:id/movimientos` | any | Stock levels with low-stock flags; movement history |
| POST | `/insumos/:id/adjust` | Admin | Manual stock adjustment (reason required) |
| GET | `/insumos/:id/price-history` | Admin | Price per lot over time |
| GET, POST, PATCH | `/proveedores`, `/especies`, `/tipos-servicio` (`/search`, `/:id`, `/:id/(de)activate`) | read/create: any; edit: Admin | Catalogs |
| GET | `/especies/:id/price-history`, `/tipos-servicio/:id/price-history` | Admin | Price per fingerling and per unit of work |
| GET | `/dashboard/kpis` | Admin, or operator with dashboard access | KPIs and chart series |
| GET | `/cycles/:id/export/pdf`, `/cycles/:id/export/excel` | Admin, or operator with dashboard access | Cycle report |
| GET | `/audit-log` | Admin | Audit trail, filterable and paginated |

---

## Project documents

- [`INSTRUCTIONS.md`](INSTRUCTIONS.md): business rules, security model and
  conventions.
- [`STAGES.md`](STAGES.md): the build plan, stage by stage.
- [`GIT_GUIDE.md`](GIT_GUIDE.md): branch, commit and merge history for every
  stage.
