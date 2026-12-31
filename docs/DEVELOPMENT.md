# Development Guide

## Technology stack

- **Next.js 16** (App Router) + **React 19** + **TypeScript**
- **Tailwind CSS** + **Radix UI** primitives
- **better-sqlite3** for local auth/preferences data
- **jsonwebtoken** / **jose** for JWT session auth (Node.js runtime)
- **Electron** for optional desktop packaging
- **next-swagger-doc** / **swagger-ui-dist** for the generated `/docs` API
  reference

## Repository layout

```
src/
  app/            Next.js App Router pages and API routes (src/app/api/**)
  components/     React components (DataTable, modals, host-grouped view, ...)
  lib/
    auth/         JWT + session handling, auth SQLite DB
    data/         Dataset registry, BTClientDataAPI client, data-source health
    db/           SQLite connection helper (auth/preferences)
    preferences/  User preferences SQLite access
  proxy.ts        Global auth enforcement (Node.js proxy)
  types/          Shared data/preferences types
scripts/          DB init/migrate/seed, docs generation, packaging scripts
electron-app/     Electron shell for desktop builds
docs/             Project, architecture, and DbC-process documentation (this system)
tasks/            DbC task lifecycle (proposed -> approved -> in-progress -> review -> completed)
```

## Setup and commands

```bash
npm install
cp .env.example .env.local   # or edit .env directly; see below
npm run auth:init            # initialize the auth SQLite database
npm run dev                  # http://localhost:6030
```

Key scripts (see `package.json` for the full list):

- `npm run dev` / `npm run build` / `npm run start` — standard Next.js
  lifecycle (port 6030).
- `npm run lint` — ESLint with Next.js core-web-vitals rules.
- `npm run db:init` / `db:migrate` / `db:seed` — local SQLite setup.
- `npm run auth:init`, `npm run preferences:init` — initialize the
  auth/preferences SQLite databases.
- Users are provisioned on first orchestrator sign-in. Operator commands:
  `npm run users -- list` (includes linked status), `remove <username>`,
  `role <username> <admin|user>`, and
  `link <username> <orchestrator-username>` (each after `npm run users --`).
  `link` merges the source orchestrator row into the named target, retaining
  target ID, role and preferences; source preferences are deleted. It can
  replace a target's prior identity after an Entra move. Source lookup is
  case-insensitive and rejects ambiguous matches; target names are exact.
  Use `list` to find collision-disambiguated source names. `add` and `passwd`
  are retired. CLI operations run the idempotent identity migration.
- `npm run docs:generate` — regenerate the Swagger/OpenAPI docs from
  `@swagger` JSDoc annotations on `src/app/api/**/route.ts` handlers (runs
  automatically as part of `npm run build`).
- `npm run electron:start` / `electron:build` / `build:all` — desktop
  packaging.

Relevant environment variables (see `.env`):

- `DATA_API_BASE_URL` must use HTTPS on `127.0.0.1` with the API port.
  No user information, path, query or fragment is allowed.
- `DATA_API_TOKEN` — the CDMS credential for that API. See "Data API sign-in".
- `NODE_EXTRA_CA_CERTS` — certificate authority file for the API certificate, if it
  is not already trusted. `start.sh`, `start.bat` and packaged builds apply it from
  `.env`. For `npm run dev`, set it in the shell.
- `JWT_SECRET`, `JWT_EXPIRES_IN` — fallback-admin session signing and lifetime only.
- `COOKIE_SECURE` — Secure attribute for the fallback `session` only.
- `AUTH_DB_PATH` — local identities/preferences; `DISABLE_AUTH` — dev-only bypass.
- `AUTH_ORCHESTRATOR_URL` — absolute HTTP(S) orchestrator base URL.
- `AUTH_EXPECTED_ISSUER` — exact trusted token issuer.
- `AUTH_LOGIN_PATH` — orchestrator login path (default `/auth/local-login`).
- `FALLBACK_ADMIN_USERNAME` / `FALLBACK_ADMIN_PASSWORD` — break-glass admin;
  unset to disable.

## Coding conventions

- TypeScript throughout; prefer explicit types on exported functions and
  public data shapes (see `src/lib/data/silver-datasets.ts` for the existing
  style of typed dataset definitions).
- New API routes are protected by `src/proxy.ts` automatically — do not add
  per-route auth checks; add an entry to `PUBLIC_PATHS` in `src/proxy.ts`
  only when a route genuinely needs to be public.
