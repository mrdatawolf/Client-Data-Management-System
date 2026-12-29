# TASK-009: Client Licenses tab (frontend)

Owner role: Implementer
Assigned agent: Claude Code
Proposed by: Patrick (request in chat)
Proposed date: 2026-12-29
Approved by: Patrick
Approved date: 2026-12-29
Related contracts: none
Related ADRs: none
Dependencies: `licenses` data path in BTClientDataAPI (in progress there)

## Desired outcome

For the selected client, a Licenses button opens a modal showing that client's
licenses as a nested accordion: Vendor, then Product, then each license with its
notes. Licenses can be added, edited, and archived there like other records.

## Context

- CDMS reads and writes every dataset through BTClientDataAPI; it does not read
  dataset workbooks (TASK-001).
- Patrick confirmed on 2026-12-29 that the API table is being added separately
  and that any `Licenses.xlsx` import is decided on the API side.
- `HostGroupedView` provides the accordion look. `DataTable` already provides
  inline editing, copy buttons, and archive, so it is reused for the license
  rows rather than rebuilt.

## Expected API shape

Confirm against the API when it is ready. Only the dataset mapping in step 1
should need to change if names differ.

| API column | UI field |
| --- | --- |
| `client` | Client |
| `vendor` | Vendor |
| `product` | Product |
| `license` | License |
| `note_1`, `note_2`, `note_3` | Note 1, Note 2, Note 3 |
| `inactive` | Inactive |

Table name `licenses`, using the standard `/api/data/{table}` list, create,
update, and archive endpoints with the `client` filter.

## Scope

### Included

- "Lic" button beside "Sites", opening a "Licenses" modal.
- Nested accordion:
  - Vendor and product rows start collapsed and show license counts.
  - Vendors and products sort alphabetically. Grouping ignores case and
    surrounding spaces. Blanks appear last as "No vendor" / "No product".
  - An open product shows a table: License, Note 1, Note 2, Note 3, Vendor,
    Product. Vendor and Product are included so a misfiled license can be
    corrected; it then moves to its new group.
  - Search covers all fields and opens matching groups. Clearing it restores
    the previous expanded state.
  - Expand All / Collapse All.
  - Headers are real buttons with `aria-expanded`, usable by keyboard.
- "+ Add New" (Client prefilled), plus "+ Add" on a product that also prefills
  Vendor and Product. License is required; other fields are optional.
- Empty state, and a separate error message when licenses fail to load.

### Excluded

- API table, workbook import, and any conversion or lock operation.
- Expiration dates, seat counts, CSV export, and cross-client reports.
- Changes to `DataTable` or `AddRecordModal` behavior.

## Plan

1. `src/lib/data/silver-datasets.ts`: add the `licenses` key, alias, and
   definition. This also covers the shared update route and health check.
2. `src/types/data.ts`: add a `License` type.
3. `src/app/api/data/licenses/route.ts`: `GET ?client=`, following the websites
   route, with a `@swagger` annotation.
4. `src/lib/license-groups.ts` and `tests/license-groups.test.ts`: pure function
   for grouping, sorting, counts, blanks, and search.
5. `src/components/LicensesView.tsx`: accordion and controls, with a `DataTable`
   (search, export, filters, and pagination off) inside each open product.
6. `src/app/dashboard/page.tsx`: state, fetch, reset on client change, button,
   modal, and add form; reuse `handleCellEdit`, `handleAddRecord`, and
   `handleInactivate`. Handle the licenses fetch failure on its own so it cannot
   blank the other datasets.
7. Update `CHANGELOG.md`, `DATA_DICTIONARY.md`, and the dataset count in
   `docs/ARCHITECTURE.md`.

Steps 1-7 can be built and unit-tested before the API is ready. Browser
validation and release wait for it: until then the modal shows its error
message and `/api/health` reports the licenses source as failing.

## Acceptance criteria

- [ ] The modal shows only the selected client's active licenses, grouped by
      vendor, then product.
- [ ] Expanding a vendor shows its products; expanding a product shows its
      licenses and notes.
- [ ] Multiple licenses for one product each appear, including identical ones.
- [ ] Add, edit, and archive persist after reload, and expanded groups stay
      expanded after the refresh.
- [ ] Changing a license's vendor or product moves it to the correct group.
- [ ] Search finds licenses inside collapsed groups.
- [ ] Rows with no vendor or product remain visible.
- [ ] A licenses failure shows an error and does not blank other client data.
- [ ] Switching clients never shows the previous client's expanded state.

## Validation requirements

`npm run lint`, `npx tsc --noEmit`, `npm test`. Once the API is ready:
`/api/health` reports licenses ok, and a browser check of view, add, edit,
archive, search, keyboard use, and light/dark themes.

## Risks and assumptions

- License values are shown unmasked with a copy button. Masking is a one-line
  column change (`type: 'password'`) if preferred.
- Do not release this before the API data path is deployed.

## Blocker

None. The BTClientDataAPI `licenses` data path is live as of 2026-12-29.

## Implementation handoff

Implemented 2026-12-29 by Claude Code.

- `src/lib/data/silver-datasets.ts`, `src/types/data.ts`: `licenses` dataset and
  `License` type.
- `src/app/api/data/licenses/route.ts`: `GET ?client=`.
- `src/lib/license-groups.ts` + `tests/license-groups.test.ts`: grouping,
  sorting, blanks, and search (8 tests).
- `src/components/LicensesView.tsx`: nested accordion around `DataTable`.
- `src/app/dashboard/page.tsx`: "Lic" button, modal, add form, and a licenses
  fetch independent of the other datasets, stored per client.
- `CHANGELOG.md`, `DATA_DICTIONARY.md`, `docs/ARCHITECTURE.md` updated.

Validation:

- `npx tsc --noEmit` and `npm run lint` clean.
- `npm test`: 52 of 65 pass. The same 13 tests failed before this change:
  `better-sqlite3` was built for a different Node version than the one running.
- Headless Chromium against a temporary mock data API with invented rows: view,
  search, add, edit, move between vendors, archive, reload, keyboard toggle,
  client switch, API failure, and light/dark themes.
- Live BTClientDataAPI (2026-12-29, read-only): columns match the mapping; the
  route and modal load without error. The table was empty, so the modal showed
  its empty state.
- BTClientDataAPI code (330f60b) run locally on a throwaway demo database: add,
  edit (license, note, vendor), and archive through the UI, confirmed in the
  database with all other license rows unchanged.
- Not validated: a write to the live table. The API has no hard delete, so a
  test row would remain there as an archived record.

Correction to the plan: `/api/health` only checks that the API responds; it does
not check individual tables. It will not report a missing `licenses` table, so
confirm the release with `GET /api/data/licenses?client=<abbr>` instead.

## Review

Not reviewed.
