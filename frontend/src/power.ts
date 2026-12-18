import type { Device, Link, Network } from "./topologyModel";
export const source = (n: Device) =>
  ["市电", "柴发进线", "柴油发电机", "电源", "蓄电池"].includes(n.kind);
export const load = (n: Device) =>
  ["列头柜", "末端负载", "出线去向"].includes(n.kind);
const role = (n: Device) => n.attrs.角色 || n.attrs.用途 || n.kind;
export const tie = (n: Device) => /母联|联络/.test(role(n));
const bypass = (n: Device) => /旁路/.test(role(n));
const standby = (n: Device) => /柴发电源进线|备用进线|应急进线/.test(role(n));
type Group = {
  main: Device;
  backup: Device;
  grid: string;
  generator: string;
  supplyChain: string[];
  ties: Device[];
  allowed: boolean;
};

// Derive interlocks from the corrected, active network. Require a unique
// upstream chain on each side and a common receiving bus.
export function interlocks(net: Network) {
  const incoming = new Map<string, Device[]>(),
    outgoing = new Map<string, number>();
  for (const e of net.active) {
    const from = net.index.get(e.source)!;
    if (!incoming.has(e.target)) incoming.set(e.target, []);
    incoming.get(e.target)!.push(from);
    outgoing.set(e.source, (outgoing.get(e.source) || 0) + 1);
  }
  function root(n: Device, chain: string[] = []) {
    const seen = new Set<string>();
    while (!source(n)) {
      const ins = incoming.get(n.id);
      if (!ins || ins.length !== 1 || seen.has(n.id) || tie(n) || bypass(n))
        return;
      seen.add(n.id);
      n = ins[0];
      chain.push(n.id);
    }
    return n;
  }
  const groups: Group[] = [];
  for (const bus of net.nodes.filter((n) => n.kind === "母线")) {
    const feeders = incoming.get(bus.id) || [];
    const mains = feeders.filter((n) =>
      ["电源进线", "主进线", "市电进线"].includes(role(n)),
    );
    const backups = feeders.filter(standby);
    if (mains.length !== 1 || backups.length !== 1) continue;
    const main = mains[0],
      backup = backups[0];
    if (outgoing.get(main.id) !== 1 || outgoing.get(backup.id) !== 1) continue;
    const supplyChain: string[] = [];
    const grid = root(main),
      gen = root(backup, supplyChain);
    if (!grid || !gen || grid.id === gen.id) continue;
    const ties = net.active
      .filter((e) => e.source === bus.id || e.target === bus.id)
      .map((e) => net.index.get(e.source === bus.id ? e.target : e.source)!)
      .filter(tie);
    groups.push({
      main,
      backup,
      grid: grid.id,
      generator: gen.id,
      supplyChain,
      ties,
      allowed:
        backup.attrs.失电切换 === "允许" &&
        feeders.filter((n) => !tie(n)).length === 2 &&
        !!main.attrs.正常状态 &&
        !!backup.attrs.正常状态 &&
        grid.kind === "市电" &&
        ["柴发进线", "柴油发电机"].includes(gen.kind),
    });
  }
  return groups;
}
export const spare = (n: Device) => n.attrs.用途 === "备用";
export function normal(n: Device, strict = false) {
  const state = n.attrs.正常状态;
  if (state === "合闸" || state === "分闸") return state;
  if (!state) return "";
  if (
    tie(n) ||
    spare(n) ||
    bypass(n) ||
    standby(n) ||
    /母联|旁路|备用/.test(n.attrs.用途 || "")
  )
    return "假设分闸";
  return strict ? "未知阻断" : "假设合闸";
}
type Hop = { id: string; edge: Link };
export type Route = {
  path: string[];
  edges: string[];
  battery: boolean;
  reserve: boolean;
};
export type Run = {
  paths: Map<string, Route[]>;
  closed: Set<string>;
  overlap: boolean;
  conflicts: string[];
  limited: boolean;
  loops: string[][];
  switched: boolean;
};
export type Study = {
  base: Run;
  now: Run;
  lost: string[];
  reduced: string[];
  batteryOnly: string[];
  faults: Set<string>;
};
function append(map: Map<string, Hop[]>, key: string, h: Hop) {
  if (!map.has(key)) map.set(key, []);
  map.get(key)!.push(h);
}
// A manual bidirectional jumper does not turn a source or UPS into a reversible device.
const directional = (n: Device) =>
  ["UPS", "整流器", "直流电源", "双电源切换"].includes(n.kind);
