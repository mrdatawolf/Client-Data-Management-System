/** TASK-016: writes must come from CDMS pages; production requires login. */
import test from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { assertAuthEnabledInProduction, isTrustedRequest } from "../src/lib/auth/request-guard";
import { proxy } from "../src/proxy";

const trusted = (headers: Record<string, string>, method = "POST") => isTrustedRequest(method, new Headers(headers));

test("reads are always allowed", () => {
  assert.equal(trusted({ "sec-fetch-site": "cross-site" }, "GET"), true);
});

test("Sec-Fetch-Site decides when the browser sends it", () => {
  assert.equal(trusted({ "sec-fetch-site": "same-origin" }), true);
  for (const site of ["same-site", "cross-site", "none"]) {
    assert.equal(trusted({ "sec-fetch-site": site, origin: "http://cdms", host: "cdms" }), false, site);
  }
});

test("Origin must otherwise match the address of this app", () => {
  assert.equal(trusted({ origin: "http://10.0.0.1:6030", host: "10.0.0.1:6030" }), true);
  assert.equal(trusted({ origin: "https://cdms.example", host: "127.0.0.1:6030", "x-forwarded-host": "cdms.example" }), true);
  assert.equal(trusted({ origin: "http://10.0.0.1:6029", host: "10.0.0.1:6030" }), false);
  assert.equal(trusted({ origin: "null", host: "cdms" }), false);
  assert.equal(trusted({ host: "cdms" }), false);
});

test("the proxy blocks a forged write before anything else", async () => {
  const response = await proxy(new NextRequest("http://cdms.example/api/data/update", {
    method: "POST", headers: { origin: "http://evil.example", host: "cdms.example" },
  }));
  assert.equal(response.status, 403);
});

test("login can be disabled only outside production", () => {
  const env = (NODE_ENV: string, DISABLE_AUTH: string) => ({ NODE_ENV, DISABLE_AUTH }) as NodeJS.ProcessEnv;
  assert.throws(() => assertAuthEnabledInProduction(env("production", "true")), /not allowed in production/);
  assertAuthEnabledInProduction(env("production", "false"));
  assertAuthEnabledInProduction(env("development", "true"));
});
