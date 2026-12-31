/** TASK-009, TASK-014: vendor -> product -> license grouping. */
import test from "node:test";
import assert from "node:assert/strict";
import { groupLicenses, productKey, vendorKey } from "../src/lib/license-groups";
import { parseQuantity, prepareLicense } from "../src/lib/license-quantity";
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
  assert.deepEqual(groups.map((v) => [v.label, v.products.length]), [["Adobe", 1], ["Microsoft", 2]]);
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
  assert.equal(byNote[0].products[0].licenses.length, 1);
  assert.equal(groupLicenses(rows, "microsoft")[0].products[0].licenses.length, 2);
  assert.equal(groupLicenses(rows, "acrobat")[0].label, "Adobe");
  assert.equal(groupLicenses(rows, "bbbb")[0].products[0].licenses.length, 1);
  assert.deepEqual(groupLicenses(rows, "nothing"), []);
});

test("no licenses gives no groups", () => {
  assert.deepEqual(groupLicenses([]), []);
});

test("records with and without a license share a product and add up", () => {
  const [vendor] = groupLicenses([
    lic({ Quantity: 5 }),
    lic({ License: undefined, Quantity: 25 }),
    lic({ License: " ", Quantity: undefined }),
  ]);
  const [product] = vendor.products;
  assert.equal(product.licenses.length, 3);
  assert.equal(product.licenseCount, 1);
  assert.equal(product.quantity, 30);
});

test("quantity is null, not 0 or 1, when none is recorded", () => {
  assert.equal(groupLicenses([lic(), lic()])[0].products[0].quantity, null);
});

test("search covers quantity", () => {
  assert.equal(groupLicenses([lic({ Quantity: 25 }), lic({ Quantity: 7 })], "25")[0].products[0].licenses.length, 1);
});

test("quantity accepts whole numbers of 1 or more, or blank", () => {
  assert.equal(parseQuantity(" 25 "), 25);
  for (const blank of ["", "  ", null, undefined]) assert.equal(parseQuantity(blank), null);
  for (const bad of ["0", "-1", "2.5", "1e3", "ten", "5 users", 0]) assert.equal(parseQuantity(bad), undefined, String(bad));
});

test("saving requires a product and tidies blanks", () => {
  assert.deepEqual(
    prepareLicense({ Product: " Office ", License: " ", Quantity: "25", "Note 1": "x" }),
    { Product: "Office", License: null, Quantity: 25, "Note 1": "x" },
  );
  assert.deepEqual(prepareLicense({ Quantity: "" }), { Quantity: null });
  assert.deepEqual(prepareLicense({ "Note 1": "x" }), { "Note 1": "x" });
  assert.throws(() => prepareLicense({ Product: "  " }), /Product is required/);
  assert.throws(() => prepareLicense({ Quantity: "0" }), /whole number/);
});