export function arcs(net: Network, e: Link) {
  const a = net.index.get(e.source)!,
    b = net.index.get(e.target)!;
  const pairs: string[][] = [];
  if (!source(b) && !load(a)) pairs.push([a.id, b.id]);
  if (
    e.direction === "both" &&
    !source(a) &&
    !source(b) &&
    !directional(a) &&
    !directional(b) &&
    !load(b) &&
    !load(a) &&
    !bypass(a) &&
    !bypass(b)
  )
    pairs.push([b.id, a.id]);
  return pairs;
}
function loops(next: Map<string, Hop[]>) {
  const found: string[][] = [],
    done = new Set<string>(),
    stack: string[] = [];
  function visit(id: string, via = "") {
    const start = stack.indexOf(id);
    if (start >= 0) {
      found.push(stack.slice(start));
      return;
    }
    if (done.has(id)) return;
    stack.push(id);
    for (const h of next.get(id) || [])
      if (h.edge.id !== via) visit(h.id, h.edge.id);
    stack.pop();
    done.add(id);
  }
  for (const k of next.keys()) visit(k);
  return found;
}
export function run(
  net: Network,
  failed = new Set<string>(),
  transfer = false,
  strict = false,
): Run {
  const closed = new Set(
    net.nodes
      .filter(
        (n) => !failed.has(n.id) && !/(分闸|阻断)$/.test(normal(n, strict)),
      )
      .map((n) => n.id),
  );
  // Unknown transfer positions must never combine live incomers.
  for (const n of net.nodes) {
    if (
      n.kind === "双电源切换" &&
      net.active.filter((e) => e.target === n.id).length > 1
    )
      closed.delete(n.id);
  }
  let switched = false;
  const conflicts: string[] = [];
  for (const { main, backup, grid, supplyChain, ties, allowed } of interlocks(
    net,
  )) {
    if (
      transfer &&
      allowed &&
      failed.has(grid) &&
      supplyChain.every((id) => closed.has(id)) &&
      !failed.has(backup.id) &&
      (!strict || ["合闸", "分闸"].includes(normal(backup, true)))
    ) {
      closed.delete(main.id);
      for (const n of ties) closed.delete(n.id);
      closed.add(backup.id);
      switched = true;
    }
    if (closed.has(main.id) && closed.has(backup.id)) {
      conflicts.push(backup.id);
      closed.delete(backup.id);
    }
  }
  const overlap = conflicts.length > 0;
  const next = new Map<string, Hop[]>();
  for (const e of net.active) {
    for (const [a, b] of arcs(net, e))
      if (closed.has(a) && closed.has(b)) append(next, a, { id: b, edge: e });
  }
  const paths = new Map<string, Route[]>();
  let limited = false,
    visits = 0;
  function visit(id: string, r: Route) {
    if (r.path.includes(id)) return;
    if (++visits > 30000) {
      limited = true;
      return;
    }
    if (!paths.has(id)) paths.set(id, []);
    const rows = paths.get(id)!;
    if (rows.length >= 512) {
      limited = true;
      return;
    }
    const n = net.index.get(id)!;
    // The AC side has priority. Battery paths remain visible as reserve, never as AC backfeed.
    const reserve =
      r.reserve ||
      (r.battery && n.kind === "UPS" && rows.some((p) => !p.battery));
    const path = [...r.path, id];
    rows.push({ ...r, path, reserve });
    for (const h of next.get(id) || [])
      visit(h.id, {
        path,
        edges: [...r.edges, h.edge.id],
        battery: r.battery,
        reserve,
      });
  }
  const feeds = net.nodes
    .filter(source)
    .sort((a, b) => Number(a.kind === "蓄电池") - Number(b.kind === "蓄电池"));
  for (const n of feeds)
    if (closed.has(n.id))
      visit(n.id, {
        path: [],
        edges: [],
        battery: n.kind === "蓄电池",
        reserve: false,
      });
  return {
    paths,
    closed,
    overlap,
    conflicts,
    limited,
    loops: loops(next),
    switched,
  };
}
export function study(
  net: Network,
  faults: Set<string>,
  transfer = false,
  strict = false,
): Study {
  const base = run(net, new Set(), false, strict),
    now = run(net, faults, transfer, strict);
  return { base, now, faults, ...compareRuns(net, base, net, now) };
}

