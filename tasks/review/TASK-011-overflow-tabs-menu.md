# TASK-011: Header tabs overflow into a More menu

Owner role: Implementer
Assigned agent: Claude Code
Proposed by: Patrick (request in chat)
Proposed date: 2026-12-30
Approved by: Patrick (approved in chat)
Approved date: 2026-12-30
Related contracts: none
Related ADRs: none
Dependencies: none

## Desired outcome

Header tabs that do not fit the window move into a "More" dropdown, least-used
first, and return when there is room.

## Scope

### Included

- Display order: Reports, Misc, Email, Users, Phones, Dev, VMs, Svc, WS, Sites,
  Lic, Cam. Tabs move into More from the right, so Cam goes first.
- Fit is based on measured free space, not fixed screen sizes.
- More lists full names and is hidden when every tab fits.
- Guac, Guac Export, and Attend always stay visible.
- On narrow windows the domain name truncates (full name on hover), the client
  picker narrows, and the client phone box is hidden below 1100px.

### Excluded

- Changes to the modals or their data.

## Acceptance criteria

- [ ] Tabs move into and out of More as the window is resized.
- [ ] Every tab opens the same view from the row and from More.

## Blocker

None.

## Implementation handoff

Implemented 2026-12-30 by Claude Code: `src/components/OverflowTabs.tsx`,
`src/lib/overflow-tabs.ts`, `tests/overflow-tabs.test.ts`, and the header in
`src/app/dashboard/page.tsx`. `CHANGELOG.md` updated.

- `npx tsc --noEmit` and `npm run lint` clean; the 4 new tests pass.
- `npm test`: 56 of 69 pass. The 13 failures are in the auth/session tests, the
  same count recorded in TASK-009; `better-sqlite3` is built for a different
  Node version.
- The dashboard page was rendered in headless Chromium with mock data from
  1920px to 900px: collapse order, More menu, Escape, and opening Cameras from
  the menu.
- Known limit: clean down to 960px; at 900px More overlaps the Clients button
  for a client showing both Guac buttons and a long domain name.
- Not validated: the running app with a real login and live data.

## Review

Not reviewed.
