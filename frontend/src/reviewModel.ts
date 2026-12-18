import type {
  Changes,
  Correction,
  Device,
  Graph,
  Network,
} from "./topologyModel";
import { arcs, load, normal, tie, type Finding, type Run } from "./power.ts";

export type Priority = Finding & {
  loads: string[];
  devices: string[];
  object: string;
};

// Potential downstream exposure. Never energize a pending edge or traverse
// another open switch. Count the receiving endpoint for a disputed edge.
export function prioritize(
  net: Network,
  base: Run,
  issues: Finding[],
): Priority[] {
  const adjacent = new Map<string, Set<string>>();
  for (const e of net.active)
    for (const [a, b] of arcs(net, e)) {
      if (tie(net.index.get(a)!) && b === e.source) continue;
      if (!adjacent.has(a)) adjacent.set(a, new Set());
      adjacent.get(a)!.add(b);
    }
  const flags = net.nodes
    .filter((n) => normal(n).startsWith("假设"))
    .map((n): Finding => ({
      group: "未知常态",
      id: n.id,
      title: "核对开关常态",
      detail: [
        n.attrs.用途 || n.kind,
        base.closed.has(n.id) ? "暂按合闸" : "暂按断开",
      ].join(" · "),
    }));
  return [...issues, ...flags]
    .map((f) => {
      const object = f.edge?.target || f.id;
      const seen = new Set([object]),
        queue = [object];
      for (const k of queue) {
        for (const next of adjacent.get(k) || []) {
          if (seen.has(next) || !base.closed.has(next)) continue;
          seen.add(next);
          queue.push(next);
        }
      }
      const loads: string[] = [],
        devices: string[] = [];
      for (const id of seen) {
        const n = net.index.get(id);
        if (!n) continue;
        if (load(n)) loads.push(id);
        else if (id !== object || f.edge) devices.push(id);
      }
      return { ...f, object, loads, devices };
    })
    .sort(
      (a, b) =>
        b.loads.length - a.loads.length ||
        b.devices.length - a.devices.length ||
        Number(!!b.edge) - Number(!!a.edge) ||
        a.object.localeCompare(b.object),
    );
}

export function coverage(net: Network, items: Priority[]) {
  const top = items.slice(0, 3);
  const count = new Set(top.flatMap((i) => i.loads)).size;
  const total = net.nodes.filter(load).length;
  return {
    count,
    total,
    percent: total ? Math.round((count / total) * 100) : 0,
    top: top.length,
    devices: new Set(top.flatMap((i) => i.devices)).size,
  };
}

export interface LocalRule {
  id: string;
  source: string;
  signature: string;
  sheet: string;
  kind: string;
  state: Correction["state"];
  template: string;
}
export interface Batch {
  id: string;
  rule: string;
  targets: string[];
}

export function signature(n: Device) {
  const a = n.attrs;
  return [
    n.id.replace(/\d+/g, "#"),
    n.kind,
    a.用途,
    a.型号,
    a.参数,
    a.额定电流,
    a.电压,
    a.电源类型,
    a.正常状态,
  ]
    .map((x) => x || "")
    .join("|");
}
export const describe = (r: LocalRule) =>
  [r.kind, r.state, r.template].filter(Boolean).join(" · ");
export function derive(n: Device, c: Changes): LocalRule {
  const value = c.devices[n.id];
  const state = value.state;
  return {
    id: "R" + (c.version + 1),
    source: n.id,
    signature: signature(n),
    sheet: "",
    kind: value.kind !== n.kind ? value.kind : "",
    state:
      (state === "合闸" || state === "分闸") && state !== n.attrs.正常状态
        ? state
        : "",
    template: value.name.includes(n.id)
      ? value.name.replace(n.id, "{编号}")
      : "",
  };
}

export function candidates(g: Graph, c: Changes, r: LocalRule) {
  const seed = g.nodes.find((n) => n.id === r.source);
  const matches: { node: Device; change: Correction }[] = [];
  let protectedCount = 0;
  if (!seed || signature(seed) !== r.signature)
    return {
      matches,
      protectedCount,
      invalid: "原设备或图纸条件已变化，请重新提炼。",
    };
  if (!describe(r).trim())
    return { matches, protectedCount, invalid: "请选择要复用的修正。" };
  if (
    r.template &&
    (r.template.trim() === "{编号}" || r.template.split("{编号}").length !== 2)
  )
    return {
      matches,
      protectedCount,
      invalid: "名称需保留一个 {编号}，并包含前缀或后缀。",
    };
  for (const n of g.nodes) {
    if (
      n.id === r.source ||
      signature(n) !== r.signature ||
      (r.sheet && n.refs[0].sheet !== r.sheet)
    )
      continue;
    if (c.devices[n.id] || (r.state && n.attrs.正常状态 !== "未知")) {
      protectedCount++;
      continue;
    }
    const name = r.template.trim().replace("{编号}", n.id);
    if (name.length > 160)
      return {
        matches: [],
        protectedCount,
        invalid: "生成的名称超过 160 个字符。",
      };
    matches.push({
      node: n,
      change: {
        name,
        kind: r.kind || n.kind,
        state: r.state || ((n.attrs.正常状态 || "") as Correction["state"]),
      },
    });
  }
  return { matches, protectedCount, invalid: "" };
}

// Recompute from the original graph at commit time. A batch can only create
// new overrides. Later single edits replace the override and drop its batchId.
export function commitRule(
  g: Graph,
  c: Changes,
  r: LocalRule,
  selection: Set<string>,
) {
  const { matches, invalid } = candidates(g, c, r);
  if (invalid) throw Error(invalid);
  const next = structuredClone(c);
  const saved = (next.localRules ??= []).find((x) => x.id === r.id);
  if (!saved) next.localRules.push(r);
  const id = "B" + (c.version + 1),
    targets: string[] = [];
  for (const { node, change } of matches)
    if (selection.has(node.id)) {
      next.devices[node.id] = { ...change, batchId: id };
      targets.push(node.id);
    }
  if (targets.length) (next.batches ??= []).push({ id, rule: r.id, targets });
  return next;
}
export function undoBatch(c: Changes, b: Batch) {
  const next = structuredClone(c);
  for (const id of b.targets)
    if (next.devices[id]?.batchId === b.id) delete next.devices[id];
  next.batches = next.batches?.filter((x) => x.id !== b.id);
  return next;
}
