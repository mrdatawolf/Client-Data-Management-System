# TASK-017: Use the phone API and protect deployment packages

Owner role: CDMS maintainer
Assigned agent: Codex
Proposed by: Codex
Proposed date: 2026-12-31
Approved by: Project owner in chat
Approved date: 2026-12-31
Related contracts: BTClientDataAPI CONTRACT-004 and CONTRACT-006
Related ADRs: BTClientDataAPI ADR-002
Dependencies: CDMS TASK-016, API TASK-004 and TASK-006

## Desired outcome

CDMS reads phone lists over the existing signed connection. Release artifacts
contain no build-machine settings, credentials, databases or sample workbooks.

## Context

Upstream 3418545 added the service identity and 53 write grants. Phone users
and queues still come from Excel. The packager copies local data and settings.
Keep the upstream sign-in, dashboard workflow and container form.

## Scope

### Included

- Move phone users and queues to the protected endpoint with the same response
  contract, preserve text and handle missing lists separately from failures.
- Limit the API destination to the trusted 127.0.0.1 HTTPS origin.
- Package clean settings and require server-side provisioning. Protect
  standalone, Electron and installer inputs. Update tests and operator docs.

### Excluded

No general dashboard switching refactor, sign-in changes, new write grants,
phone number header changes, live imports, new API behaviour or deployment.

## Plan

1. Add failing tests using synthetic settings and data.
2. Update packaging, connection validation and the phone reader and UI.
3. Run the test suite, lint, type checks, production build and local checks.

## Acceptance criteria

- [x] No local credentials, databases or examples in distribution inputs.
- [x] Reject untrusted destinations before sending a request.
- [x] Preserve phone and queue rows without a share. Missing, empty, invalid
      and failed requests are distinct. Keep existing technician sign-in.

## Validation requirements

Use mock HTTP responses, disposable SQLite, temporary TLS and synthetic package
markers. Check both modals and normal dashboard behaviour. Record remaining
installer and staging verification separately.

## Risks and assumptions

Deployment must supply secrets, private CA trust and the imported phone snapshot.
Keep the prior working pair available until the new pair has passed staging.

## Blocker

None for local work.

## Implementation handoff

Codex, 2026-12-31 on `feature/phone-api-packaging` from upstream `3418545`.

### Changes and documentation

- CDMS 1.7.1 reads the imported phone snapshot through TASK-016's signed
  client. Removed the workbook reader, share setting and ExcelJS dependency.
  Preserved the phone number header and the existing 53 write permissions.
- Phone requests carry the selected client code. The modals offer read-only
  copy, search, sort and CSV export. N/A means no import. Service failures
  show an error without replacing other dashboard data.
- Require HTTPS on 127.0.0.1 for data and health requests. Keep raw invalid
  configuration out of the source report.
- Standalone and installer staging generate a clean configuration template.
  Exclude build-machine environment files, databases, workbook examples and
  private key files. Updated Electron filters, environment example, README,
  changelog, architecture and development guides.

### Validation and evidence

- Windows, Node 24.19.0. All 99 CDMS tests passed with concurrency 2.
  The phone handler, phone reader and API client together had 90.69% line
  coverage. Lint, TypeScript, production build, standalone packaging and
  whitespace checks passed.
- Regression tests initially reproduced unwanted credential and database
  copies, linked settings in public assets and untrusted API destinations.
  Both packaging stages passed the synthetic fixture checks. Scans found
  no injected API token, fallback password or signing key in the standalone
  server, public files, browser assets or Electron inputs.
- Exercised the packaged server against BTClientDataAPI on disposable
  SQLite with a temporary CA. Verified a partial phone refresh, source
  removal, restart, access denial, invalid trust, credential rotation and
  revocation. All 53 documented write pairs worked with synthetic data,
  including container creation and editing.
- Chrome checks covered a test issuer and fallback login, both phone modals,
  leading-zero copy with a test clipboard, search, sorting, export, absent
  snapshots and a simulated outage. No service token appeared in browser
  requests. The cross-repository browser harness was temporary.

### Assumptions and unresolved risks

- The deployment owner must back up settings and the auth/preferences DB
  before upgrading. The existing Windows installer replaces the server
  directory. Use an external AUTH_DB_PATH and protected runtime settings.
- Check the final installed Windows builds, live BTAuth and the actual phone
  snapshot in staging. No production operation was performed.
- General dashboard request ordering remains outside this change. A delayed
  response overwritten by an earlier selection was observed in a simulated
  test of the upstream loader. Ordinary interactive use did not reproduce it.

## Review

Independent review identified private key and symlink packaging risks. Both
were addressed and covered with regression tests. The upgrade backup
requirement is documented. Awaiting maintainer review and acceptance.