- Annotate new/changed API routes with `@swagger` JSDoc comments so
  `npm run docs:generate` picks them up.
- When adding or changing a client-infrastructure dataset, update its
  `DATASETS` entry (`src/lib/data/silver-datasets.ts`) — the API table name,
  the field mapping, and which fields are numeric.

## Versioning

Changes normally include a version bump: update `version` in the root
`package.json`. The exception is several pieces of work going out in one push to
GitHub, which share a single bump. Before a push, check that the version has
changed since the last one, and remind the human if it has not.

## Testing philosophy

Run `npm test` (`tsx --test tests/*.test.ts`) for the Node test suite.
Auth tests use locally generated RSA keys, stub fetches, and an injected clock
to exercise token validation, JWKS rotation/outages, and fallback precedence.
Validate changes further by:

- Running `npm run lint` and `npx tsc --noEmit` (or equivalent) for type
  safety.
- Exercising the affected dataset(s) through the dashboard UI in the browser,
  including the golden path and at least one edit/create/archive action.
- For data-source changes, checking `/api/health` (backed by
  `src/lib/data/registry.ts`) to confirm the relevant source reports `ok`.

Document required test levels here as they are established (e.g. if/when
integration or unit tests are introduced).

## Security and privacy

- Client datasets contain credentials (server/router logins, admin
  passwords, VPN credentials). Never log full row contents; mask passwords in
  UI and avoid writing them to error messages.
- `JWT_SECRET` and the break-glass admin credentials live only in `.env`
  (never commit real values); `DISABLE_AUTH=true` must never be set outside
  local development.
- `DATA_API_TOKEN` gives access to every client. It stays in `.env` on the server and
  is never logged or sent to the browser. Packaged builds leave it blank.
- `src/proxy.ts` rejects any request that changes data unless it comes from CDMS's own
  pages. Scripts that write through CDMS must send a matching `Origin` header.
- A production server refuses to start with `DISABLE_AUTH=true`.

## Phone refresh

The phone export owner backs up the API SQLite database, then stages static
`<ABBRV>.xlsx` files with the exact client codes. Exclude combined exports
and temporary files. From a built BTClientDataAPI checkout, check `DB_PATH`
and run `npm run import:phones -- <export-directory>` before the switch and
after each new export. Verify the counts and spot-check both modals.

Omitted clients keep their previous lists. A header-only export clears that
client's rows. A never-imported client shows N/A. A failed request shows
Phones unavailable. No CDMS share mount or extra write grants are required.

## Deployment packages

Run `npm run build` before `npm run build:standalone`. On the installed server,
supply protected environment settings or copy the generated `.env.example`
to a restricted `.env` beside `start.js`. Set the API credential and trusted
CA as described below. For emergency login set a separate private
`JWT_SECRET` and both fallback credentials. Run `node start.js`. Point
workstation Electron clients at the central CDMS server.

The Windows installer replaces the server directory. Before an upgrade,
back up settings and the auth/preferences database. Keep `AUTH_DB_PATH`
outside the install directory and restore the settings before starting.
Never use a deployed server directory as the distribution source.

## Data API sign-in

BTClientDataAPI accepts only signed-in callers on its own server (its CONTRACT-006).

1. Put the CDMS token in `.env` as `DATA_API_TOKEN`: 64 lowercase hexadecimal
   characters. The API stores only its SHA-256 digest.
2. Set `DATA_API_BASE_URL=https://127.0.0.1:7310`, and `NODE_EXTRA_CA_CERTS` if needed.
3. Set the API's `CDMS_WRITE_GRANTS` to the value below. Any write not listed fails with
   HTTP 403. Update both places when CDMS gains a new kind of write.
4. Restart, then check that `/api/health` reports `silver-api` as ok. That check includes
   a signed-in read.

