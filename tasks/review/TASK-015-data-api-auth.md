# TASK-015: Connect CDMS and phone lists to the authenticated data API

Owner role: CDMS maintainer with the data API and deployment owners
Assigned agent: Codex
Proposed by: Codex at the project owner's request
Proposed date: 2026-12-30
Approved by: Project owner in chat
Approved date: 2026-12-30
Related contracts: [CONTRACT-001](../../docs/contracts/CONTRACT-001-btauthorchestrator-sso.md), BTClientDataAPI CONTRACT-004 and CONTRACT-006 (API commit `8c7e30f`)
Related ADRs: [ADR-001](../../docs/decisions/ADR-001-adopt-btauthorchestrator-sso.md), [ADR-002](../../docs/decisions/ADR-002-orchestrator-production-deployment.md), BTClientDataAPI ADR-002
Dependencies: BTClientDataAPI TASK-004 and TASK-006, shared loopback connectivity, trusted certificate, separate CDMS credential and approved write grants

## Desired outcome

Technicians sign in once and can still select any client, copy credentials,
create and edit records, and archive supported rows. The Next.js server
authenticates to the private data API. Browsers and Electron receive no
service credential. Phones and Call Queues work without a mounted share.

## Context

At CDMS `85a33b8`, `src/lib/data/api-client.ts` calls the API without a
credential. The protected API will reject those calls even when its anonymous
health check succeeds. The dashboard currently treats several failed reads
as empty lists. The standalone packager copies the root environment file.
Both behaviors need attention before rollout.

## Scope

### Included

- Server configuration, outbound HTTPS, request authorization, health
  reporting, safe error handling and the dashboard changes needed for
  protected writes and visible failures.
- Preserve the existing proxy, BTAuth and emergency login, preferences,
  field mappings, pagination, stable row IDs, copy and export behavior.
- Update deployment instructions, configuration examples, packaging and tests.
- Replace the live phone workbook reader with the API's read-only phone
  endpoint. Keep the separate `phone_numbers` header unchanged.

### Excluded

- New technician logins, per-client restrictions, changes to BTAuth,
  operator access, API code, SQLite schemas or production settings.
- Container host mapping and grouping, unrelated field or schema changes,
  offline migration tools, automatic imports and deleting any source files.

## Plan

1. Compare the 23 dataset mappings in `src/lib/data/silver-datasets.ts`
   with the API read list. Trace each dashboard action to the actual server
   handler and record each required `METHOD:table` pair for owner review.
   Start with the following routes. These candidates grant no access.

   | CDMS POST route | Outbound operations to verify |
   | --- | --- |
   | `/api/data/update` | `addRow` → POST, `updateCell` and `updateRow` → PATCH, `setInactive` and `deleteRow` → DELETE only on supported tables |
   | `/api/data/companies` | POST and PATCH on `companies` |
   | `/api/data/misc/[client]` | POST, PATCH and DELETE on `misc_rows` |

   The dashboard at `85a33b8` suggests the following 51 write pairs across
   18 tables. Verify each against working UI flows and other supported
   callers before proposing `CDMS_WRITE_GRANTS`. A generic handler or
   dataset alias alone is insufficient evidence for a grant.

   | Candidate writes | API tables |
   | --- | --- |
   | POST, PATCH, DELETE | `acronis_backups`, `admin_emails`, `admin_voip_logins`, `cameras_external`, `cloudflare_admins`, `core`, `devices`, `emails`, `external_info`, `licenses`, `managed_info`, `misc_rows`, `services`, `users`, `websites`, `workstations` |
   | POST, PATCH | `companies` |
   | POST | `vms` |
   | No writes identified | `containers`, `daemons`, `domains`, `guacamole_hosts`, `phone_numbers` |

2. Write failing tests first. In `src/instrumentation.ts` validate runtime
   configuration before serving. Use `DATA_API_BASE_URL` with the approved
   loopback origin (normally `https://127.0.0.1:7310`). Reject HTTP,
   userinfo, extra paths, queries, fragments, other hosts and redirects.
   Verify the certificate chain and IP using deployment trust. Reject
   `DISABLE_AUTH=true` in production while retaining local development.
