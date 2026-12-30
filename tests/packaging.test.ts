import { strict as assert } from "node:assert";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

test("standalone and installers keep the deployment environment outside artifacts", t => {
  const root = mkdtempSync(join(tmpdir(), "cdms-pack-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const example = readFileSync(".env.example", "utf8");
  const secret = randomBytes(32).toString("hex");
  const live = "DATA_API_TOKEN=" + secret;
  const write = (file: string, text: string) => writeFileSync(join(root, file), text);
  const read = (file: string) => readFileSync(join(root, file), "utf8");
  for (const folder of ["scripts", ".next/standalone", ".next/static", "public", "data", "Examples"]) {
    mkdirSync(join(root, folder), { recursive: true });
  }
  for (const file of ["package-standalone.js", "strip-build-env.js"]) {
    cpSync("scripts/" + file, join(root, "scripts", file));
  }
  write("package.json", JSON.stringify({ version: "1.0.0" }));
  write(".env.example", example);
  write(".env", live);
  write("data/auth.db", secret);
  write("Examples/demo.xlsx", secret);
  write(".next/standalone/server.js", "console.log(process.env.DATA_API_TOKEN ? 'configured' : 'missing')");
  write(".next/standalone/.env.production", live);
  write(".next/standalone/.env", live);
  write("public/.env.local", live);
  const logs = execFileSync(process.execPath, ["scripts/package-standalone.js"], {
    cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"],
  });
  assert.equal(logs.includes(secret), false);
  assert.equal(read(".env") === live, true);
  for (const file of [".next/standalone/.env", ".next/standalone/.env.production",
    "dist-server/.env", "dist-server/.env.production", "dist-server/public/.env.local",
    "dist-server/data/auth.db", "dist-server/Examples/demo.xlsx"]) {
    assert.equal(existsSync(join(root, file)), false, file);
  }
  const packaged = read("dist-server/.env.example");
  assert.match(packaged, /^DATA_API_TOKEN=$/m);
  assert.match(packaged, /^CDMS_ORIGIN=/m);
  assert.equal(packaged.includes(secret), false);
  assert.match(example, /^DATA_API_TOKEN=$/m);
  assert.match(example, /^DATA_API_BASE_URL=https:\/\/127\.0\.0\.1:7310$/m);
  assert.doesNotMatch(example, /PHONE_LIST/);
  write("dist-server/.env", live);
  const env = { ...process.env };
  delete env.DATA_API_TOKEN;
  const start = execFileSync(process.execPath, ["start.js"], { cwd: join(root, "dist-server"), env, encoding: "utf8" });
  assert.match(start, /configured/);
  assert.equal(start.includes(secret), false);
  const electron = JSON.parse(readFileSync("electron-builder.json", "utf8"));
  for (const patterns of [electron.files, ...electron.extraResources.map((r: { filter: string[] }) => r.filter)]) {
    assert.ok(patterns.includes("!**/.env*"));
  }
});
