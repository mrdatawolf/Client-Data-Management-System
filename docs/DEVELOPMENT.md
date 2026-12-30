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
npm ci
cp .env.example .env.local   # configure server settings below before startup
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

- `CDMS_ORIGIN` is the exact origin technicians use in their browser or
  Electron, including any non-default port. Use the external origin behind
  a reverse proxy. Omit trailing slashes. Local default is `http://localhost:6030`.
- `DATA_API_BASE_URL` is the private API origin, normally
  `https://127.0.0.1:7310`. Set `DATA_API_TOKEN` in the server environment.
  Both are required even during development. Use separate synthetic credentials.
- `JWT_SECRET`, `JWT_EXPIRES_IN` — fallback-admin session signing and lifetime only.
  When fallback is enabled, production startup requires a separate signing
  secret. The built-in development default is rejected.
- `COOKIE_SECURE` — Secure attribute for the fallback `session` only.
- `AUTH_DB_PATH` — local identities/preferences; `DISABLE_AUTH` — dev-only bypass.
- `AUTH_ORCHESTRATOR_URL` — absolute HTTP(S) orchestrator base URL.
- `AUTH_EXPECTED_ISSUER` — exact trusted token issuer.
- `AUTH_LOGIN_PATH` — orchestrator login path (default `/auth/local-login`).
- `FALLBACK_ADMIN_USERNAME` / `FALLBACK_ADMIN_PASSWORD` — break-glass admin;
  unset to disable.

## Data API rollout

1. Confirm both services share the same loopback network. Set the API
   certificate's IP subject alternative name to `127.0.0.1`. If a private
   CA is needed, set `NODE_EXTRA_CA_CERTS` to its absolute PEM path in the
   service environment **before** launching Node. Keep TLS verification on.
2. The deployment owner supplies a dedicated random 32-byte secret as 64
   lowercase hexadecimal characters. Pass that exact text to CDMS as
   `DATA_API_TOKEN` and its SHA-256 digest over UTF-8 text as lowercase
   hex to the API as `CDMS_TOKEN_SHA256`. Keep other credentials separate.
   The API denies writes until the owners approve each `METHOD:table`
   entry in `CDMS_WRITE_GRANTS`. Check each dashboard workflow against
   TASK-015. The phone endpoint needs only GET.
3. Rehearse the paired release on disposable data. Pause writes, back up
   the databases, isolate old listeners and start the secured API before
   CDMS. Verify anonymous private `GET /health` and sign in to CDMS to
   check `/api/health`. The latter also makes a bounded protected read.
   Check login, client switching, copy, creation, edit, archive and both
   phone modals. Verify the API is unreachable from a separate workstation.
   Resume writes only after verification. If a check fails, keep writes
   paused and restore a known protected pair or isolate the service. Keep
   any later edits for reconciliation before rolling back.
4. For rotation, move the previous digest to `CDMS_PREVIOUS_SHA256` and set
   `CDMS_PREVIOUS_UNTIL` to an explicit UTC ISO timestamp with milliseconds
   within 24 hours. Install the new digest and restart the API. Switch the
   CDMS secret and restart CDMS. Verify a protected read using the current
   slot. Clear both previous settings and restart the API. For emergency
   revocation, skip the overlap and restart the API with the replacement
   digest only, then switch CDMS. Expect service errors during the gap.

### Phone refresh

The phone export owner refreshes snapshots before switchover and after each
new export. Back up the API SQLite database. Stage only static per-client
`<abbreviation>.xlsx` copies, matching case exactly. Exclude combined and
temporary files. From the built BTClientDataAPI checkout, with `DB_PATH`
set to the intended database, run `npm run import:phones -- <export-directory>`.
Compare counts before enabling access. Omitted clients retain their lists.
A header-only import clears that client's rows. Missing queue sheets clear
queues. The API never watches the share. CDMS reads the last successful
import and the separate phone-number header remains unchanged.

### Standalone packaging

Build from a clean checkout with no deployment secrets. Use `npm run build`
including its postbuild cleanup, then `npm run build:standalone`. Deploy
`dist-server` with the Node version and platform in `BUILD_INFO.json`.
Inject secrets only on the deployed server. Use a persistent absolute
`AUTH_DB_PATH` outside the install tree and preserve the existing identity
database. Back up runtime settings before reinstalling. Start with
`node start.js` from the deployed directory. Point Electron at the
configured CDMS origin. Keep service credentials off workstations.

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
- Keep service and fallback credentials in the protected runtime environment.
  Never prefix secrets with `NEXT_PUBLIC_`. Production rejects `DISABLE_AUTH=true`.
- CDMS data writes require the configured browser Origin and `X-BT-CSRF: 1`.
  Service authentication errors do not end a technician session.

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
