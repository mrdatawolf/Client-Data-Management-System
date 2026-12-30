import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { NextRequest } from "next/server";
import { POST as update } from "../src/app/api/data/update/route";
import { POST as company } from "../src/app/api/data/companies/route";
import { POST as misc } from "../src/app/api/data/misc/[client]/route";
import { DATASETS } from "../src/lib/data/silver-datasets";

const origin = "https://dashboard.example";
const request = (body: unknown, extra: Record<string, string> = {}) =>
  new NextRequest(origin + "/api/data/update", {
    method: "POST",
    headers: { origin, "X-BT-CSRF": "1", "Content-Type": "application/json", ...extra },
    body: JSON.stringify(body),
  });
const context = (client = "Test-A") => ({ params: Promise.resolve({ client }) });
const edit = { action: "updateCell", fileKey: "users", client: "Test-A", apiId: 7, columnKey: "Login", newValue: "001Å" };
const addCompany = { action: "add", rowData: { Abbrv: "NEW", "Company Name": "Synthetic" } };
const addMisc = { action: "addRow", rowData: { Notes: "001", "Notes 9": "last" } };

function fixture(t: import("node:test").TestContext) {
  const previous = process.env;
  process.env = { ...previous, CDMS_ORIGIN: origin, DATA_API_TOKEN: randomBytes(32).toString("hex"),
    DATA_API_BASE_URL: "https://127.0.0.1:7310" };
  t.after(() => { process.env = previous; });
  const calls: Array<{ path: string; method: string; values: Record<string, unknown> }> = [];
  t.mock.method(globalThis, "fetch", async (input: string, init: RequestInit) => {
    const url = new URL(input);
    const path = url.pathname;
    const table = path.split("/")[3];
    const method = init.method || "GET";
    const values = init.body ? JSON.parse(String(init.body)) : {};
    calls.push({ path, method, values });
    const row = { id: 7, client: "Test-A", abbrv: "Test-A", login: "initial", notes: "", ...values };
    if (method !== "GET") return Response.json({ row });
    return Response.json({
      table, columns: Object.keys(row), total: 1, rows: [row],
      limit: Number(url.searchParams.get("limit")), offset: 0,
    });
  });
  return calls;
}

test("every browser write needs the configured origin, CSRF header and JSON", async t => {
  const calls = fixture(t);
  const badHeaders: Record<string, string>[] = [
    { origin: "" }, { origin: "https://other.example" }, { origin: "null" },
    { "X-BT-CSRF": "" }, { "X-BT-CSRF": "1, 1" }, { "Content-Type": "text/plain" },
  ];
  for (const headers of badHeaders) {
    const req = (body: unknown) => request(body, headers);
    for (const result of [
      await update(req(edit)), await company(req(addCompany)), await misc(req(addMisc), context()),
    ]) assert.equal(result.status, headers["Content-Type"] ? 415 : 403);
  }
  delete process.env.CDMS_ORIGIN;
  assert.equal((await update(request(edit))).status, 403);
  assert.deepEqual(calls, []);
});

test("invalid, unsupported and nested fields fail before contacting the data API", async t => {
  const calls = fixture(t);
  for (const body of [
    null, [], {}, { ...edit, action: "other" }, { ...edit, apiId: 0 },
    { ...edit, apiId: 2 ** 53 }, { ...edit, client: "../x" }, { ...edit, fileKey: "constructor" },
    { ...edit, columnKey: "Inactive" }, { ...edit, columnKey: "Client" },
    { ...edit, newValue: {} }, { ...edit, newValue: undefined },
    { ...edit, action: "updateRow", updates: { Login: "ok", bad: "bad" } },
    { action: "addRow", fileKey: "users", rowData: { Client: "", Login: "ok" } },
  ]) assert.equal((await update(request(body))).status, 400);
  for (const fileKey of ["vms", "companies", "miscRows", "containers", "daemons", "domains", "guacamoleHosts", "phoneNumbers"]) {
    assert.equal((await update(request({ ...edit, fileKey }))).status, 403);
    assert.equal((await update(request({ ...edit, action: "setInactive", fileKey }))).status, 403);
  }
  assert.equal((await company(request({ ...addCompany, rowData: { Abbrv: "A", bad: 1 } }))).status, 400);
  assert.equal((await misc(request(addMisc), context("bad/path"))).status, 400);
  assert.equal((await misc(request({ ...addMisc, rowData: { Client: "Other" } }), context())).status, 400);
  assert.deepEqual(calls, []);
});

