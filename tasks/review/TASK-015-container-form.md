# TASK-015: Add and edit containers

Owner role: Implementer
Assigned agent: Claude Code
Proposed by: Patrick (request in chat)
Proposed date: 2026-12-30
Approved by: Patrick
Approved date: 2026-12-30
Related contracts: BTClientDataAPI CONTRACT-006 (write access)
Related ADRs: none
Dependencies: TASK-013; BTClientDataAPI TASK-005 (`host` on `containers`), live

## Desired outcome

Staff can add a container and edit an existing one in CDMS, including the host it
runs on.

## Context

TASK-013 groups containers by their recorded host and shows the rest as unassigned.
CDMS has no way to record that host: the VMs view shows containers as read-only cards,
and its "+ Add New" button adds only VMs. With 6 active containers, a form is simpler
than an import.

## Scope

### Included

- An "Edit" button on each container card, opening a form with that container's saved
  values.
- An "+ Add Container" button beside "+ Add New", which is renamed "+ Add VM".
- One form for both, using `AddRecordModal`: Client (fixed), Name (required), Host, IP
  Address, Port, Daemon, Grouping, Startup Notes.
- Host is free text with a hint: "Name or IP address of the host in Core". A host that
  is not in Core can be saved and gets its own group, as TASK-013 already does.
- Port is a whole number from 1 to 65535, or blank. A blank is saved as blank, not 0.
- Editing sends only the fields that changed, using the record's ID.
- Update `CHANGELOG.md`.

### Excluded

- Suggesting, guessing or prefilling a host.
- Archiving containers, and editing VMs or daemons.
- BTClientDataAPI changes, other than the write access noted under Risks.
- Changes to how `AddRecordModal` behaves for other forms.

## Plan

1. Add the form and its value checks, with unit tests.
2. Add the buttons to `src/components/HostGroupedView.tsx` and connect them in
   `src/app/dashboard/page.tsx`.
3. Release together with TASK-013. Right after release, the owner enters the host of
   each active container.

Step 3 replaces TASK-013's plan of saving confirmed hosts through the API before
release. Containers show as unassigned until their hosts are entered.

## Acceptance criteria

- [ ] Saving a host on an unassigned container moves it under that host, and it is
      still there after reload.
- [ ] Clearing the host returns the container to unassigned.
- [ ] The edit form opens with the saved values. Saving changes only the edited fields
      of that container, even when another container has the same name.
- [ ] A new container appears for the selected client after reload.
- [ ] A container cannot be saved without a name.
- [ ] A blank or cleared port stays blank. Zero, decimals, text and values over 65535
      are rejected with a message.
- [ ] Adding a VM still works.

## Validation requirements

`npm run lint`, `npx tsc --noEmit` and `npm test`. Check add, edit and clear in a
browser, in light and dark themes, against an API that has the `host` column.

## Risks and assumptions

- The new API blocks writes unless they are allowed for each table. Its
  `CDMS_WRITE_GRANTS` setting needs `POST:containers` and `PATCH:containers`.
- An older API silently drops `host` when other fields are saved with it, so this must
  not be released before the API.

## Blocker

None for building. Release waits for the new API to be live and for CDMS to sign in to
it, which still needs its own task.

## Implementation handoff

Implemented 2026-12-30 by Claude Code. **Release together with TASK-013 and TASK-016.**

### Changes

- `src/lib/container-form.ts`: value checks, and which fields to send.
- `HostGroupedView`: Edit on container cards, "+ Add Container" and "+ Add VM".
- `AddRecordModal`: optional help text under a field. Other forms are unchanged.

### Validation

- Lint and type checks are clean. All 97 tests pass on Node 24.16.
- A production build started with `start.sh`, using a real fallback-admin login and the
  BTClientDataAPI code at e21a790 over HTTPS with a test certificate, on a synthetic
  database.
- Checked add, edit, moving to a host, clearing the host, rejected ports, required name,
  blank port, adding a VM, and light and dark themes.

### Notes

- A container moved to a collapsed host group is not visible until the group is opened.
- After release, the owner enters the host of each of the 6 active containers.

## Review

Not reviewed.
