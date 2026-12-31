/** TASK-013: show recorded facts instead of guesses. */
import test from "node:test";
import assert from "node:assert/strict";
import { findHost, groupByHost, recordedNumber } from "../src/lib/hosts";
import { groupByMfa, workstationLocation } from "../src/lib/recorded-facts";

const core = [
  { Name: "HOST-A", "IP address": "10.0.0.5", Cores: 16 },
  { Name: "HOST-B", "IP address": "10.0.0.6" },
];

test("workstation location: shared, Multiple, or not recorded", () => {
  assert.equal(workstationLocation([]), "-");
  assert.equal(workstationLocation([{ SubName: null }]), "-");
  assert.equal(workstationLocation([{ SubName: "Main" }]), "Main");
  assert.equal(workstationLocation([{ SubName: "Main" }, { SubName: " main " }]), "Main");
  assert.equal(workstationLocation([{ SubName: "Main" }, { SubName: "Mill" }]), "Multiple");
});

test("hosts match by name ignoring case, or by IP address", () => {
  assert.equal(findHost(core, " host-a ")?.Cores, 16);
  assert.equal(findHost(core, "10.0.0.5")?.Cores, 16);
  assert.equal(findHost(core, "10.0.0.7"), null);
  assert.equal(findHost([{ Name: "", "IP address": "" }], ""), null);
});

test("one host recorded in different ways is one group", () => {
  const groups = groupByHost(core, [{ Host: "10.0.0.5" }, { Host: "host-a" }], [{ Host: "HOST-A" }], [{ Host: "Host-A" }]);
  assert.equal(groups.length, 1);
  assert.deepEqual([groups[0].vms.length, groups[0].containers.length, groups[0].daemons.length], [2, 1, 1]);
});

test("containers and daemons without a host stay unassigned", () => {
  const container: { Host?: string; IP: string; Grouping: string } = { IP: "10.0.0.5", Grouping: "HOST-A" };
  const groups = groupByHost(core, [{ Host: "HOST-A" }], [container], [{ IP: "10.0.0.9", Host: " " }]);
  assert.deepEqual(groups.map((g) => [g.label, g.unassigned]), [
    ["HOST-A", false], ["Unassigned Containers", true], ["Unassigned Daemons", true],
  ]);
});

test("a recorded host that is not in Core keeps its own group", () => {
  const [group] = groupByHost(core, [], [{ Host: "elsewhere" }]);
  assert.deepEqual([group.label, group.unassigned, group.hostInfo], ["elsewhere", false, null]);
});

test("totals count recorded VM values only", () => {
  const vms = [
    { Host: "HOST-A", "Assigned cores": "4", "Startup memory (GB)": 8 },
    { Host: "HOST-A", "Assigned cores": "", "Startup memory (GB)": undefined },
  ];
  const [group] = groupByHost(core, vms, [{ Host: "HOST-A" }], [{ Host: "HOST-A" }]);
  assert.deepEqual([group.vmCores, group.vmRam], [4, 8]);
  assert.equal(recordedNumber(""), undefined);
});

test("MFA groups separate not enabled from not recorded and skip inactive accounts", () => {
  const groups = groupByMfa([
    { id: 1, Active: 1, "MFA or Ignore": 1 },
    { id: 2, Active: "1", "MFA or Ignore": 0 },
    { id: 3, "MFA or Ignore": undefined },
    { id: 4, Active: 1, "MFA or Ignore": "" },
    { id: 5, Active: 0, "MFA or Ignore": 1 },
  ]);
  const ids = (rows: { id: number }[]) => rows.map((row) => row.id);
  assert.deepEqual([ids(groups.enabledOrIgnored), ids(groups.notEnabled), ids(groups.notRecorded)], [[1], [2], [3, 4]]);
  assert.equal(groups.percent, 25);
  assert.equal(groupByMfa([]).percent, 0);
});
