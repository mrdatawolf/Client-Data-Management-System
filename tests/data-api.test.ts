import { spawnSync } from "node:child_process";
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { NextRequest } from "next/server";
import * as api from "../src/lib/data/api-client";
import { DATASETS } from "../src/lib/data/silver-datasets";
import { GET as clients } from "../src/app/api/data/clients/route";
import { proxy } from "../src/proxy";

const original = { ...process.env };
const origin = "https://127.0.0.1:7310";
const secret = () => randomBytes(32).toString("hex");
const realFetch = global.fetch;
const calls: Request[] = [];

function intercept(handler: (req: Request) => Response | Promise<Response>) {
  global.fetch = async (url, init) => {
    const request = new Request(url, init);
    calls.push(request);
    return handler(request);
  };
}
function page(table = "companies", offset = 0, total = 1) {
  return { table, columns: ["id"], limit: 1, offset, total, rows: [{ id: offset + 1 }] };
}

beforeEach(() => {
  calls.length = 0;
  Object.assign(process.env, {
    DATA_API_TOKEN: secret(), DATA_API_BASE_URL: origin, DATA_API_PAGE_SIZE: "1",
    CDMS_ORIGIN: "https://cdms.example.org", DISABLE_AUTH: "false",
  });
  intercept(() => Response.json(page()));
});
afterEach(() => { global.fetch = realFetch; process.env = { ...original }; });

test("only the exact trusted loopback origin can receive the service credential", async () => {
  for (const base of ["", "http://127.0.0.1:7310", "https://other.example", origin + "/test",
    origin + "?q=1", origin + "#frag", "https://user@127.0.0.1:7310", origin + "/../"]) {
    process.env.DATA_API_BASE_URL = base;
    await assert.rejects(api.listSilverRows("companies"));
  }
  process.env.DATA_API_BASE_URL = origin;
  for (const invalid of ["", "not-a-token", "F".repeat(64), "0".repeat(63)]) {
    process.env.DATA_API_TOKEN = invalid;
    await assert.rejects(api.listSilverRows("companies"));
  }
  assert.equal(calls.length, 0);
});

test("production refuses insecure runtime configuration before serving", () => {
  const env = { ...process.env, NODE_ENV: "production" as const };
  for (const override of [{ DISABLE_AUTH: "true" }, { NODE_TLS_REJECT_UNAUTHORIZED: "0" },
    { CDMS_ORIGIN: "*" }, { CDMS_ORIGIN: "https://example.org/path" }, { CDMS_ORIGIN: "" }]) {
    assert.throws(() => api.validateDataApiConfig({ ...env, ...override }));
  }
  api.validateDataApiConfig(env);
});

test("liveness omits the token, readiness checks a single authorized row", async () => {
  intercept(req => Response.json(req.url.endsWith("/health") ? { ok: true } : page()));
  assert.equal(await api.checkDataApiHealth(), true);
  assert.deepEqual(calls.map(r => r.headers.get("authorization")), [null, "Bearer " + process.env.DATA_API_TOKEN]);
  assert.equal(calls[0].url, origin + "/health");
  assert.equal(calls[1].url, origin + "/api/data/companies?limit=1&offset=0");
  intercept(req => req.url.endsWith("/health") ? Response.json({ ok: true }) : new Response("", {status: 401}));
  await assert.rejects(api.checkDataApiHealth(), /unavailable/i);
  intercept(() => Response.json({ ok: false }));
  assert.equal(await api.checkDataApiHealth(), false);
});

test("all paginated reads and writes use one service identity, including rotation", async () => {
  intercept(req => Response.json(req.method === "GET"
    ? page("users", Number(new URL(req.url).searchParams.get("offset")), 2) : { row: { id: 1 } }));
  assert.deepEqual(await api.listSilverRows("users", { client: "AA" }), [{id: 1}, {id: 2}]);
  await api.createSilverRow("users", { name: "Test" });
  await api.updateSilverRow("users", 1, { name: "Other" });
  await api.archiveSilverRow("users", 1);
  assert.deepEqual(calls.map(r => r.method), ["GET","GET","POST","PATCH","DELETE"]);
  for (const request of calls) {
    assert.equal(request.headers.get("authorization"), "Bearer " + process.env.DATA_API_TOKEN);
    assert.equal(request.headers.get("cookie"), null);
    assert.equal(request.redirect, "error");
    assert.equal(request.cache, "no-store");
  }
  process.env.DATA_API_TOKEN = secret();
  await api.listSilverRows("users");
  assert.equal(calls[5].headers.get("authorization"), "Bearer " + process.env.DATA_API_TOKEN);
});

