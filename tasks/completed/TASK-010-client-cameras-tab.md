# TASK-010: Client Cameras tab

Owner role: Implementer
Assigned agent: Claude Code
Proposed by: Patrick (request in chat)
Proposed date: 2026-12-30
Approved by: Patrick (direct request in chat)
Approved date: 2026-12-30
Related contracts: none
Related ADRs: none
Dependencies: `cameras_external` table in BTClientDataAPI (live)

## Desired outcome

A dashboard button opens a modal listing the selected client's cameras.

## Context

The `cameras` dataset mapping, `/api/data/cameras` route, and dashboard fetch
already existed and read `cameras_external`; nothing displayed the result.

## Scope

### Included

- "Cam" button between "Sites" and "Lic", opening a "Cameras" table.
- Search, sort, export, inline edit, add, and archive, as in the other tables.

### Excluded

- API, dataset mapping, and route changes.

## Acceptance criteria

- [ ] The modal shows only the selected client's active cameras.
- [ ] Add, edit, and archive persist after reload.

## Validation requirements

`npm run lint`, `npx tsc --noEmit`, and a browser check.

## Blocker

None.

## Implementation handoff

Implemented 2026-12-30 by Claude Code in `src/app/dashboard/page.tsx`;
`CHANGELOG.md` updated.

- `npx tsc --noEmit` and `npm run lint` clean.
- Live API (read-only): 14 rows, columns match the existing mapping, and rows
  carry the `id` that edit and archive need.
- Not validated: the modal in a browser, or any write to the live table.

## Review

Not reviewed.