```text
POST:acronis_backups,PATCH:acronis_backups,DELETE:acronis_backups,POST:admin_emails,PATCH:admin_emails,DELETE:admin_emails,POST:admin_voip_logins,PATCH:admin_voip_logins,DELETE:admin_voip_logins,POST:cameras_external,PATCH:cameras_external,DELETE:cameras_external,POST:cloudflare_admins,PATCH:cloudflare_admins,DELETE:cloudflare_admins,POST:core,PATCH:core,DELETE:core,POST:devices,PATCH:devices,DELETE:devices,POST:emails,PATCH:emails,DELETE:emails,POST:external_info,PATCH:external_info,DELETE:external_info,POST:licenses,PATCH:licenses,DELETE:licenses,POST:managed_info,PATCH:managed_info,DELETE:managed_info,POST:misc_rows,PATCH:misc_rows,DELETE:misc_rows,POST:services,PATCH:services,DELETE:services,POST:users,PATCH:users,DELETE:users,POST:websites,PATCH:websites,DELETE:websites,POST:workstations,PATCH:workstations,DELETE:workstations,POST:companies,PATCH:companies,POST:containers,PATCH:containers,POST:vms
```

For development, run BTClientDataAPI locally with its demo data.

## Session identity

`getSessionUser(request)` is async; routes must await it. It reuses
`authenticateRequestCookies` and returns only `id`, `username`, `email`, `role`
and `authSource`. Disabled auth returns the guest admin; fallback auth returns
its configured admin without accessing SQLite. Orchestrator auth maps verified
(`iss`, `sub`) to a local row, or links exactly one unlinked username matching
`upn` case-insensitively (excluding fallback admin). Existing roles and
preferences survive linking. New identities receive role `user` and an unusable
password sentinel. A username collision keeps an existing row's name; new rows
use `<upn>#<first-eight-sub-characters>` then `-2`, `-3`, etc. as needed.
Database failures return a transient `orchestrator:<sub>` identity; preference
failure handling is unchanged. `/api/auth/me` exposes only the session fields.

## Login flow and manual validation

Configure AUTH_ORCHESTRATOR_URL and AUTH_EXPECTED_ISSUER (production:
https://orca.biztechro.com), with AUTH_LOGIN_PATH defaulting to
`/auth/local-login` (`/auth/login` for Entra). Missing/invalid orchestrator
configuration produces no sign-in link. Both FALLBACK_ADMIN_USERNAME and
FALLBACK_ADMIN_PASSWORD enable the collapsed emergency form on `/login`;
this login works even when the orchestrator and database are unavailable.
Local DB passwords no longer authenticate. Restart after environment changes.

The landing page fetches public config and checks `/api/auth/me` on load.
Disabled auth or an existing valid session leads to `/dashboard`. Otherwise,
select Sign in with BT Auth, complete sign-in in the new tab, return, and select
Continue. Failed checks announce "Still not signed in"; browser storage failure
does not prevent authentication. Bare IP/localhost access shows an off-domain
notice because browsers cannot send the shared cookie there.

Manual browser acceptance (requires a deployed CDMS *.biztechro.com hostname):

1. With auth enabled, clear both cookies and open CDMS /dashboard. Confirm
   redirect to /login. Select Continue before signing in: confirm the live
   status reads "Still not signed in".
2. Select Sign in with BT Auth; confirm a separate tab opens the configured
   orchestrator. Sign in with an administrator-provisioned account, return to
   CDMS, and select Continue. Confirm /dashboard and /api/auth/me 200 with
   authSource=orchestrator; confirm existing user preferences load.
3. Open /login while authenticated: confirm automatic /dashboard navigation.
4. Use dashboard sign-out. Inspect the response's two Set-Cookie headers and
   browser storage: both session and shared .biztechro.com bt_session disappear.
   Confirm /api/auth/me returns 401 and /dashboard redirects to /login. Confirm
   another app sharing bt_session requires sign-in on its next auth check.
5. Repeat cookie deletion over HTTP and HTTPS (including the deployed reverse
   proxy): bt_session deletion is Secure only for HTTPS; session follows
   COOKIE_SECURE. Off-domain logout succeeds but cannot delete the shared cookie.
6. At localhost/IP confirm the off-domain notice; on the CDMS hostname confirm
   it is absent. At 320px width, light/dark themes and keyboard-only navigation,
   confirm no overflow, visible focus, labelled fields, live errors and disabled
   buttons during requests.
7. With fallback configured, expand Emergency admin sign-in and test wrong then
   correct credentials. Confirm success with orchestrator/DB unavailable.
   Unset either fallback variable and restart: confirm the form is absent and
   direct valid-input login attempts return 401. Legacy local passwords return
   401. Invalid orchestrator config shows a configuration message, not a link.
8. With DISABLE_AUTH=true in local development, confirm /login goes to /dashboard.