3. Supply a dedicated 32-byte random service token as 64 lowercase hex
   characters via a protected runtime variable (proposed `DATA_API_TOKEN`).
   Reject missing or malformed values. The API owner configures only its
   matching digest. In the server-only client, send exactly one
   `Authorization: Bearer <token>` on every protected request, including
   subsequent pages. Build requests from known actions and registry entries.
   Never forward browser headers, cookies, user tokens or operator secrets.
4. Keep session verification in `src/proxy.ts`. Check applicable permissions,
   trusted origin and CSRF protection on every data mutation. Validate action,
   dataset, allowed fields, client and positive row IDs before API calls.
   Update dashboard requests together with the server checks. Deny unmapped
   actions and preserve soft deletion.
5. Keep exact `GET /health` credential-free. Have `src/lib/data/registry.ts`
   and the startup report distinguish liveness from a bounded authenticated
   list probe (one row, discard contents). Keep CDMS `/api/health` protected.
   Report upstream 401/403, throttling, TLS and timeout errors as service
   failures. Preserve useful validation feedback, no-store and timeouts.
   Never retry anonymously, replay writes or log raw errors, URLs or values.
   Show a clear failure on the dashboard without stale cross-client rows,
   false empty results, false save success or a technician sign-out.
6. Preserve the protected CDMS route `GET /api/data/phone-list?client=ABC`.
   Replace the workbook lookup in `src/lib/data/phone-list.ts` with the same
   server-only client calling that exact path on the API. Require one
   case-preserved client matching `^[A-Za-z0-9_-]+$`. Retain 400 errors
   for missing or invalid input. Validate the dedicated response, retain
   string values and row order, and prevent caching. No phone write grant
   or filesystem fallback is needed.
7. On the dashboard, clear prior phone rows when switching clients and
   ignore late responses. Show a phone service error independently of
   other tabs. Reserve disabled N/A for `{"available":false}`. An imported
   list with `available: true` enables Phones even when empty. Disable
   Call Queues when its array is empty.
8. Remove CDMS `PHONE_LIST` configuration and the `exceljs` dependency and
   lockfile entries once the reader and workbook tests are replaced.
   Update Swagger and current setup guides. Document the existing API
   command `npm run import:phones -- <export-directory>`, refresh owner,
   backup and cadence. Stage exact per-client names, exclude the combined
   export and confirm counts before switching. Omitted clients retain
   previous lists. Header-only imports clear that client's rows.
9. Update `.env.example`, `scripts/package-standalone.js` and deployment
   docs. Package a sanitized template and provision secrets at runtime.
   Document certificate trust, grant approval, rotation, emergency revocation,
   restart order, staging checks and coordinated rollback with the old API
   isolated. Keep browser-facing login settings separate from API transport.

## Acceptance criteria

- [ ] All mapped reads and approved writes preserve current response shapes,
      client filtering, order, pagination, copyable values and inactive flags.
- [ ] Each required write has an owner-approved API grant and a passing
      workflow test. Unapproved writes and invalid browser requests fail
      without mutation. Neither login path gains operator privileges.
- [x] A healthy listener with an invalid service credential fails readiness.
      Service errors leave the technician signed in. Invalid production
      configuration fails closed.
- [ ] No service secret appears in responses, logs, browser storage, generated
      docs, client bundles, Electron packages or server installers.
- [x] Both phone modals preserve search, sorting, copy and export with the
      share disconnected. Failed loads cannot show a different client's data.
- [ ] Joint staging and rollback checks are recorded before deployment.

## Validation requirements

- Run `npm test`, `npm run lint` and `npm run build`. Use synthetic records,
  temporary TLS and distinct test credentials. Cover missing and invalid
  configuration, certificate mismatch, redirects, rotation and revocation,
  401/403/429, timeouts, invalid inputs, CSRF and a failed later page.
- Test against the protected API with disposable SQLite data. Verify denial
  without a token and with missing grants. Inspect generated artifacts and
  logs for a unique synthetic token. Test the packaged server at runtime.
- Replace `tests/phone-list.test.ts` workbook fixtures with route and client
  tests. Cover missing, empty and populated lists, malformed responses,
  invalid input, upstream denials, slow client switches and leading zeros.
  Test both modals after a partial refresh and restart without source files.
