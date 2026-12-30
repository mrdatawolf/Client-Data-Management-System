# Architecture

## System boundaries

CDMS is a Next.js (App Router) web application, optionally packaged as an
Electron desktop app, sitting between Biztech staff and two backing stores:

- **BTClientDataAPI** owns client records, including read-only phone users and
  call queues. Only the Next.js server calls it, over verified HTTPS on the
  shared loopback interface. CDMS has no workbook or API database dependency
  on disk. The API owner imports static phone exports separately.
- **Local SQLite** (`better-sqlite3`) stores identities and user preferences.
  Each deployment manages its own `AUTH_DB_PATH` (default `./data/auth.db`).

## Major components

- `src/app/` — Next.js App Router pages (dashboard, login, API routes under
  `src/app/api/**`) and the generated Swagger/OpenAPI docs at `/docs`.
- `src/proxy.ts` — global request middleware; verifies the JWT session cookie
  (orchestrator or fallback admin via `jose`, Node.js runtime) and enforces
  authentication on every route except `PUBLIC_PATHS`. `DISABLE_AUTH=true` bypasses this entirely (dev
  only).
- `src/lib/auth/` — JWT issuing/verification (`jwt.ts`), session cookie
  handling (`session.ts`), the auth SQLite database (`db.ts`, `db-sqlite.ts`),
  and route-level middleware helpers.
- `src/lib/data/`
  - `silver-datasets.ts` — the dataset registry: for each of the 23 known
    dataset keys (core, users, workstations, services, domains, miscRows, …)
    it defines the BTClientDataAPI table name, the table-field ↔ UI-field
    (legacy Excel-column-shaped) mapping, and which fields are numeric.
    `readMigratedDataset`/`readApiDataset` always read through the API.
  - `api-client.ts` handles approved list, create, update, archive and
    phone requests, credential injection, timeouts and service errors.
  - `phone-list.ts` handles the dedicated `/api/data/phone-list` response.
    A missing import disables Phones. An empty import remains available.
    A failed request shows a separate error.
  - `registry.ts` — cross-cutting health/status check for every configured
    data source (the SQLite auth/preferences DBs and the API), consumed by
    `src/instrumentation.ts` and `/api/health`.
- `src/components/` — dashboard UI: `DataTable` (search/sort/paginate/inline
  edit/expand), `FullPageModal`, `HostGroupedView`, `LicensesView`, `AddRecordModal`, theme
  toggle.

## Data flow

1. A page/API route calls `readMigratedDataset(key, client, opts)` in
   `silver-datasets.ts`, which calls `readApiDataset`.
2. `readApiDataset` hits BTClientDataAPI through `api-client.ts` and reshapes
   the response into the legacy Excel-like field names the UI expects
   (`toExcelShape`).
3. Writes (`createMigratedRow` / `updateMigratedRow` / `archiveMigratedRow`)
   go to BTClientDataAPI; archiving sets that table's `inactive` column
   (soft delete only — BTClientDataAPI has no hard-delete path).
4. Auth and per-user preferences never touch the API — they are local
   SQLite reads/writes gated by `src/proxy.ts`.

## Trust boundaries

- `src/proxy.ts` is the single enforcement point for authentication; new API
  routes are protected automatically and should not add their own
  per-route auth (see `docs/DEVELOPMENT.md`).
- CDMS verifies the technician session. Data writes also require a trusted
  browser origin, CSRF header and allowed operation. The server supplies
  its own bearer credential to the configured API. The API verifies the
  service and limits writes by method and table. Neither operator access
  nor a technician identity is implied by the service credential.
- The break-glass admin (`FALLBACK_ADMIN_USERNAME`/`PASSWORD` in `.env`) is a
  deliberate break-glass path independent of the orchestrator and DB.

## Migration state

The Excel read/write path, the `DATA_READ_SOURCE` switch, the `xlsx`
dependency, and the `EXCEL_BASE_PATH`/`COMPANIES_FILE_PATH` config have been
removed (`tasks/completed/TASK-001-retire-excel-data-path.md`). All 23
datasets (including `miscRows`) are served by BTClientDataAPI. Row-level data
in BTClientDataAPI is not guaranteed to match the old Excel files — that
divergence was accepted as out of scope for the retirement; the database is
the source of truth going forward. The API demo
schema lacks `acronis_backups.encrypt_pw_7`. Verify actual column support
before testing that optional field on a deployment.

## Authentication and sign-out

BTAuthOrchestrator is the primary identity provider. CDMS verifies its RS256
`bt_session` using configured issuer/JWKS rules, then maps identities to local
SQLite rows for roles and preferences. Local stored passwords are retired and
never checked. Only the environment-configured fallback admin can use
`POST /api/auth/login`; it issues an HS256 `session` without opening SQLite.

Unauthenticated pages redirect to CDMS `/login`. The landing page opens BT Auth
in a new tab; users return and select Continue to recheck `/api/auth/me`.
The emergency admin form is collapsed and shown only when configured.
`/api/config` exposes the fallback-enabled boolean and configured sign-in URL,
never fallback credentials. Existing authenticated users bypass the landing page.

Sign-out expires both the host-only `session` and `bt_session` for
`.biztechro.com`, signing out all apps sharing that cookie. The latter deletion
uses Secure when the request protocol or first x-forwarded-proto value is HTTPS;
COOKIE_SECURE controls only the fallback cookie. CDMS does not call the
orchestrator logout endpoint. Off-domain browsers cannot clear the shared cookie.
