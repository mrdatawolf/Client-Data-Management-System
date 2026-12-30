# TASK-013: Show recorded facts instead of guesses

Owner role: Implementer
Assigned agent: Claude Code
Proposed by: Patrick (request in chat)
Proposed date: 2026-12-30
Approved by: Patrick
Approved date: 2026-12-30
Related contracts: none
Related ADRs: none
Dependencies: BTClientDataAPI TASK-005 (`host` on `containers`), for the
container host change only

## Desired outcome

CDMS shows what is recorded and says so when something is not recorded. It does
not fill gaps with inferred values.

## Context

An audit after TASK-012 found these cases. Counts are from live data on
2026-12-30.

- **Workstation location:** Workstations + Users shows the first matching user's
  location, or the workstation's Grouping when there is no user. Editing it
  changes that user's record. Of 691 workstations, 43 have several users, 4 of
  those have users in different locations, and 7 show Grouping as the location.
- **Container host:** the VMs view guesses from IP address, then subnet, then
  Grouping. Of 6 active containers, 3 are placed by subnet alone, each with
  several candidate hosts. Daemons have similar rules, but all 6 have a host.
- **CPU and RAM totals:** the VMs view adds assumed amounts for containers,
  daemons and the host operating system to recorded VM values.
- **MFA report:** a blank value is counted as "Not Enabled". The source field is
  "MFA or Ignore", so ignored accounts are counted as enabled.
- **Host Resources report (bug):** it matches hosts by exact name only. None of
  the 27 active VMs match, so host capacity never appears. The VMs view also
  matches by IP address and ignores capitalization, which finds 20.

## Scope

### Included

- **Workstation location:** show the location when all matching users share one,
  "Multiple" when they differ, and "-" when there is no user. Allow editing only
  when exactly one user matches. Apply this to the dashboard panel and the table.
- **Container host:** map the `host` field and group containers by it. Containers
  and daemons without a recorded host appear as unassigned.
- **CPU and RAM totals:** total recorded VM values only, and compare them with
  the host's recorded capacity. Label them as VM totals. Remove the unused
  resource default settings.
- **MFA report:** use three groups: "MFA enabled or ignored", "Not enabled"
  (recorded as 0) and "Not recorded". Reword the percentage to match.
- **Host Resources report:** match hosts by name, ignoring capitalization, or by
  IP address, using the same function as the VMs view.

### Excluded

- BTClientDataAPI changes.
- The External Info internal IP, covered by TASK-012.
- A location field on workstations, or separate MFA and ignore fields.
- A form for adding or editing containers, which CDMS does not have today.
- Matching users to workstations by Computer Name, the website lookup and the
  Guacamole export.

## Plan

1. Make the location, totals, MFA and Host Resources changes.
2. Once the API returns `host`, give the human the current containers so they can
   confirm each host. Save only confirmed values, through the API.
3. Replace the container and daemon host guesses with the recorded host.

Step 1 does not depend on the API. Step 3 must follow step 2, or every container
will appear as unassigned.

## Acceptance criteria

- [ ] A workstation whose users have different locations shows "Multiple", and
      that cell cannot be edited.
- [ ] A workstation with no user shows "-" as its location, even when it has a
      Grouping.
- [ ] Editing the location of a workstation with one user updates that user.
- [ ] A container with a recorded host appears under it. One without appears as
      unassigned, even when its IP address or subnet matches a host.
- [ ] Adding containers or daemons to a host does not change its CPU or RAM
      totals.
- [ ] An active email account with a blank MFA value appears only under "Not
      recorded".
- [ ] Host Resources shows recorded capacity for a VM whose host is entered as an
      IP address or with different capitalization.

## Validation requirements

`npm run lint`, `npx tsc --noEmit` and `npm test`, with unit tests for location,
host matching, totals and MFA grouping. Check each affected view in a browser.

## Risks and assumptions

- Some values shown today will become "-", "Multiple" or unassigned. That is the
  intended result.
- CPU and RAM totals will drop on hosts that run containers or daemons.
- Until CDMS has a container form, recorded hosts can only be changed through the
  API.

## Blocker

Container host only: `host` is not yet in the live API's `containers` columns
(checked 2026-12-30). Resolved by BTClientDataAPI TASK-005.

## Implementation handoff

Implemented 2026-12-30 by Claude Code. **Not ready to release: see Blocker.**

### Changes

- `src/lib/hosts.ts`: one host-matching and totals module, used by the VMs view and
  the Host Resources report.
- `src/lib/recorded-facts.ts`: workstation location and MFA grouping.
- `DataTable` columns can now decide per row whether a cell is editable.

### Validation

- Lint and type checks are clean. All 81 tests pass on Node 24.16. On Node 26, 13
  existing auth tests fail because `better-sqlite3` was built for another version.
- Headless Chromium against the BTClientDataAPI code at 72d23d1, on a synthetic
  database. A temporary proxy supplied the API credential, because CDMS does not
  send one yet. Nothing was written to the live API.
- Checked location display and editing, host grouping, totals, MFA groups and Host
  Resources.

### Assumptions and deviations

- A host entered by name on one record and by IP address on another is now one group.
- When only some of a workstation's users have a location, it shows "Multiple".
- The container change was built before hosts were confirmed (plan step 2). It must
  not be released until they are, or every container shows as unassigned.

## Review

Not reviewed.