- Verify approved edits by saving and reloading synthetic values. Report
  any unsupported fields separately. The demo schema lacks Acronis
  `encrypt_pw_7`, so confirm actual column support before testing this field.
- In staging, exercise BTAuth and fallback sign-in, switching between two
  clients, copy including leading zeros and Unicode, add/edit/archive,
  company and misc actions, Guacamole export, session expiry and sign-out.
  Check that a workstation cannot reach the private API directly.

## Risks and assumptions

The services share a host. Confirm they share a loopback interface even
when containerized. A service credential identifies CDMS as a whole.
Individual session and action checks remain CDMS responsibilities.

## Blocker

Deployment requires both owners to confirm the write matrix, provision
trust and credentials, confirm the phone import and verify the paired releases. Deploying either
side alone can interrupt access.

## Implementation handoff

Codex, 2026-12-30. Local implementation and testing complete on
`feature/data-api-auth` against BTClientDataAPI `8c7e30f`.

### Changes made

- Updated CDMS to 1.7.0. The server validates the private HTTPS endpoint,
  dedicated service credential and browser origin at startup. It keeps the
  existing sign-in paths and checks readiness with an authenticated probe.
  Production startup exits on invalid settings, including an enabled auth
  bypass or a configured fallback login with the default signing key.
- Protected all data reads and writes. Writes check the browser origin,
  CSRF header, JSON, action and fields. Edits check the selected client
  and stable row ID. Upstream failures return sanitized errors and leave
  technician sessions intact.
- Replaced live phone workbook access with the phone API, removed ExcelJS
  and kept the separate phone number header. Both modals support read-only
  copying and discard late responses after a client switch.
- Excluded deployment secrets from the standalone build and installer inputs.

### Validation performed

- Passed lint, TypeScript no-emit, 84/84 tests, production build and
  standalone packaging. V8 coverage on the exercised data library, dashboard
  data helper, data routes and proxy was 95.50% lines, 87.48% branches and
  97.41% functions. This measures those modules only.
- Ran the packaged server against the protected API using temporary TLS,
  disposable SQLite records, a test issuer and synthetic credentials.
  Four invalid launches exited with status 1 before touching the auth DB.
  Covered denied grants, CSRF rejection, expired sessions, untrusted TLS,
  rotation with overlap, revocation and readiness with an invalid token.
- Scanned generated docs, public assets, standalone outputs, client bundles
  and Electron inputs for synthetic credentials. Checked browser requests
  and captured service logs. No test credential was found in those checks.
  Installer packaging rules were tested locally. Built Windows installers
  still require release verification.

### Acceptance criteria evidence

- Exercised the 23 read mappings and denial handling in tests. Exercised
  all 51 proposed method/table pairs through CDMS on disposable data,
  including user save/reload/archive, companies and Misc. This verifies
  representative requests, not every field or production permission.
  No production grant was added.
- In Chrome, checked fallback login and a signed test BTAuth session,
  switching clients, missing phone lists, phone and queue search, sorting,
  copy and export after a partial refresh, restart and source removal.
  Verified leading zeros using synthetic values and a test clipboard.

### Assumptions and deviations

- Approved locally as TASK-012. Renumbered to TASK-015 before publication
  because upstream assigned TASK-012 to the internal IP task.

- The API and CDMS must share loopback connectivity. The integration and
  browser run used a temporary harness outside both repositories. It did
  not contact live BTAuth or use production data.
- The demo schema lacks `acronis_backups.encrypt_pw_7`. That field remains
  unverified. No API, schema or container-host work was included.

### Unresolved risks

Deployment remains blocked on owner approval for each required write,
certificate trust, service credential provisioning and confirmation of
the phone snapshot. In joint staging, verify both real login paths, session
expiry and sign-out, operator isolation, remote workstation isolation,
all required edits, Unicode copy, Guacamole export, Electron and installed
server artifacts. Record a coordinated rollback rehearsal before release.

### Documentation updated

Updated the environment template, quick start, README, project, architecture,
development and workflow guides, and phone route documentation.

## Review

An independent code review checked the dashboard field mappings. Its
findings on fallback signing keys, client codes, read-only copying and
Electron setup were addressed. Ready for maintainer review and human
acceptance. Production deployment remains pending.
