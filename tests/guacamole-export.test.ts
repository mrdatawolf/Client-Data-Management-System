/** TASK-008: Guacamole 1.6.0 connection export mapping. */
import test from "node:test";
import assert from "node:assert/strict";
import {
  buildGuacamoleImport,
  guacamoleImportFileName,
} from "../src/lib/guacamole-export";

const host = (overrides: Record<string, unknown> = {}) => ({
  Name: "DC01",
  "IP address": "10.0.0.10",
  Login: "admin",
  Password: "s3cret",
  "RDP?": 0,
  "VNC?": 0,
  "SSH?": 0,
  "Web?": 0,
  Inactive: 0,
  ...overrides,
});

const ws = (overrides: Record<string, unknown> = {}) => ({
  "Computer Name": "FRONT-DESK",
  "IP Address": "10.0.1.20",
  Inactive: 0,
  ...overrides,
});

test("each enabled core protocol becomes its own ROOT connection", () => {
  const result = buildGuacamoleImport([host({ "RDP?": 1, "VNC?": 1, "SSH?": 1 })], []);
  assert.deepEqual(
    result.map((c) => [c.name, c.protocol, c.group, c.parameters.port]),
    [
      ["DC01 (RDP)", "rdp", "ROOT", "3389"],
      ["DC01 (VNC)", "vnc", "ROOT", "5900"],
      ["DC01 (SSH)", "ssh", "ROOT", "22"],
    ],
  );
  for (const c of result) assert.equal(c.parameters.hostname, "10.0.0.10");
});

test("core credentials map from Login and Password", () => {
  const [c] = buildGuacamoleImport([host({ "SSH?": 1 })], []);
  assert.deepEqual(c.parameters, {
    hostname: "10.0.0.10",
    port: "22",
    username: "admin",
    password: "s3cret",
  });
});

test("empty credentials are omitted", () => {
  const [c] = buildGuacamoleImport([host({ "SSH?": 1, Login: "", Password: undefined })], []);
  assert.deepEqual(c.parameters, { hostname: "10.0.0.10", port: "22" });
  const [d] = buildGuacamoleImport([host({ "SSH?": 1, Login: "  ", Password: "   " })], []);
  assert.deepEqual(d.parameters, { hostname: "10.0.0.10", port: "22" });
});

test("RDP connections carry ignore-cert and security=any; others do not", () => {
  const result = buildGuacamoleImport([host({ "RDP?": 1, "VNC?": 1 })], [ws()]);
  for (const c of result) {
    if (c.protocol === "rdp") {
      assert.equal(c.parameters["ignore-cert"], "true");
      assert.equal(c.parameters.security, "any");
    } else {
      assert.equal(c.parameters["ignore-cert"], undefined);
      assert.equal(c.parameters.security, undefined);
    }
  }
});

test("protocol flags given as strings are honoured", () => {
  const result = buildGuacamoleImport([host({ "RDP?": "1", "VNC?": "0" })], []);
  assert.deepEqual(result.map((c) => c.name), ["DC01 (RDP)"]);
});

test("Web-only hosts, hosts with no flags, inactive and IP-less rows are skipped", () => {
  const result = buildGuacamoleImport(
    [
      host({ Name: "WEB", "Web?": 1 }),
      host({ Name: "NOFLAGS" }),
      host({ Name: "OLD", "RDP?": 1, Inactive: 1 }),
      host({ Name: "OLD2", "RDP?": 1, Inactive: "1" }),
      host({ Name: "NOIP", "RDP?": 1, "IP address": "" }),
      host({ Name: "NOIP2", "RDP?": 1, "IP address": undefined }),
    ],
    [
      ws({ "Computer Name": "RETIRED", Inactive: 1 }),
      ws({ "Computer Name": "NOIP", "IP Address": "  " }),
    ],
  );
  assert.deepEqual(result, []);
});

test("workstations become RDP and VNC pairs in ROOT/Workstations without credentials", () => {
  const result = buildGuacamoleImport([], [ws()]);
  assert.deepEqual(result, [
    {
      name: "FRONT-DESK (RDP)",
      protocol: "rdp",
      group: "ROOT/Workstations",
      parameters: { hostname: "10.0.1.20", port: "3389", "ignore-cert": "true", security: "any" },
    },
    {
      name: "FRONT-DESK (VNC)",
      protocol: "vnc",
      group: "ROOT/Workstations",
      parameters: { hostname: "10.0.1.20", port: "5900" },
    },
  ]);
});

test("duplicate names in the same group get numeric suffixes", () => {
  const result = buildGuacamoleImport(
    [
      host({ "RDP?": 1 }),
      host({ "RDP?": 1, "IP address": "10.0.0.11" }),
      host({ "RDP?": 1, "IP address": "10.0.0.12" }),
    ],
    [ws(), ws({ "IP Address": "10.0.1.21" })],
  );
  assert.deepEqual(
    result.map((c) => `${c.group}|${c.name}|${c.parameters.hostname}`),
    [
      "ROOT|DC01 (RDP)|10.0.0.10",
      "ROOT|DC01 (RDP) #2|10.0.0.11",
      "ROOT|DC01 (RDP) #3|10.0.0.12",
      "ROOT/Workstations|FRONT-DESK (RDP)|10.0.1.20",
      "ROOT/Workstations|FRONT-DESK (VNC)|10.0.1.20",
      "ROOT/Workstations|FRONT-DESK (RDP) #2|10.0.1.21",
      "ROOT/Workstations|FRONT-DESK (VNC) #2|10.0.1.21",
    ],
  );
});

test("the same name in different groups is not de-duplicated", () => {
  const result = buildGuacamoleImport(
    [host({ Name: "PC1", "RDP?": 1 })],
    [ws({ "Computer Name": "PC1" })],
  );
  assert.deepEqual(result.map((c) => c.name), ["PC1 (RDP)", "PC1 (RDP)", "PC1 (VNC)"]);
});

test("output serialises to a JSON array of import objects", () => {
  const json = JSON.stringify(buildGuacamoleImport([host({ "RDP?": 1 })], [ws()]));
  const parsed = JSON.parse(json);
  assert.ok(Array.isArray(parsed));
  for (const c of parsed) {
    assert.equal(typeof c.name, "string");
    assert.equal(typeof c.protocol, "string");
    for (const v of Object.values(c.parameters)) assert.equal(typeof v, "string");
    assert.equal(c.users, undefined);
    assert.equal(c.groups, undefined);
  }
});

test("file name uses the client abbreviation", () => {
  assert.equal(guacamoleImportFileName("ABC"), "ABC-guacamole-import.json");
});
