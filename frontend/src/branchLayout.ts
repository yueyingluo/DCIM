import { Graph, layout } from "@dagrejs/dagre";
import type { Network, Link } from "./topologyModel";
import { source, load, tie, spare } from "./power.ts";

type Point = { x: number; y: number };
export type Spot = Point & {
  w: number;
  h: number;
  bar: boolean;
  label: string;
};
type Line = {
  a: string;
  b: string;
  ids: string[];
  mid: string[];
  pending: boolean;
  points: Point[];
};

// A bank can fold into its UPS only if every upstream leaf is a battery,
// all devices have a unique outlet and every connection is resolved.
function banks(
  net: Network,
  out: Map<string, Link[]>,
  protectedIds: Set<string>,
) {
  const incoming = new Map<string, string[]>(),
    hidden = new Set<string>(),
    counts = new Map<string, number>();
  for (const e of net.active) {
    if (!incoming.has(e.target)) incoming.set(e.target, []);
    incoming.get(e.target)!.push(e.source);
  }
  for (const ups of net.nodes.filter((n) => n.kind === "UPS")) {
    const inputs = incoming.get(ups.id) || [];
    if (inputs.length < 2) continue;
    for (const input of inputs) {
      const members = new Set<string>(),
        queue = [input];
      let count = 0,
        valid = true;
      while (queue.length) {
        const id = queue.pop()!,
          n = net.index.get(id)!,
          parents = incoming.get(id) || [];
        if (
          protectedIds.has(id) ||
          members.has(id) ||
          out.get(id)?.length !== 1 ||
          tie(n)
        ) {
          valid = false;
          break;
        }
        members.add(id);
        if (n.kind === "蓄电池" && !parents.length) count++;
        else if (parents.length && (n.kind === "母线" || n.attrs.正常状态))
          queue.push(...parents);
        else {
          valid = false;
          break;
        }
      }
      if (valid && count) {
        counts.set(ups.id, (counts.get(ups.id) || 0) + count);
        for (const id of members) hidden.add(id);
      }
    }
  }
  return { hidden, counts };
}

// Visual grouping includes pending wires, independently of electrical reachability.
export function regions(net: Network) {
  const adjacent = new Map(net.nodes.map((n) => [n.id, new Set<string>()]));
  for (const e of [...net.active, ...net.pending]) {
    adjacent.get(e.source)!.add(e.target);
    adjacent.get(e.target)!.add(e.source);
  }
  const seen = new Set<string>(),
    parts: Set<string>[] = [];
  for (const { id } of net.nodes) {
    if (seen.has(id)) continue;
    const part = new Set([id]);
    for (const key of part) {
      seen.add(key);
      for (const neighbor of adjacent.get(key)!) part.add(neighbor);
    }
    parts.push(part);
  }
  return parts.sort((a, b) => b.size - a.size);
}
export function branchLayout(net: Network, full: boolean) {
  const links = [...net.active, ...net.pending];
  const incoming = new Map<string, number>(),
    out = new Map<string, Link[]>();
  const pending = new Set(net.pending),
    protectedIds = new Set(net.pending.flatMap((e) => [e.source, e.target]));
  for (const e of links) {
    incoming.set(e.target, (incoming.get(e.target) || 0) + 1);
    if (!out.has(e.source)) out.set(e.source, []);
    out.get(e.source)!.push(e);
  }
  const { hidden, counts } = full
    ? { hidden: new Set<string>(), counts: new Map<string, number>() }
    : banks(net, out, protectedIds);
  const visible = new Set<string>();
  for (const n of net.nodes) {
    if (!full && spare(n) && !out.has(n.id) && !protectedIds.has(n.id))
      hidden.add(n.id);
    if (hidden.has(n.id)) continue;
    if (
      full ||
      !n.attrs.正常状态 ||
      source(n) ||
      load(n) ||
      tie(n) ||
      protectedIds.has(n.id) ||
      incoming.get(n.id) !== 1 ||
      out.get(n.id)?.length !== 1
    )
      visible.add(n.id);
  }
  const lines: Line[] = [];
  const visited = new Set(hidden);
  function expand(a: string) {
    for (const first of out.get(a) || []) {
      if (hidden.has(first.target)) continue;
      let e = first;
      const mid: string[] = [],
        ids = [e.id];
      while (!visible.has(e.target) && !visited.has(e.target)) {
        visited.add(e.target);
        mid.push(e.target);
        e = out.get(e.target)![0];
        ids.push(e.id);
      }
      lines.push({
        a,
        b: e.target,
        ids,
        mid,
        pending: pending.has(first),
        points: [],
      });
    }
  }
  for (const id of visible) expand(id);
  for (const { id } of net.nodes)
    if (!visible.has(id) && !visited.has(id)) {
      visible.add(id);
      expand(id);
    }
  const dag = new Graph({ multigraph: true });
  dag.setGraph({
    rankdir: "TB",
    ranksep: 42,
    nodesep: 16,
    edgesep: 16,
    marginx: 22,
    marginy: 22,
    ranker: "tight-tree",
  });
  // Internal keys keep arbitrary CAD identifiers out of Graphlib dictionaries.
  const keys = new Map<string, string>(),
    spots = new Map<string, Spot>();
  for (const id of visible) {
    const n = net.index.get(id)!,
      bar = n.kind === "母线";
    const w = bar ? 222 : load(n) || n.attrs.正常状态 ? 132 : 162,
      h = bar ? 28 : n.attrs.正常状态 ? 36 : 54;
    const key = String(keys.size);
    keys.set(id, key);
    dag.setNode(key, { width: w, height: h });
    spots.set(id, {
      w,
      h,
      bar,
      x: 0,
      y: 0,
      label: n.attrs.编号 || id.split(" / ").at(-1)!,
    });
  }
  lines.forEach((l, i) =>
    dag.setEdge(keys.get(l.a)!, keys.get(l.b)!, {}, String(i)),
  );
  if (visible.size) layout(dag);
  // Keep parallel circuits in natural numeric order when Dagre mirrors a rank.
  const ordered = [...visible]
    .filter((id) => load(net.index.get(id)!))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const mirror =
    ordered.length > 1 &&
    dag.node(keys.get(ordered[0])!).x > dag.node(keys.get(ordered.at(-1)!)!).x;
  const across = (x: number) => (mirror ? dag.graph().width - x : x);
  for (const [id, s] of spots) {
    const { x, y } = dag.node(keys.get(id)!);
    s.x = across(x);
    s.y = y;
  }
  lines.forEach((l, i) => {
    l.points = dag
      .edge(keys.get(l.a)!, keys.get(l.b)!, String(i))
      .points.map(({ x, y }: Point) => ({ x: across(x), y }));
  });
  return {
    spots,
    counts,
    lines,
    width: dag.graph().width || 1,
    height: dag.graph().height || 1,
  };
}
