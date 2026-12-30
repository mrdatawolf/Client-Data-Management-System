# TASK-014: License quantity and products without a license

Owner role: Implementer
Assigned agent: Claude Code
Proposed by: Patrick (request in chat)
Proposed date: 2026-12-30
Approved by: Patrick
Approved date: 2026-12-30
Related contracts: none
Related ADRs: none
Dependencies: BTClientDataAPI TASK-007 (`quantity` on `licenses`, and the table
reset)

## Desired outcome

Staff can record a product a client owns, with a quantity, whether or not it has
a license key. The Licenses tab shows the quantity in both cases.

## Context

TASK-009 made License required and Product optional, and had no quantity. The
updated `Licenses.xlsx` has these columns: Client, Vendor, Product, License,
Quantity, Note 1, Note 2, Note 3.

The live table had 9 rows on 2026-12-30 (5 SLI, 4 NFL). All have a blank Product,
the product name in License, and a quantity in Note 1. BTClientDataAPI TASK-007
clears them.

## Scope

### Included

- **Data mapping:** map `quantity` to "Quantity" in the dataset, the `License`
  type and the licenses route documentation.
- **Add form:** the fields are Client, Vendor, Product (required), License
  (optional), Quantity (optional), Note 1, Note 2, Note 3.
- **Quantity values:** a whole number of 1 or more, or blank. A blank is saved as
  blank, not 0 or 1. The same rule applies when editing.
- **Product values:** an edit cannot blank out Product.
- **Product table:** the columns are License, Quantity, Note 1, Note 2, Note 3,
  Vendor, Product. A record without a license appears in the same table under
  its product, with "-" for License. It can be edited and archived like any other.
- **Headers:** a product header shows its total recorded quantity ("Qty 25") and
  its number of licenses ("2 licenses"), so the quantity is visible without
  opening it. Each part is left out when there is nothing to show. A vendor
  header shows its number of products.
- **Search:** also covers Quantity.
- **Wording:** update labels and messages that assume every record has a license.
- Update `CHANGELOG.md`, `DATA_DICTIONARY.md` and `tests/license-groups.test.ts`.

### Excluded

- BTClientDataAPI changes, including the table reset.
- Importing `Licenses.xlsx`, or re-entering the cleared rows.
- Changes to how `DataTable` or `AddRecordModal` behave for other datasets.

## Plan

1. Add the mapping and type.
2. Update grouping and totals in `src/lib/license-groups.ts`, with tests.
3. Update `src/components/LicensesView.tsx` and the add form in
   `src/app/dashboard/page.tsx`.
4. Once the API change is live, check against it and release.

`AddRecordModal` turns a cleared number field into 0, so Quantity needs
handling that keeps it blank.

## Acceptance criteria

- [ ] A record with a product and quantity but no license saves. After reload it
      appears under its product with its quantity.
- [ ] A record without a product cannot be saved, and an edit cannot blank it.
- [ ] A record with a license shows Quantity immediately before Note 1.
- [ ] A product header shows the sum of recorded quantities, and no quantity when
      none is recorded.
- [ ] Records with and without a license can sit under the same product.
- [ ] A blank or cleared quantity stays blank after reload. Zero, negative,
      decimal and text values are rejected with a message.
- [ ] Add, edit, archive, search and moving a record to another vendor or product
      still work.

## Validation requirements

`npm run lint`, `npx tsc --noEmit` and `npm test`, with unit tests for quantity
totals and records without a license. Check add, edit, archive and search in a
browser, in light and dark themes.

## Risks and assumptions

- The API must be live first. It silently drops fields it does not recognize, so
  quantities entered before then would be lost.
- Quantity is optional because existing workbook rows have a license and no
  quantity.
- The API does not enforce the Product and Quantity rules. Only CDMS does.

## Blocker

`quantity` is not yet in the live API's `licenses` columns (checked 2026-12-30).
Resolved by BTClientDataAPI TASK-007.

## Implementation handoff

Implemented 2026-12-30 by Claude Code. **Not ready to release: see Blocker.**

### Changes

- `src/lib/license-quantity.ts`: the Product and Quantity rules, shared by the add
  form and inline editing.
- `src/lib/license-groups.ts`, `src/components/LicensesView.tsx` and the add form:
  quantity, totals and records without a license.

### Validation

- Lint and type checks are clean. All 81 tests pass on Node 24.16. On Node 26, 13
  existing auth tests fail because `better-sqlite3` was built for another version.
- Headless Chromium against the BTClientDataAPI code at 72d23d1, on a synthetic
  database. A temporary proxy supplied the API credential, because CDMS does not
  send one yet. Nothing was written to the live API.
- Checked add, rejected values, inline edit, clearing quantity, moving a record,
  search, archive, and light and dark themes.

### Assumptions

- During a search, header totals cover the matching records only.

## Review

Not reviewed.
