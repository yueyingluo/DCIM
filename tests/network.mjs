import assert from "node:assert/strict";
import { run, audit, normal } from "../frontend/src/power.ts";
import { branchLayout } from "../frontend/src/branchLayout.ts";

// Two independent buses, intentionally using opaque, non-sequential keys.
function fixture(prefix) {
  const nodes = [],
    active = [];
  function node(key, kind, attrs = {}) {
    const id = prefix + key;
    nodes.push({ id, kind, attrs, refs: [{ seq: 1 }] });
    return id;
  }
  function wire(source, target) {
    active.push({
      id: source + "→" + target,
      source,
      target,
      direction: "forward",
    });
  }
  const utility = node("M", "市电"),
    generator = node("R", "柴油发电机"),
    primary = node("K", "断路器", { 角色: "主进线", 正常状态: "合闸" }),
    standby = node("N", "断路器", {
      用途: "备用进线",
      正常状态: "分闸",
      失电切换: "允许",
    }),
    tie = node("J", "开关", { 用途: "联络开关", 正常状态: "未知" }),
    bar = node("B", "母线"),
    end = node("L", "末端负载");
  wire(utility, primary);
  wire(primary, bar);
  wire(generator, standby);
  wire(standby, bar);
  wire(bar, tie);
  wire(bar, end);
  return { nodes, active, utility, generator, primary, standby, tie, bar, end };
}
const a = fixture("北"),
  b = fixture("西");
const nodes = [...a.nodes, ...b.nodes];
const net = {
  nodes,
  index: new Map(nodes.map((n) => [n.id, n])),
  active: [...a.active, ...b.active],
  pending: [],
};
const fail = new Set([a.utility]);
const result = run(net, fail, true);
assert.deepEqual(
  result.paths.get(a.end).map((p) => p.path[0]),
  [a.generator],
);
assert.deepEqual(
  result.paths.get(b.end).map((p) => p.path[0]),
  [b.utility],
);
assert(!result.closed.has(a.tie) && !result.closed.has(a.primary));
assert(!run(net, new Set([a.utility, a.standby]), true).paths.has(a.end));
const alt = net.index.get(a.standby);
delete alt.attrs.失电切换;
assert(!run(net, fail, true).paths.has(a.end));
alt.attrs.正常状态 = "合闸";
assert(
  audit(net, run(net)).some(
    (i) => i.id === a.standby && i.title.includes("同时合闸"),
  ),
);
assert.equal(normal(net.index.get(a.tie)), "假设分闸");
const folded = branchLayout(net, false);
assert(
  folded.lines.some((l) => l.mid.includes(a.primary) && l.ids.length === 2),
);
net.pending.push({
  id: "trial",
  source: a.tie,
  target: b.bar,
  status: "pending",
});
const full = branchLayout(net, true);
assert.equal(full.spots.size, nodes.length);
assert(full.lines.some((l) => l.pending));
for (const [id, x] of full.spots)
  for (const [other, y] of full.spots) {
    if (id !== other)
      assert(
        Math.abs(x.x - y.x) >= (x.w + y.w) / 2 ||
          Math.abs(x.y - y.y) >= (x.h + y.h) / 2,
      );
  }
console.log("Independent transfer groups and automatic layout passed");
