import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { NextRequest } from "next/server";
import Module from "node:module";

// "server-only" is resolved by Next's bundler; outside it, stand in an empty module.
const loader = Module as unknown as { _load: (request: string, ...rest: unknown[]) => unknown };
const originalLoad = loader._load;
loader._load = function (request, ...rest) {
  return request === "server-only" ? {} : originalLoad.call(this, request, ...rest);
};
const { GET } = require("../src/app/api/data/phone-list/route") as typeof import("../src/app/api/data/phone-list/route");
loader._load = originalLoad;

function get(query: string) {
  return GET(new NextRequest("https://cdms.example.org/api/data/phone-list" + query));
}

const origin = "https://127.0.0.1:7310";
const user = {
  Name: "Test Example", Extension: "001", "Direct Number (DID)": "+00123",
  "Mobile Phone": "", Email: "", Department: "", "Job Title": "", Site: "", Status: "Active",
};

function setup(t: TestContext, respond: () => Response) {
  const env = { ...process.env };
  const token = randomBytes(32).toString("hex");
  t.after(() => { process.env = env; });
  Object.assign(process.env, { DATA_API_BASE_URL: origin, DATA_API_TOKEN: token });
  delete process.env.PHONE_LIST;
  const requests: Request[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, options: RequestInit) => {
    requests.push(new Request(url, options));
    return respond();
  });
  return { requests, token };
}

test("phone requests require exactly one valid client before any API call", async t => {
  const { requests } = setup(t, () => Response.json({}));
  for (const query of ["", "?client=", "?client=../x", "?client=X&client=Y", "?client=A%20B"]) {
    const res = await get(query);
    assert.equal(res.status, 400);
    assert.deepEqual(await res.json(), { error: ["", "?client="].includes(query)
      ? "Client parameter required" : "Invalid client" });
  }
  assert.equal(requests.length, 0);
});

test("signed phone reads preserve missing and empty lists, row order and leading zeros", async t => {
  let payload: unknown;
  const { requests, token } = setup(t, () => Response.json(payload));
  for (const body of [
    { available: false }, { available: true, users: [], callQueues: [] },
    { available: true, users: [user, { ...user, Name: "Second" }], callQueues: [{ "Custom header": "010" }] },
  ]) {
    payload = body;
    const res = await get("?client=Ab_c-2&ignore=1");
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("cache-control"), "no-store");
    assert.deepEqual(await res.json(), body);
    const req = requests.at(-1)!;
    assert.equal(req.url, origin + "/api/data/phone-list?client=Ab_c-2");
    assert.equal(req.headers.get("authorization"), "Bearer " + token);
    assert.equal(req.redirect, "error");
  }
});

test("malformed phone records cannot masquerade as a missing list", async t => {
  let payload: unknown;
  setup(t, () => Response.json(payload));
  for (const invalid of [null, {}, { available: false, users: [user] },
    { available: true, users: [{}], callQueues: [] },
    { available: true, users: [], callQueues: [{}] },
    { available: true, users: [user] }, { available: true, users: [null], callQueues: [] },
    { available: true, users: [{ ...user, Extension: 1 }], callQueues: [] },
    { available: true, users: [], callQueues: [false] }]) {
    payload = invalid;
    assert.equal((await get("?client=B")).status, 503);
  }
});

test("phone service denials and throttling stay private and never trigger an anonymous retry", async t => {
  const detail = randomBytes(32).toString("hex");
  let status = 401;
  const { requests } = setup(t, () => Response.json({ error: detail }, { status }));
  for (status of [401, 403, 429, 500]) {
    const res = await get("?client=C");
    assert.equal(res.status, 503);
    assert.equal(res.headers.get("cache-control"), "no-store");
    assert.deepEqual(await res.json(), { error: "Phone data service unavailable" });
  }
  assert.equal(requests.length, 4);
});
