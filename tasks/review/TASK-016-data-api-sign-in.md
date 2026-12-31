# TASK-016: Sign in to the data API

Owner role: Implementer
Assigned agent: Claude Code
Proposed by: Patrick (request in chat)
Proposed date: 2026-12-30
Approved by: Patrick
Approved date: 2026-12-30
Related contracts: BTClientDataAPI CONTRACT-006 (API authentication and permissions)
Related ADRs: BTClientDataAPI ADR-002
Dependencies: BTClientDataAPI TASK-006

## Desired outcome

CDMS works with the new BTClientDataAPI, which refuses callers that do not sign in.
Technicians sign in to CDMS as they do now and notice no difference. If CDMS cannot
reach or sign in to the API, they see an error instead of empty lists.

## Context

The new API accepts only HTTPS on its own server (127.0.0.1) and requires a secret
token from CDMS. CDMS sends no token today, so every data request would fail with 401.
All calls go through `src/lib/data/api-client.ts`, which runs only on the server.

CONTRACT-006 also sets conditions CDMS does not meet yet:

- Writes from the browser need protection against requests forged by other sites.
- Production must not run with sign-in turned off (`DISABLE_AUTH=true`).
- A failed request must not look like empty data. Today most dashboard panels show
  "No data" when their request fails.

## Scope

### Included

- **Token:** read it from `DATA_API_TOKEN` in `.env`, and send it as
  `Authorization: Bearer <token>` on every data request. It never reaches the browser,
  logs or error messages.
- **Packaged builds:** `scripts/package-standalone.js` copies `.env` into the build. It
  leaves the `DATA_API_TOKEN` value blank there, to be filled in on the server.
- **Connection:** require an `https://` `DATA_API_BASE_URL` before sending the token.
  Always verify the certificate, and refuse redirects. Never retry without the token.
- **Certificate trust:** `start.sh` and `start.bat` set `NODE_EXTRA_CA_CERTS` before
  Node starts, because Node ignores it when it is loaded later from `.env`.
- **Clear errors:** the dashboard shows a message when any client data fails to load
  and names what failed. An API sign-in failure never signs the technician out.
- **Health check:** startup and `/api/health` also make one signed-in read. The API's
  own `/health` succeeds without a token, so it cannot show that sign-in works.
- **Browser writes:** reject any request that changes data unless it comes from CDMS's
  own pages.
- **Production safety:** a production build refuses to start with `DISABLE_AUTH=true`.
- Update `.env.example`, `docs/DEVELOPMENT.md`, `docs/ARCHITECTURE.md`,
  `docs/PROJECT.md`, `README.md`, `CHANGELOG.md` and the settings template in
  `scripts/package-standalone.js`.

### Excluded

- BTClientDataAPI changes, and creating the live token or certificates.
- Changes to how technicians sign in, or per-technician permissions.
- Reading phone lists from the API. CDMS keeps using its own share.

## Writes to allow

The API refuses every write that is not listed in its `CDMS_WRITE_GRANTS` setting. These
are the writes CDMS makes today. Approving this task approves this list.

| Tables | Add (POST) | Edit (PATCH) | Archive (DELETE) |
| --- | --- | --- | --- |
| `acronis_backups`, `admin_emails`, `admin_voip_logins`, `cameras_external`, `cloudflare_admins`, `core`, `devices`, `emails`, `external_info`, `licenses`, `managed_info`, `misc_rows`, `services`, `users`, `websites`, `workstations` | Yes | Yes | Yes |
| `companies` | Yes | Yes | No |
| `containers` (TASK-015) | Yes | Yes | No |
| `vms` | Yes | No | No |

`daemons`, `domains`, `guacamole_hosts` and `phone_numbers` stay read-only.

## Plan

1. Add the token, connection rules and signed-in health check to the API client, with
   unit tests.
2. Add the dashboard error message, the browser write check and the production check.
3. Update the launchers and documentation. Record the exact `CDMS_WRITE_GRANTS` value.
4. Test CDMS against the real BTClientDataAPI code with a test token, a test
   certificate and a disposable copy of the database.
5. Switch both applications together, following the rollout steps in BTClientDataAPI
   TASK-006.

## Acceptance criteria

- [ ] With a valid token, every dashboard view loads, and each write in the table above
      works against the new API.
- [ ] A missing, wrong or revoked token shows an error on the dashboard, not empty
      lists. The technician stays signed in.
- [ ] A write the API does not allow shows an error and does not appear to be saved.
- [ ] The token is not sent to an `http://` address, to an untrusted certificate or
      after a redirect.
- [ ] The token does not appear in browser requests, page source, server logs,
      `/api/health` or packaged builds.
- [ ] `/api/health` reports a problem when the API is running but sign-in fails.
- [ ] A write request from another website's origin is rejected. Normal adds, edits and
      archives work, including behind the production web address.
- [ ] A production build with `DISABLE_AUTH=true` does not start.

## Validation requirements

`npm run lint`, `npx tsc --noEmit` and `npm test` on Node 24, with unit tests for the API
client, the write check and the production check. Run the browser checks from plan step 4,
then repeat sign-in, copy, edit and archive with a real technician account in staging.

## Risks and assumptions

- **CDMS must run on the same server as the API.** The owner confirmed this for
  production. Copies elsewhere, including the desktop app when it runs its own server,
  will stop working. The desktop app still works when it connects to the CDMS server.
- Developers will need a local copy of the API with test data. They can no longer use
  the live one from their own computers.
- This cannot be tested against the current live API, which is plain HTTP. CDMS and the
  API must be switched, and rolled back, together.
- The API sees only "CDMS". It cannot tell which technician made a change.

## Blocker

None for building. The production switch waits for the live token, certificate and write
list, and for the BTClientDataAPI TASK-003 cutover.

## Implementation handoff

Implemented 2026-12-30 by Claude Code. **Not usable with the current live API, which is
plain HTTP. Switch both applications together.**

### Changes

- `src/lib/data/api-client.ts`: token, HTTPS and certificate rules, no redirects, clearer
  errors, and a signed-in health check.
- `src/lib/auth/request-guard.ts`: the browser write check, used by `src/proxy.ts`, and
  the production check, used by `src/instrumentation.ts`.
- `LoadErrorNotice`: shown on the dashboard and inside each window.
- Launchers and packaged builds apply `NODE_EXTRA_CA_CERTS` from `.env`. Packaged builds
  leave the token blank.
- `docs/DEVELOPMENT.md` has setup steps and the exact `CDMS_WRITE_GRANTS` value.

### Validation

- Lint and type checks are clean. All 97 tests pass on Node 24.16.
- A production build started with `start.sh`, using a real fallback-admin login and the
  BTClientDataAPI code at e21a790 over HTTPS with a test certificate, on a synthetic
  database.
- Every write in the table worked, and an unlisted one was refused with a message.
- Also checked: a wrong token, an untrusted certificate, an `http://` address,
  `DISABLE_AUTH=true`, writes from another origin, and a packaged build.
- The token was not found in browser requests, page source, browser files, logs,
  `/api/health` or the packaged build.

### Not checked

- `start.bat` was not run, because no Windows computer was available.
- A real technician account and the production web address. Both need staging.

### Notes

- If a reverse proxy serves CDMS over plain HTTP, it must pass the original `Host` or
  `X-Forwarded-Host`. Otherwise changes are rejected.
- The production check changes `DISABLE_AUTH`, which CONTRACT-001 had left unchanged.

## Review

Not reviewed.
