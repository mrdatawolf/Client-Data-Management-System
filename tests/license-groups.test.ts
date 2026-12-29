/** TASK-009: vendor -> product -> license grouping. */
import test from "node:test";
import assert from "node:assert/strict";
import { groupLicenses, productKey, vendorKey } from "../src/lib/license-groups";
import type { License } from "../src/types/data";

const lic = (overrides: Partial<License> = {}): License => ({
  Client: "DEMO",
  Vendor: "Microsoft",
  Product: "Office",
  License: "AAAA-1111",
  ...overrides,
});

test("groups by vendor then product with counts, sorted alphabetically", () => {
  const groups = groupLicenses([
    lic({ Product: "Windows Server" }),
    lic(),
    lic({ License: "BBBB-2222" }),
    lic({ Vendor: "Adobe", Product: "Acrobat" }),
  ]);
  assert.deepEqual(groups.map((v) => [v.label, v.count]), [["Adobe", 1], ["Microsoft", 3]]);
  assert.deepEqual(
    groups[1].products.map((p) => [p.label, p.licenses.length]),
    [["Office", 2], ["Windows Server", 1]],
  );
});

test("numbered products sort naturally", () => {
  const [vendor] = groupLicenses([lic({ Product: "V10" }), lic({ Product: "V9" })]);
  assert.deepEqual(vendor.products.map((p) => p.label), ["V9", "V10"]);
});

test("grouping ignores case and surrounding spaces", () => {
  const groups = groupLicenses([lic(), lic({ Vendor: " microsoft ", Product: "OFFICE" })]);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].label, "Microsoft");
  assert.equal(groups[0].products.length, 1);
  assert.equal(groups[0].products[0].licenses.length, 2);
});

test("identical licenses are all kept", () => {
  assert.equal(groupLicenses([lic(), lic()])[0].products[0].licenses.length, 2);
});

test("blank vendor and product stay visible, last", () => {
  const groups = groupLicenses([
    lic({ Vendor: undefined, Product: "Zebra" }),
    lic({ Vendor: "  ", Product: "" }),
    lic(),
  ]);
  assert.deepEqual(groups.map((v) => v.label), ["Microsoft", "No vendor"]);
  assert.deepEqual(groups[1].products.map((p) => p.label), ["Zebra", "No product"]);
  assert.equal(groups[1].vendor, "");
});

test("the same product under two vendors has distinct keys", () => {
  const groups = groupLicenses([lic(), lic({ Vendor: "Adobe" })]);
  assert.notEqual(groups[0].products[0].key, groups[1].products[0].key);
  assert.equal(groups[1].key, vendorKey("MICROSOFT"));
  assert.equal(groups[1].products[0].key, productKey("microsoft", " Office"));
});

test("search covers every field and drops non-matching licenses and groups", () => {
  const rows = [
    lic({ "Note 3": "Front desk PC" }),
    lic({ License: "BBBB-2222" }),
    lic({ Vendor: "Adobe", Product: "Acrobat", "Note 1": "renewal" }),
  ];
  const byNote = groupLicenses(rows, " front DESK ");
  assert.equal(byNote.length, 1);
  assert.equal(byNote[0].count, 1);
  assert.equal(groupLicenses(rows, "microsoft")[0].count, 2);
  assert.equal(groupLicenses(rows, "acrobat")[0].label, "Adobe");
  assert.equal(groupLicenses(rows, "bbbb")[0].count, 1);
  assert.deepEqual(groupLicenses(rows, "nothing"), []);
});

test("no licenses gives no groups", () => {
  assert.deepEqual(groupLicenses([]), []);
});
