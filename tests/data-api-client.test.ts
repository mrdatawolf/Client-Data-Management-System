/** TASK-016: the data API client signs in, and never exposes or misdirects the token. */
import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import Module from "node:module";

// "server-only" is resolved by Next's bundler; outside it, stand in an empty module.
const loader = Module as unknown as { _load: (request: string, ...rest: unknown[]) => unknown };
const originalLoad = loader._load;
loader._load = function (request, ...rest) {
  return request === "server-only" ? {} : originalLoad.call(this, request, ...rest);
};
const client = require("../src/lib/data/api-client") as typeof import("../src/lib/data/api-client");

const TOKEN = "ab".repeat(32);
const KEYS = ["DATA_API_TOKEN", "DATA_API_BASE_URL", "NODE_TLS_REJECT_UNAUTHORIZED"];

function setup(t: TestContext, env: Record<string, string | undefined>, respond: (url: string) => Response) {
  const saved = KEYS.map((key) => process.env[key]);
  t.after(() => KEYS.forEach((key, i) => {
    if (saved[i] === undefined) delete process.env[key]; else process.env[key] = saved[i];
  }));
  for (const key of KEYS) delete process.env[key];
  Object.assign(process.env, { DATA_API_BASE_URL: "https://127.0.0.1:7310", DATA_API_TOKEN: TOKEN });
  for (const [key, value] of Object.entries(env)) {
    if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
  const calls: { url: string; init: RequestInit }[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return respond(url);
  });
  return calls;
}

const page = () => Response.json({ rows: [], total: 0 });
const authorization = (init: RequestInit) => new Headers(init.headers).get("authorization");

test("data requests carry the token and refuse redirects", async (t) => {
  const calls = setup(t, {}, page);
  await client.listSilverRows("core", { client: "AA" });
  assert.equal(calls.length, 1);
  assert.equal(authorization(calls[0].init), `Bearer ${TOKEN}`);
  assert.equal(calls[0].init.redirect, "error");
});

for (const [name, env] of Object.entries({
  "a missing token": { DATA_API_TOKEN: undefined },
  "a malformed token": { DATA_API_TOKEN: "secret-value" },
  "a plain HTTP address": { DATA_API_BASE_URL: "http://127.0.0.1:7310" },
  "disabled certificate checks": { NODE_TLS_REJECT_UNAUTHORIZED: "0" },
})) {
  test(`${name} stops the request before anything is sent`, async (t) => {
    const calls = setup(t, env, page);
    await assert.rejects(client.listSilverRows("core"), (error: Error) => {
      assert.doesNotMatch(error.message, new RegExp(`${TOKEN}|secret-value`));
      return true;
    });
    assert.equal(calls.length, 0);
  });
}

test("rejections are explained and not retried", async (t) => {
  let status = 401;
  const calls = setup(t, {}, () => Response.json({ error: "Unauthorized" }, { status }));
  await assert.rejects(client.listSilverRows("core"), /rejected the CDMS sign-in/);
  status = 403;
  await assert.rejects(client.createSilverRow("core", {}), /does not allow CDMS/);
  assert.equal(calls.length, 2);
});

test("health needs a signed-in read, and /health is sent without the token", async (t) => {
  const calls = setup(t, {}, (url) =>
    url.endsWith("/health") ? Response.json({ ok: true }) : Response.json({ error: "Unauthorized" }, { status: 401 }));
  await assert.rejects(client.checkDataApiHealth(), /rejected the CDMS sign-in/);
  assert.equal(authorization(calls[0].init), null);
  assert.equal(authorization(calls[1].init), `Bearer ${TOKEN}`);
});

test("all requests including liveness stay on the private HTTPS origin", async (t) => {
  const calls = setup(t, {}, page);
  for (const base of [
    "https://example.org", "https://localhost:7310", "https://127.0.0.1.example.org",
    "https://user@127.0.0.1", "https://127.0.0.1@other.example",
    "https://127.0.0.1:0", "https://127.0.0.1:65536", "https://127.0.0.1/path",
    "https://127.0.0.1?client=x", "https://127.0.0.1#fragment", "https://127.1",
  ]) {
    process.env.DATA_API_BASE_URL = base;
    await assert.rejects(client.listSilverRows("core"), /DATA_API_BASE_URL/);
    await assert.rejects(client.checkDataApiHealth(), /DATA_API_BASE_URL/);
  }
  assert.equal(calls.length, 0);
  process.env.DATA_API_BASE_URL = "https://127.0.0.1:7310/";
  await client.listSilverRows("core");
  assert.equal(calls[0].url, "https://127.0.0.1:7310/api/data/core?limit=1000&offset=0");
});
