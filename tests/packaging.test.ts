import { strict as assert } from "node:assert";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";

test("deployment packages exclude local credentials, databases and examples", t => {
  const root = mkdtempSync(join(tmpdir(), "cdms-pack-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const marker = randomBytes(32).toString("hex");
  const live = ["DATA_API_TOKEN", "JWT_SECRET", "FALLBACK_ADMIN_PASSWORD"].map(k => k + "=" + marker).join("\n");
  const write = (file: string, text: string) => {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), text);
  };
  const read = (file: string) => readFileSync(join(root, file), "utf8");
  const run = (args: string[], cwd = root) => {
    const env = { ...process.env };
    delete env.DATA_API_TOKEN;
    return execFileSync(process.execPath, args, { cwd, env, encoding: "utf8" });
  };

  mkdirSync(join(root, "scripts"));
  for (const file of ["package-standalone.js", "strip-build-env.js", "build-server-installer.js"]) {
    if (existsSync("scripts/" + file)) copyFileSync("scripts/" + file, join(root, "scripts", file));
  }
  write("package.json", JSON.stringify({ version: "1.0.0" }));
  for (const dep of ["better-sqlite3", "bindings", "file-uri-to-path"]) write("node_modules/" + dep + "/index.js", "");
  write(".env", live);
  write(".env.example", live);
  write("data/auth.db", marker);
  write("Examples/demo.xlsx", marker);
  write(".next/standalone/server.js", "console.log(process.env.DATA_API_TOKEN ? 'configured' : 'missing')");
  write(".next/standalone/.env.production", live);
  write(".next/standalone/.env", live);
  write(".next/static/.env.staging", live);
  write("public/.env.local", live);
  write("public/logo.png", "ok");
  write("public/test.pem", marker);
  write("private/settings.txt", marker);
  symlinkSync(join(root, "private"), join(root, "public/linked"), "junction");
  const logs = run(["scripts/package-standalone.js"]);
  assert.equal(logs.includes(marker), false);
  assert.equal(read(".env") === live, true);
  assert.equal(read("data/auth.db") === marker, true);
  assert.equal(existsSync(join(root, ".next/standalone/.env")), false);
  assert.equal(existsSync(join(root, ".next/standalone/.env.production")), false);

  function verifyPackage(dir: string) {
    for (const path of [".env", ".env.production", ".next/static/.env.staging", "public/.env.local",
      "public/linked/settings.txt", "public/test.pem", "test.pfx", "data/auth.db", "databases/auth.db", "Examples/demo.xlsx", "runtime.sqlite-wal"]) {
      assert.equal(existsSync(join(root, dir, path)), false, dir + "/" + path);
    }
    const template = read(dir + "/.env.example");
    assert.equal(template.includes(marker), false);
    assert.match(template, /^DATA_API_TOKEN=$/m);
    assert.match(template, /NODE_EXTRA_CA_CERTS/);
    assert.equal(read(dir + "/public/logo.png"), "ok");
  }
  verifyPackage("dist-server");

  // Simulate a local smoke test before someone repackages the same output for Windows.
  write("dist-server/test.pfx", marker);
  write("dist-server/.env", live);
  write("dist-server/.env.example", live);
  write("dist-server/.env.production", live);
  write("dist-server/data/auth.db", marker);
  write("dist-server/databases/auth.db", marker);
  write("dist-server/runtime.sqlite-wal", marker);
  const start = run(["start.js"], join(root, "dist-server"));
  assert.match(start, /configured/);
  assert.equal(start.includes(marker), false);
  run(["-e", "require('./scripts/build-server-installer.js').stageServer('installer')"]);
  verifyPackage("installer");
});

test("Electron excludes runtime settings, databases and sample files in all payloads", () => {
  const electron = JSON.parse(readFileSync("electron-builder.json", "utf8"));
  for (const patterns of [electron.files, ...electron.extraResources.map((r: { filter: string[] }) => r.filter)]) {
    assert.ok(patterns.includes("!**/.env*"));
    assert.ok(patterns.includes("!**/*.{db,sqlite,sqlite3}{,-journal,-shm,-wal}"));
    assert.ok(patterns.includes("!**/*.xlsx"));
    assert.ok(patterns.includes("!**/*.{key,pem,pfx,p12}"));
  }
  assert.ok(electron.extraResources[0].filter.includes("!data/**"));
  assert.ok(electron.extraResources[0].filter.includes("!Examples/**"));
});