test("mapped adds, edits and archives preserve ID, client and server-controlled method", async t => {
  const calls = fixture(t);
  for (const [fileKey, definition] of Object.entries(DATASETS)) {
    if (["companies", "miscRows", "containers", "daemons", "domains", "guacamoleHosts", "phoneNumbers"].includes(fileKey)) continue;
    const field = Object.values(definition.fields).find(value => !["Client", "client", "Inactive"].includes(value))!;
    const rowData = { [definition.fields.client]: "Test-A", [field]: "001Å" };
    const path = "/api/data/" + definition.table;
    assert.equal((await update(request({ action: "addRow", fileKey, rowData }))).status, 200);
    assert.equal(calls.at(-1)?.path, path);
    assert.equal(calls.at(-1)?.method, "POST");
    assert.equal(calls.at(-1)?.values.client, "Test-A");
    if (fileKey === "vms") continue;
    const result = await update(request({ ...edit, fileKey, columnKey: field }));
    assert.equal(result.status, 200);
    assert.equal((await result.json()).row[field], "001Å");
    assert.equal(calls.at(-1)?.path, path + "/7");
    assert.equal(calls.at(-1)?.method, "PATCH");
    assert.equal((await update(request({ ...edit, fileKey, action: "setInactive" }))).status, 200);
    assert.equal(calls.at(-1)?.method, "DELETE");
  }
  const wrong = await update(request({ ...edit, client: "Other" }));
  assert.equal(wrong.status, 404);
  assert.equal(calls.at(-1)?.method, "GET");
});

test("companies reject duplicates and misc rows stay scoped to the selected client", async t => {
  const calls = fixture(t);
  assert.equal((await company(request({ action: "add", rowData: { Abbrv: "TEST-A", "Company Name": "Test" } }))).status, 409);
  assert.equal((await company(request(addCompany))).status, 200);
  assert.equal(calls.at(-1)?.path, "/api/data/companies");
  const rowData = { Abbrv: "Test-A", "Company Name": "Edited" };
  assert.equal((await company(request({ action: "update", rowData, apiId: 7 }))).status, 200);
  assert.equal(calls.at(-1)?.method, "PATCH");
  assert.equal((await misc(request(addMisc), context())).status, 200);
  assert.deepEqual(calls.at(-1)?.values, { client: "Test-A", notes: "001", notes_9: "last" });
  const note = { action: "updateCell", apiId: 7, columnKey: "Notes 1", newValue: "004" };
  assert.equal((await misc(request(note), context())).status, 200);
  assert.equal(calls.at(-1)?.method, "PATCH");
  const remove = request({ action: "deleteRow", apiId: 7 });
  assert.equal((await misc(remove, context())).status, 200);
  assert.equal(calls.at(-1)?.method, "DELETE");
});

test("ordinary client names do not inherit phone export filename restrictions", async t => {
  const calls = fixture(t);
  for (const code of ["AC.ME", "A & B"]) {
    assert.equal((await misc(request(addMisc), context(code))).status, 200);
    assert.equal(calls.at(-1)?.values.client, code);
  }
  for (const code of [".", "..", "a/b", "  ", "bad\nline", "a\\b"]) {
    assert.equal((await misc(request(addMisc), context(code))).status, 400);
  }
});
