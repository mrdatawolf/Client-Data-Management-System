import assert from "node:assert/strict";
import test from "node:test";
import { loadDashboard, loadPhones, postChange, loadClients, loadLicenses } from "../src/lib/dashboard-data";

const signal = new AbortController().signal;

test("phones distinguish missing, empty, populated and failed loads", async t => {
  const answers = [
    Response.json({ available: false }),
    Response.json({ available: true, users: [], callQueues: [] }),
    Response.json({ available: true, users: [{ Extension: "001" }], callQueues: [{ "Mailbox ID": "007" }] }),
    Response.json({ available: true, users: [] }),
    Response.json({ error: "private" }, { status: 503 }),
  ];
  t.mock.method(globalThis, "fetch", async (url: string, options: RequestInit) => {
    assert.equal(url, "/api/data/phone-list?client=Ab_2");
    assert.equal(options.cache, "no-store");
    return answers.shift();
  });
  assert.equal((await loadPhones("Ab_2", signal)).available, false);
  assert.deepEqual(await loadPhones("Ab_2", signal), { available: true, users: [], callQueues: [] });
  const data = await loadPhones("Ab_2", signal);
  assert.equal(data.users[0].Extension, "001");
  assert.equal(data.callQueues[0]["Mailbox ID"], "007");
  await assert.rejects(loadPhones("Ab_2", signal));
  await assert.rejects(loadPhones("Ab_2", signal), /Unable to load/);
});

test("late phone response cannot publish rows after a client switch", async t => {
  const original = new AbortController();
  const delayed = Promise.withResolvers<Response>();
  t.mock.method(globalThis, "fetch", async (url: string) => {
    if (url.endsWith("=A")) return delayed.promise;
    return Response.json({ available: false });
  });
  const first = loadPhones("A", original.signal);
  original.abort();
  assert.equal((await loadPhones("B", signal)).available, false);
  delayed.resolve(Response.json({ available: true, users: [{ Name: "old" }], callQueues: [] }));
  await assert.rejects(first, { name: "AbortError" });
});

test("dashboard, phone and license failures are independent and never mean empty", async t => {
  let broken = "phone-list";
  t.mock.method(globalThis, "fetch", async (url: string) => {
    if (url.startsWith("/api/data/" + broken)) return Response.json({ error: "secret" }, { status: 502 });
    if (url.includes("admin-credentials")) {
      return Response.json({ adminEmails: [], voipLogins: [], cloudflareAdmins: [], acronisBackups: [] });
    }
    return Response.json({ data: [{ Client: "Ab" }] });
  });
  await assert.rejects(loadPhones("Ab", signal));
  assert.equal((await loadDashboard("Ab", signal)).coreInfra[0].Client, "Ab");
  broken = "licenses";
  await assert.rejects(loadLicenses("Ab", signal));
  assert.equal((await loadDashboard("Ab", signal)).phoneNumbers[0].Client, "Ab");
  broken = "core";
  await assert.rejects(loadDashboard("Ab", signal));
  broken = "clients";
  await assert.rejects(loadClients());
});

test("each mutation is same-origin, CSRF protected and needs positive acknowledgement", async t => {
  let result = Response.json({ success: true });
  const paths: string[] = [];
  t.mock.method(globalThis, "fetch", async (path: string, init: RequestInit) => {
    paths.push(path);
    assert.equal(init.method, "POST");
    assert.equal(init.redirect, "error");
    const headers = new Headers(init.headers);
    assert.equal(headers.get("X-BT-CSRF"), "1");
    assert.equal(headers.has("Authorization"), false);
    return result.clone();
  });
  for (const route of ["update", "companies", "misc/ABC"] as const) await postChange(route, {});
  assert.deepEqual(paths, ["/api/data/update", "/api/data/companies", "/api/data/misc/ABC"]);
  result = Response.json({ success: true, error: "private" }, { status: 502 });
  await assert.rejects(postChange("update", {}), /Unable to save/);
  result = Response.json({ success: false });
  await assert.rejects(postChange("update", {}), /Unable to save/);
});