test("unsupported destinations, invalid IDs and incomplete later pages fail closed", async () => {
  for (const table of ["..", "phone-list", "unknown", "users/1", "__proto__"]) {
    await assert.rejects(api.listSilverRows(table));
  }
  await assert.rejects(api.archiveSilverRow("users", 0));
  assert.equal(calls.length, 0);
  assert.deepEqual(Object.values(DATASETS).map(d => d.table).sort(), [...api.readableTables].sort());
  intercept(() => Response.json(page("users", 0, 2)));
  await assert.rejects(api.listSilverRows("users"));
  assert.equal(calls.length, 2);
  intercept(() => Response.json({ ...page("users"), rows: [] }));
  await assert.rejects(api.listSilverRows("users"));
  intercept(() => Response.json({}));
  await assert.rejects(api.updateSilverRow("users", 1, { name: "Test" }));
});

test("denials, throttling, redirects, malformed payloads and timeouts stay service failures", async () => {
  const marker = secret();
  for (const status of [401,403,429,302,500]) {
    intercept(() => Response.json({error: marker}, {status}));
    const res = await clients(new NextRequest("https://cdms.example.org/api/data/clients"));
    assert.equal(res.status, 503);
    assert.equal(res.headers.get("cache-control"), "no-store");
    assert.ok(!(await res.text()).includes(marker));
  }
  assert.equal(calls.length, 5);
  intercept(() => { throw new Error(marker); });
  await assert.rejects(api.listSilverRows("companies"), /unavailable/i);
  intercept(() => new Response("not json"));
  await assert.rejects(api.listSilverRows("companies"));
  process.env.DATA_API_TIMEOUT_MS = "10";
  intercept(req => new Promise((_, reject) => req.signal.addEventListener("abort", () => reject(req.signal.reason))));
  await assert.rejects(api.listSilverRows("companies"), /timed out/i);
  assert.equal((await proxy(new NextRequest("https://cdms.example.org/api/data/phone-list?client=A"))).status, 401);
});

test("a production fallback session needs a private key distinct from the data token", () => {
  const env: NodeJS.ProcessEnv = { ...process.env, NODE_ENV: "production",
    FALLBACK_ADMIN_USERNAME: "test", FALLBACK_ADMIN_PASSWORD: secret() };
  for (const JWT_SECRET of ["", "change-this-secret-in-production", env.DATA_API_TOKEN]) {
    assert.throws(() => api.validateDataApiConfig({ ...env, JWT_SECRET }));
  }
  api.validateDataApiConfig({ ...env, JWT_SECRET: secret() });
});

test("each dashboard read handles upstream denials without losing the technician session", async () => {
  const routes = [
    "admin-credentials", "cameras", "clients", "companies", "containers", "core", "daemons",
    "devices", "domains", "emails", "external-info", "guacamole", "licenses", "managed-info",
    "misc/[client]", "phone-numbers", "services", "users", "vms", "websites",
    "workstations", "workstations-users",
  ];
  const marker = secret();
  const seen = new Set<string>();
  for (const name of routes) {
    const { GET } = await import(`../src/app/api/data/${name}/route`);
    const request = new NextRequest("https://cdms.example.org/api/data/" + name + "?client=AA&abbrv=AA");
    const context = { params: Promise.resolve({ client: "AA" }) };
    intercept(req => {
      const table = new URL(req.url).pathname.split("/").at(-1)!;
      seen.add(table);
      return Response.json({ ...page(table), rows: [{ id: 1, abbrv: "AA", company_name: "Test", client: "AA" }] });
    });
    assert.equal((await GET(request, context)).status, 200, name);
    intercept(() => Response.json({ error: marker }, { status: 401 }));
    const denied = await GET(request, context);
    assert.equal(denied.status, 503, name);
    assert.ok(!(await denied.text()).includes(marker));
  }
  assert.deepEqual([...seen].sort(), [...api.readableTables].sort());
});

test("production startup terminates even if Next handles a rejected registration hook", () => {
  const result = spawnSync(process.execPath, ["--import", "tsx", "-e",
    "require('./src/instrumentation.ts').register().catch(() => process.exitCode = 3)"], {
    env: { ...process.env, NODE_ENV: "production", NEXT_RUNTIME: "nodejs", DISABLE_AUTH: "true",
      TSX_TSCONFIG_PATH: "tests/tsconfig.json" },
    timeout: 10000, encoding: "utf8",
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Invalid CDMS service configuration/);
  assert.ok(!result.stderr.includes(process.env.DATA_API_TOKEN!));
});