// Shared comparison for a scenario and a dry run of project corrections.
export function compareRuns(
  previous: Network,
  base: Run,
  future: Network,
  now: Run,
) {
  const lost: string[] = [],
    reduced: string[] = [],
    batteryOnly: string[] = [];
  for (const [id, old] of base.paths) {
    const rows = now.paths.get(id);
    if (!rows) {
      lost.push(id);
      continue;
    }
    if (rows.every((p) => p.battery) && old.some((p) => !p.battery))
      batteryOnly.push(id);
    // Compare identities, not a count of simple paths. Four parallel UPS units share one grid.
    const channel = (net: Network, p: Route) =>
      JSON.stringify([
        p.path[0],
        ...p.path.filter((k) => net.index.get(k)?.kind === "UPS"),
        p.edges[p.edges.length - 1],
      ]);
    const remaining = new Set(rows.map((p) => channel(future, p)));
    if (old.some((p) => !remaining.has(channel(previous, p)))) reduced.push(id);
  }
  return { lost, reduced, batteryOnly };
}
export type Finding = {
  group: string;
  title: string;
  detail: string;
  id: string;
  edge?: Link;
  sheet?: number;
};
export function audit(net: Network, base: Run) {
  const issues: Finding[] = [];
  const add = (
    group: string,
    title: string,
    id: string,
    detail: string,
    edge?: Link,
    sheet?: number,
  ) => issues.push({ group, title, id, detail, edge, sheet });
  for (const e of net.pending)
    add("跨图拼接", e.reason, e.target, e.source + " → " + e.target, e);
  const unresolved = new Set(net.pending.flatMap((e) => [e.source, e.target]));
  const incoming = new Map<string, Link[]>(),
    outgoing = new Map<string, Link[]>();
  for (const e of net.active) {
    incoming.set(e.target, [...(incoming.get(e.target) || []), e]);
    outgoing.set(e.source, [...(outgoing.get(e.source) || []), e]);
    const a = net.index.get(e.source)!,
      b = net.index.get(e.target)!;
    if (
      source(b) ||
      load(a) ||
      (e.direction === "both" &&
        (directional(a) || directional(b) || source(a) || load(b)))
    )
      add("供电逻辑", "与单向供电约束冲突", a.id, e.id, e);
    if (
      a.attrs.电压 &&
      b.attrs.电压 &&
      a.attrs.电压 !== b.attrs.电压 &&
      ![a.kind, b.kind].includes("变压器")
    )
      add("供电逻辑", "两端电压不一致", a.id, e.id, e);
    if (
      load(b) &&
      a.attrs.去向 &&
      b.attrs.编号 &&
      a.attrs.去向 !== b.attrs.编号
    )
      add("跨图拼接", "接入对象与出线标注不同", b.id, e.id, e);
  }
  for (const n of net.nodes) {
    const id = n.id,
      ins = incoming.get(id) || [],
      outs = outgoing.get(id) || [];
    if (!ins.length && !outs.length && !unresolved.has(id))
      add("设备连接", "孤立设备", id, id);
    else if (
      !unresolved.has(id) &&
      ((!source(n) && !ins.length) ||
        (!load(n) && !outs.length && !tie(n) && !spare(n)))
    )
      add("设备连接", "端点悬空", id, id);
    if (
      n.attrs.正常状态 &&
      (ins.length > 1 || outs.length > 1) &&
      n.kind !== "双电源切换"
    )
      add("设备连接", "开关端口存在多条连接", id, id);
    if (n.kind === "双电源切换" && ins.length > 1)
      add("供电逻辑", "切换装置缺少选路依据", id, "未指定投入端，阻断多路输入");
    if (tie(n) && base.closed.has(id) && !outs.length)
      add("供电逻辑", "母联已合闸，另一段在范围外", id, "不能推断对侧供电");
    if (load(n)) {
      if (!base.paths.has(id) && !unresolved.has(id))
        add("供电逻辑", "负载无法追溯到电源", id, id);
      if (ins.length > 1 || n.attrs.供电设计 === "双路") {
        const roots = new Set(
          (base.paths.get(id) || [])
            .filter((p) => !p.battery)
            .map((p) => p.path[0]),
        );
        if (roots.size < 2)
          add(
            "供电逻辑",
            "多路接入缺少独立主电源",
            id,
            "可追溯的主电源仅 " + roots.size + " 路，需核对冗余设计",
          );
      }
    }
  }
  for (const conflict of base.conflicts)
    add(
      "供电逻辑",
      "市电与柴发进线同时合闸",
      conflict,
      "本次追踪阻断柴发进线，请先校对",
    );
  for (const path of base.loops)
    add("供电逻辑", "存在闭合供电环路", path[0], path.join(" → "));
  if (base.limited)
    add(
      "供电逻辑",
      "路径数量超限",
      net.nodes.find(source)?.id || net.nodes[0].id,
      "不应采用当前分析结果",
    );
  // On a single sheet a remote tag is a boundary, not a disconnected load.
  const pages = new Set(net.nodes.flatMap((n) => n.refs.map((r) => r.seq)));
  for (const seq of pages) {
    const local = new Set(
      net.nodes
        .filter((n) => n.refs.some((r) => r.seq === seq))
        .map((n) => n.id),
    );
    const wires = new Map<string, Hop[]>();
    for (const e of net.active)
      if (
        local.has(e.source) &&
        local.has(e.target) &&
        base.closed.has(e.source) &&
        base.closed.has(e.target)
      )
        for (const [a, b] of arcs(net, e)) append(wires, a, { id: b, edge: e });
    for (const path of loops(wires))
      if (!base.loops.some((p) => p.includes(path[0])))
        add("设备连接", "图内闭环", path[0], path.join(" → "), undefined, seq);
    for (const id of local) {
      const node = net.index.get(id)!;
      if (
        node.refs[0].seq !== seq ||
        unresolved.has(id) ||
        source(node) ||
        load(node) ||
        tie(node) ||
        spare(node)
      )
        continue;
      const links = [...(incoming.get(id) || []), ...(outgoing.get(id) || [])];
      if (
        links.length &&
        !links.some(
          (e) => local.has(e.target === id ? e.source : e.target) || e.cross,
        )
      )
        add("设备连接", "缺少图内接线或跨页依据", id, id, undefined, seq);
    }
  }
  return issues;
}
