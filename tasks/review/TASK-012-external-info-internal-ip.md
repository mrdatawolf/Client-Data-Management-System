# TASK-012: Store Internal IP on External Info records

Owner role: Implementer
Assigned agent: Claude Code
Proposed by: Patrick (bug report in chat)
Proposed date: 2026-12-30
Approved by: Patrick
Approved date: 2026-12-30
Related contracts: none
Related ADRs: none
Dependencies: BTClientDataAPI returns and accepts `internal_ip` on
`external_info` (separate work; name to be verified before approval)

## Desired outcome

Users can enter an Internal IP when adding a firewall/router. The value shown
and edited afterwards is the one saved on that record.

## Context

`external_info` has no internal IP column. `/api/data/external-info` fills
"Int IP Address" by guessing a Core item with the same client and location: a
device-type keyword match first, otherwise the first Core item there. A new
record therefore shows an internal IP only if its location has a Core item.

Editing "Int IP Address" writes to that guessed Core item, so it can overwrite
an unrelated device's IP.

Live data on 2026-12-30 (76 active rows): 14 keyword matches, 48 using the
first-item fallback, 14 with no match.

## Scope

### Included

- CDMS: map `internal_ip`, add an "Internal IP" field above "External IP" in the
  Add Firewall/Router form, and read and edit the saved value.
- CDMS: remove the Core lookup and the edit path that writes to Core.
- A list of the currently guessed values for the human to review. Only values
  the human confirms are copied to the new column. Each entry names the matched
  Core device.

### Excluded

- BTClientDataAPI changes.
- Any link between External Info and Core, and other inferred data in CDMS.
- Changes to Core records, including repair of any past overwrites.
- IP format validation.

## Plan

1. Verify the live API exposes `internal_ip`.
2. Produce the review list and copy confirmed values.
3. Update and deploy CDMS.

The API change must be live first: the API silently drops fields it does not recognize.

## Acceptance criteria

- [ ] A record saved with both IPs shows each in its own column after reload.
- [ ] A record saved with only an External IP shows a blank Internal IP, even
      when its location has Core items.
- [ ] Editing Internal IP changes only that External Info record.
- [ ] Editing a Core IP address does not change any External Info record.

## Validation requirements

`npm run lint`, `npx tsc --noEmit`, `npm test`, and a browser check of add and
edit.

## Risks and assumptions

- Internal IPs not confirmed during review will appear blank.
- A device listed in both places must have its IP updated in both.

## Blocker

`internal_ip` was not yet in the live API's `external_info` columns when checked
on 2026-12-30. Resolved by BTClientDataAPI TASK-008,
which is in review there and not yet live.

## Implementation handoff

Implemented 2026-12-30 by Claude Code. **Not ready to release: see Blocker.**

### Changes

- `internal_ip` maps to the existing `IntIP` name, so saved sorting still works.
- The Add Firewall/Router form has Internal IP above External IP.
- The Core lookup and the edit path that wrote to Core are removed.

### Validation

- Lint and type checks are clean. All 81 tests pass on Node 24.16. On Node 26, 13
  existing auth tests fail because `better-sqlite3` was built for another version.
- Headless Chromium against the BTClientDataAPI code at 72d23d1, on a synthetic
  database. A temporary proxy supplied the API credential, because CDMS does not
  send one yet. Nothing was written to the live API.
- The `internal_ip` column was added by hand to the test database. Adding both
  IPs, adding only an external IP, editing, and editing Core all behaved as the
  acceptance criteria describe.

### Remaining

- Review list: `data/internal-ip-review.csv` (76 rows, ignored by Git). Fill in the
  last column. BTClientDataAPI TASK-009 (proposed) imports the confirmed
  values into production. No values have been copied.
- Of the 14 keyword matches counted earlier, 6 matched only because Device Type is
  blank. Only 8 are real matches.

## Review

Not reviewed.
