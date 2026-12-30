/** TASK-011: how many header tabs fit before the More menu. */
import test from "node:test";
import assert from "node:assert/strict";
import { countFittingTabs } from "../src/lib/overflow-tabs";

const tabs = [40, 40, 40]; // 128px with 4px gaps

test("shows every tab, without reserving room for More, when all fit exactly", () => {
  assert.equal(countFittingTabs(tabs, 50, 4, 128), 3);
});

test("reserves room for the More button once anything overflows", () => {
  assert.equal(countFittingTabs(tabs, 50, 4, 127), 1);
  assert.equal(countFittingTabs(tabs, 30, 4, 118), 2);
  assert.equal(countFittingTabs(tabs, 30, 4, 117), 1);
});

test("puts every tab in More when there is no room", () => {
  assert.equal(countFittingTabs(tabs, 50, 4, 0), 0);
});

test("handles an empty list", () => {
  assert.equal(countFittingTabs([], 50, 4, 100), 0);
});
