# TASK-008: Guacamole 1.6.0 connection export per client

Owner role: Implementer
Assigned agent:
Proposed by: Patrick (request in chat)
Proposed date: 2026-12-08
Approved by: Patrick
Approved date: 2026-12-08
Related contracts: none
Related ADRs: none
Dependencies: none

## Desired outcome

With a client selected, a staff member clicks a dashboard button and downloads
a JSON file that the Guacamole 1.6.0 admin UI can batch-import (Settings →
Connections → Import). The file creates that client's remote-access
connections in Guacamole, so we can migrate systems client by client without
re-entering them by hand.

## Context

- Guacamole 1.6.0 batch import format
  (https://guacamole.apache.org/doc/1.6.0/gug/batch-import.html): the file is a
  JSON **array** of connection objects. Each object has these keys:
  - `name` (required)
  - `protocol` (required)
  - `group`: a parent path such as `ROOT/Parent/Child`. `parentIdentifier` is
    the alternative.
  - `parameters`: an object, e.g. `hostname`, `port`, `username`, `password`.
  - `attributes`: an object.
  - `users` and `groups`: arrays of names to grant access.

  Users and groups that don't exist yet are created. Existing permissions are
  kept unless the importer checks "Reset permissions".
- The `core` dataset (`src/lib/data/silver-datasets.ts`) already has the
  fields this needs: `Name`, `IP address`, `Login`, `Password`, `Grouping`,
  and the protocol flags `RDP?`, `VNC?`, `SSH?` and `Web?` (each 0 or 1).
  `HostGroupedView` uses these flags for its RDP/VNC/SSH/Web buttons.
- `guacamoleHosts` holds the per-client Guacamole instance URL that the
  existing "Guac" nav button opens. This export lives next to that button.
- Workstations have IP addresses but no protocol flags.

## Scope

### Included

- A pure function, `buildGuacamoleImport(coreRows, workstationRows)`, in
  `src/lib/guacamole-export.ts`. It returns the import array.
- A "Guac Export" button in the dashboard nav, next to "Guac". It is shown
  when a client is selected and has at least one exportable host or
  workstation. Clicking it downloads `<ABBR>-guacamole-import.json`.
- Mapping rules (decided 2026-12-08):
  - **Core hosts:** active `core` rows that have an `IP address` and at least
    one of `RDP?`, `VNC?` or `SSH?` set to 1. Each enabled protocol on a host
    becomes its own connection, named `<Name> (RDP|VNC|SSH)`. These
    connections sit directly in `ROOT` (`"group": "ROOT"`).
  - **Workstations:** active `workstations` rows that have an `IP Address`.
    Each one becomes two connections, `<Computer Name> (RDP)` and
    `<Computer Name> (VNC)`, in `ROOT/Workstations`. Workstations have no
    stored credentials, so `username` and `password` are left out.
  - **Parameters:** `hostname` is set to the IP. `port` is set explicitly:
    RDP 3389, VNC 5900, SSH 22. For core hosts, `username` comes from `Login`
    and `password` from `Password`; empty values are left out.
  - **RDP extras:** `ignore-cert: "true"` and `security: "any"`.
  - No `users` or `groups`; Guacamole admins assign access.
  - If two connections would get the same name in the same group, a numeric
    suffix (` #2`, ` #3`, …) makes them unique.
- Unit tests for the mapping function.

### Excluded

- `Web?` hosts, because Guacamole has no HTTP protocol.
- Writing to Guacamole directly through its REST API. The export is only a
  file to download.
- Devices, VMs, containers and other datasets.
- CSV and YAML output.
- Re-import or merge safety. The export is a one-time import per location
  (decision 6).

## Decisions (resolved 2026-12-08)

1. **Credentials:** include them. The file is used internally only, and
   Guacamole 1.5.1 already stores these passwords.
2. **Groups:** each location has its own Guacamole server, so there is no
   client-level group and core hosts go directly in `ROOT`. Assumption: the
   `core` `Grouping` field is not turned into subgroups.
3. **RDP:** `ignore-cert: "true"` and `security: "any"`.
4. **Access:** none in the file; assigning access stays an admin task.
5. **Workstations:** included as both RDP and VNC (port 5900) connections,
   in the `ROOT/Workstations` subgroup.
6. **Re-imports:** the export is a one-time import per location. Duplicates on
   a re-import are accepted.

## Plan

1. Add `src/lib/guacamole-export.ts` with typed output and the mapping rules.
2. Add unit tests under `tests/` for: protocol fan-out for core hosts,
   workstation RDP and VNC pairs, inactive rows and rows without an IP being
   skipped, groups (`ROOT` and `ROOT/Workstations`), ports, RDP extras,
   credential mapping, and name de-duplication.
3. Add the button and the client-side download in
   `src/app/dashboard/page.tsx`, using the core and workstation data the
   dashboard already loads. Add a fetch only if that data isn't already
   there.
4. Note the feature in `docs/PROJECT.md` and the CHANGELOG.

## Acceptance criteria

- [ ] For a client that has RDP, VNC and SSH hosts and workstations, the
      downloaded file is a JSON array that Guacamole 1.6.0 imports without
      errors.
- [ ] Core host connections appear at `ROOT` with the right name, protocol,
      hostname, port and credentials.
- [ ] Each workstation appears in `ROOT/Workstations` as an RDP (3389)
      connection and a VNC (5900) connection.
- [ ] RDP connections have `ignore-cert` and `security: any` set.
- [ ] Inactive rows, rows without an IP, and Web-only hosts are not in the
      file.
- [ ] The button is hidden when the client has nothing to export.
- [ ] `npm run lint` and the tests pass.

## Validation requirements

- Unit tests for the mapping.
- A manual import of one real client's export into a Guacamole 1.6.0 test
  instance, with a screenshot or notes in the handoff.

## Risks and assumptions

- The export file contains plaintext credentials. This is accepted for
  internal use, but downloaded copies should be deleted after import.
- Duplicate connections if a file is imported twice. This is accepted
  (one-time import).
- Assumption: workstations accept RDP and VNC on the default ports. Any that
  don't will produce dead connections, which admins can delete.
- `core` data quality: hosts may be missing protocol flags or have stale IPs.
  The export reflects the database as it is.

## Blocker

None. Awaiting human approval.

## Implementation handoff

Not started.

## Review

Not reviewed.

