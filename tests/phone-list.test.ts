import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { NextRequest } from "next/server";
import { GET } from "../src/app/api/data/phone-list/route";

function get(query: string) {
  return GET(new NextRequest("https://cdms.example.org/api/data/phone-list" + query));
}

test("phone route validates one client, uses the protected service and preserves text", async t => {
  const env = { ...process.env };
  const token = randomBytes(32).toString("hex");
  const origin = "https://127.0.0.1:7310";
  const original = global.fetch;
  t.after(() => { global.fetch = original; process.env = env; });
  Object.assign(process.env, { DATA_API_BASE_URL: origin, DATA_API_TOKEN: token,
    CDMS_ORIGIN: "https://cdms.example.org" });
  delete process.env.PHONE_LIST;
  const requests: Request[] = [];
  let payload: unknown;
  global.fetch = async (url, options) => {
    requests.push(new Request(url, options));
    return Response.json(payload);
  };

  for (const query of ["", "?client=", "?client=../x", "?client=X&client=Y", "?client=A%20B"]) {
    const res = await get(query);
    assert.equal(res.status, 400);
    assert.deepEqual(await res.json(), { error: ["", "?client="].includes(query)
      ? "Client parameter required" : "Invalid client" });
  }
  assert.equal(requests.length, 0);

  const user = { Name: "Test Example", Extension: "001", "Direct Number (DID)": "+00123",
    "Mobile Phone": "", Email: "", Department: "", "Job Title": "", Site: "", Status: "Active" };
  for (const body of [
    { available: false }, { available: true, users: [], callQueues: [] },
    { available: true, users: [user, {...user, Name: "Second"}], callQueues: [{ "Custom header": "010" }] },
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

  for (const invalid of [null, {}, { available: false, users: [user] },
    { available: true, users: [user] }, { available: true, users: [null], callQueues: [] },
    { available: true, users: [{ Extension: 1 }], callQueues: [] },
    { available: true, users: [], callQueues: [false] }]) {
    payload = invalid;
    assert.equal((await get("?client=B")).status, 503);
  }
  global.fetch = async () => Response.json({error: token}, {status: 403});
  const res = await get("?client=C");
  assert.equal(res.status, 503);
  assert.ok(!(await res.text()).includes(token));
});
