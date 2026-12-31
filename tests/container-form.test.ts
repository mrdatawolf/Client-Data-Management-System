/** TASK-015: values saved from the container form. */
import test from "node:test";
import assert from "node:assert/strict";
import { containerChanges } from "../src/lib/container-form";

test("a new container saves only the filled fields", () => {
  assert.deepEqual(
    containerChanges({ Client: "AA", Name: " web ", Host: "HOST-A", IP: "", Port: "8080", Daemon: "" }),
    { Name: "web", Host: "HOST-A", Port: 8080 },
  );
});

test("an edit sends only what changed, and clearing a field saves null", () => {
  const saved = { Name: "web", Host: "HOST-A", Port: 8080, Grouping: undefined };
  assert.deepEqual(containerChanges({ ...saved, Grouping: "" }, saved), {});
  assert.deepEqual(containerChanges({ ...saved, Host: "" }, saved), { Host: null });
  assert.deepEqual(containerChanges({ ...saved, Port: "" }, saved), { Port: null });
});

test("an unusual port already saved does not block other edits", () => {
  const saved = { Name: "web", Port: "80/443" };
  assert.deepEqual(containerChanges({ ...saved, Host: "HOST-A" }, saved), { Host: "HOST-A" });
});

test("name is required and port must be valid", () => {
  assert.throws(() => containerChanges({ Name: " " }), /Name is required/);
  for (const Port of ["0", "65536", "80.5", "-1", "web"]) {
    assert.throws(() => containerChanges({ Name: "web", Port }), /Port must be/, Port);
  }
});
