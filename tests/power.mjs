// Run with Node 24 against the exact CAD snapshot shipped in the offline build.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { study, audit, run, load } from "../frontend/src/power.ts";
const GRID = "市电1A",
  GEN = "1GEP-2AH12",
  MAIN = "主母线 · A",
  BUS = "UPS 母线 · A",
  BYPASS = "01AN-03A";
const ups = (i) => "01UPS-0" + i + "A";
const cabinet = (i) => "M1-F2-IT01 / RPPA-0" + i + "A";
const feeder = (i) =>
  "01AN-" + (i <= 4 ? "12" : "13") + "A-" + (((i - 1) % 4) + 1);
const html = readFileSync(
  new URL("../demo/DrawingDesk.html", import.meta.url),
  "utf8",
);
const payload = JSON.parse(
  html.split("window.__offline=")[1].split(";</script>")[0],
);
const g = JSON.parse(
  gunzipSync(
    Buffer.from(
      payload.topology[
        payload.projects.find((p) => p.name === "project-c.dwg").key
      ],
      "base64",
    ),
  ),
);
// The frozen demo predates explicit transfer permissions. Read the 1A
// operating table for this fixture only, keeping the runtime policy strict.
const backup = g.nodes.find((n) => n.attrs.用途 === "柴发电源进线");
if (
  !("失电切换" in backup.attrs) &&
  g.modes.some(
    (m) =>
      m.label.endsWith("失电") &&
      m.states.slice(0, 3).join() === "分闸,合闸,分闸",
  )
) {
  backup.attrs.失电切换 = "允许";
}
const net = {
  ...g,
  index: new Map(g.nodes.map((n) => [n.id, n])),
  active: g.edges.filter((e) => e.status !== "pending"),
  pending: g.edges.filter((e) => e.status === "pending"),
};
const base = run(net),
  target = cabinet(1);
const impact = (keys, transfer = false) => study(net, new Set(keys), transfer);
const count = (list) => list.filter((id) => load(net.index.get(id))).length;
const effective = (r) => (r.paths.get(target) || []).filter((p) => !p.reserve);
assert.equal(base.limited, false);
assert.equal(effective(base).length, 4);
assert.equal(base.paths.get(target).filter((r) => r.reserve).length, 16);
assert(
  effective(base).every((p) => p.path[0] === GRID && p.path.length === 15),
);
assert(
  !base.closed.has(BYPASS) &&
    !base.closed.has("1AH12A") &&
    !base.closed.has("1AH04A"),
);
assert(!run(net, new Set(), false, true).paths.has(target));
assert(!base.paths.has(cabinet(4)) && !base.paths.has(cabinet(8)));
assert.deepEqual(
  audit(net, base).map((i) => i.group),
  ["跨图拼接", "跨图拼接"],
);
for (const keys of [
  [ups(1)],
  ["01AN-04A-1"],
  ["01AN-04A-2"],
  [GRID],
  ["1TR-01A"],
  [GRID, GEN],
]) {
  const x = impact(keys);
  assert.equal(count(x.reduced), 6);
  assert.equal(count(x.lost), 0);
  assert(!x.reduced.some((id) => x.lost.includes(id)));
}
assert.equal(count(impact([feeder(1), feeder(2)]).lost), 2);
assert.equal(count(impact([1, 2, 3, 4].map(ups)).lost), 6);
const battery = impact([GRID]);
assert.equal(count(battery.batteryOnly), 6);
assert(!battery.now.paths.has(MAIN));
assert.equal(
  count(
    impact([
      GRID,
      ...net.nodes.filter((n) => n.kind === "蓄电池").map((n) => n.id),
    ]).lost,
  ),
  6,
);
const gen = impact([GRID], true);
assert(gen.now.switched && !gen.now.closed.has("1AH02A"));
assert.equal(effective(gen.now).length, 4);
assert(effective(gen.now).every((p) => p.path[0] === GEN));
assert.equal(count(gen.reduced), 6);
assert.equal(count(impact([GRID, "1AH04A"], true).batteryOnly), 6);
function issues(source, target) {
  const n = {
    ...net,
    active: [
      ...net.active,
      { source, target, id: "extra", direction: "forward" },
    ],
  };
  return audit(n, run(n)).map((f) => f.title);
}
assert(issues(BUS, MAIN).includes("存在闭合供电环路"));
assert(!issues(BUS, BYPASS).includes("存在闭合供电环路"));
assert(issues(feeder(2), target).includes("多路接入缺少独立主电源"));
assert(issues(MAIN, GRID).includes("与单向供电约束冲突"));
const isolated = {
  ...net,
  active: net.active.filter((e) => e.target !== target),
};
assert(
  audit(isolated, run(isolated)).some((f) => f.title === "负载无法追溯到电源"),
);
console.log("C 1A power scenarios passed");

import {
  prioritize,
  coverage,
  derive,
  candidates,
  commitRule,
  undoBatch,
} from "../frontend/src/reviewModel.ts";

const queue = prioritize(net, base, audit(net, base));
assert.equal(queue.length, 46);
assert.deepEqual(coverage(net, queue), {
  count: 6,
  total: 8,
  percent: 75,
  top: 3,
  devices: 28,
});
for (const e of net.pending) {
  assert.deepEqual(queue.find((q) => q.edge?.id === e.id).loads, [e.target]);
  assert.ok(!queue[0].loads.includes(e.target));
}
const seed = net.index.get("01AN-04A-1");
const single = { name: "", kind: seed.kind, state: "分闸" };
const edits = {
  version: 1,
  devices: { [seed.id]: single },
  connections: [],
  actions: {},
};
const rule = derive(seed, edits);
const preview = candidates(g, edits, rule);
assert.equal(preview.matches.length, 3);
assert.equal(
  candidates(g, edits, { ...rule, sheet: seed.refs[0].sheet }).matches.length,
  0,
);
assert.ok(candidates(g, edits, { ...rule, template: "固定名称" }).invalid);
const names = candidates(g, edits, { ...rule, template: "进线 {编号}" });
assert.ok(
  names.matches.every(({ node, change }) => change.name === "进线 " + node.id),
);
const ids = preview.matches.map((m) => m.node.id);
const batch = commitRule(g, edits, rule, new Set(ids.slice(0, 2)));
assert.deepEqual(Object.keys(edits.devices), [seed.id]);
assert.equal(candidates(g, batch, rule).protectedCount, 2);
batch.devices[ids[0]] = { ...single, state: "合闸" };
const restored = undoBatch(batch, batch.batches[0]);
assert.deepEqual(restored.devices, {
  [seed.id]: single,
  [ids[0]]: batch.devices[ids[0]],
});
assert.equal(candidates(g, restored, rule).matches.length, 2);
console.log("Review queue and project rules passed");
