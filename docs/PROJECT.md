# Project Definition

## Purpose

Client Data Management System (CDMS) replaces PowerBI as the interface for
viewing and managing client IT infrastructure data — servers, routers,
workstations, user accounts, email configurations, external
connections/VPNs, and contact information — for Biztech's clients. CDMS reads
and updates records through the authenticated BTClientDataAPI.

## Users and stakeholders

- Biztech technicians and staff who look up and update client infrastructure
  data day to day.
- Admins who manage user accounts and break-glass access.
- The BTClientDataAPI service (sister project) that now owns the underlying
  data store this app reads from and writes to.

## Desired outcomes

- The 23 client datasets and both phone lists work without workbook shares.
  The API owner refreshes phone snapshots through an offline import.
- Real user logins are required (no anonymous or shared-credential access),
  with a break-glass admin account for emergencies.

## Scope

### Included

- Web (Next.js) application for viewing and editing client infrastructure
  data across the dataset types already modeled in `src/lib/data/silver-datasets.ts`.
- Optional Electron desktop packaging of the same app.
- Authentication (JWT session cookie) and per-user preferences, stored locally
  in SQLite.
- Data access via BTClientDataAPI (`DATA_API_BASE_URL`) for all
  client-infrastructure datasets.
- Per-client Guacamole 1.6.0 connection export (TASK-008): the dashboard
  "Guac Export" button downloads `<ABBR>-guacamole-import.json`, a batch-import
  file built from active `core` hosts (one connection per enabled RDP/VNC/SSH
  flag, in `ROOT`, with stored credentials) and active workstations (RDP and
  VNC, in `ROOT/Workstations`, no credentials). Web-only hosts are excluded.
  The file holds plaintext passwords; delete downloaded copies after import.
  Mapping lives in `src/lib/guacamole-export.ts`.

### Excluded

- Ownership of the underlying data store — that lives in BTClientDataAPI, a
  separate sister project.
- Long-term maintenance of the legacy Excel read/write path once retired.

## Constraints

- Runs behind a corporate firewall; pragmatic security trade-offs are
  accepted there, but real user logins are still required (see
  [[auth-architecture]] decisions carried over from before this workflow
  existed).
- BTClientDataAPI runs separately on the same loopback interface and
  requires HTTPS and a CDMS service credential. A service failure must be
  visible and leave technician sessions intact.
- Client data includes credentials (server logins, admin passwords, VPN
  credentials) — treat all datasets as sensitive.

## Domain language

- **Dataset / table** — one category of infrastructure data (e.g. `core`,
  `workstations`, `services`, `domains`); each maps to a table served by
  BTClientDataAPI and, historically, to one Excel workbook.
- **Client** — an end customer of Biztech whose infrastructure this app
  tracks; most datasets are scoped by `Client`.
- **Silver data / silver row** — this app's naming (inherited from the
  `SilverRow` type in `src/lib/data/api-client.ts`) for a data-API-backed row,
  distinct from the legacy Excel row shape.
- **Break-glass admin** — the `FALLBACK_ADMIN_USERNAME`/`PASSWORD` account
  from `.env`, which must always retain full admin access regardless of
  database state.
