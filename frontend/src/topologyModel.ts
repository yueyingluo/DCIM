import type { LocalRule, Batch } from "./reviewModel";
import { unpack, offline, type Project, type Sheet } from "./model";
export interface Evidence {
  sheet: string;
  seq: number;
  number: string;
  handle: string;
  text: string;
  x: number;
  y: number;
}
export interface Device {
  id: string;
  kind: string;
  attrs: Record<string, string>;
  refs: Evidence[];
}
export interface Link {
  id: string;
  source: string;
  target: string;
  reason: string;
  direction: "both" | "forward";
  terminals?: string[];
  status: "manual" | "matched" | "pending" | "inferred";
  refs: Evidence[];
  cross: boolean;
}
type Actions = Record<string, "accept" | "reject">;
export interface Graph {
  changes?: Changes;
  glmReady?: boolean;
  nodes: Device[];
  edges: Link[];
  scope: string[];
  sheets: string[];
  decisions: Actions;
  rules: Evidence[];
  modes: { label: string; states: string[]; refs: Evidence[] }[];
}
const storage = (p: Project) => "dcim-graph-" + p.key + "-" + p.revision;
async function api(p: Project, body?: unknown) {
  const r = await fetch(
    "/api/topology/" + p.key,
    body
      ? {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : undefined,
  );
  const value = await r.json();
  if (!r.ok) throw Error(value.detail || "无法读取拓扑");
  return value;
}
const signature = (s: Sheet) => [
  s.id,
  s.bounds,
  s.number,
  s.category,
  !!s.excluded,
];
export async function graph(p: Project): Promise<Graph> {
  if (!offline) {
    const r = await fetch("/api/topology/" + p.key + "/core");
    if (!r.ok) throw Error("核心图加载失败");
    return r.json();
  }
  const base = offline.projects.find((x) => x.key === p.key)!;
  const snapshot = await unpack(offline.topology[p.key]);
  const scoped = (project: Project) =>
    project.sheets.filter((s) => snapshot.sheets.includes(s.id)).map(signature);
  if (JSON.stringify(scoped(base)) !== JSON.stringify(scoped(p)))
    throw Error(
      "图纸范围或分类已更改。离线版仅含原始拓扑快照，请在服务版重新解析。",
    );
  return {
    ...snapshot,
    decisions: JSON.parse(localStorage.getItem(storage(p)) || "{}"),
  };
}
export interface Correction {
  batchId?: string;
  name: string;
  kind: string;
  state: "合闸" | "分闸" | "未知" | "";
}
export interface Connection {
  source: string;
  target: string;
  direction: "both" | "forward";
  replaces: string;
}
export interface Changes {
  localRules?: LocalRule[];
  batches?: Batch[];
  version: number;
  devices: Record<string, Correction>;
  actions: Actions;
  connections: Connection[];
}
const editsKey = (p: Project) => "dcim-edits-v2-" + p.key;
export function initial(p: Project, g: Graph): Changes {
  return offline
    ? JSON.parse(localStorage.getItem(editsKey(p)) || "null") || {
        version: 0,
        devices: {},
        actions: g.decisions,
        connections: [],
      }
    : g.changes!;
}
export async function saveChanges(p: Project, c: Changes): Promise<Changes> {
  if (!offline) return api(p, { ...c, revision: p.revision });
  const key = editsKey(p);
  if (
    (JSON.parse(localStorage.getItem(key) || "null")?.version || 0) !==
    c.version
  )
    throw Error("另一个窗口已更新，请刷新后再试");
  const next = { ...c, version: c.version + 1 };
  localStorage.setItem(key, JSON.stringify(next));
  return next;
}
export const nameOf = (n: Device) =>
  n.attrs.人工名称 || (n.attrs.识别 && n.attrs.编号) || n.id;
export const brief = (n: Device) =>
  nameOf(n).split(" / ").slice(-2).join(" / ");
export function resolve(g: Graph, c: Changes) {
  const nodes = g.nodes.map((n) => {
    const edit = c.devices[n.id];
    if (!edit) return n;
    const attrs = { ...n.attrs };
    if (edit.name) attrs.人工名称 = edit.name;
    if (edit.state) attrs.正常状态 = edit.state;
    else delete attrs.正常状态;
    return { ...n, kind: edit.kind, attrs };
  });
  const index = new Map(nodes.map((n) => [n.id, n]));
  const manual: Link[] = [];
  const missing = Object.keys(c.devices).filter((k) => !index.has(k));
  for (const pair of c.connections) {
    const a = index.get(pair.source),
      b = index.get(pair.target);
    if (!a || !b) {
      missing.push(pair.source + " → " + pair.target);
      continue;
    }
    const refs = [a.refs[0], b.refs[0]];
    manual.push({
      ...pair,
      id: "manual:" + a.id + "→" + b.id,
      reason: "人工连接",
      refs,
      status: "manual",
      terminals: [a.id + ":out", b.id + ":in"],
      cross: refs[0].sheet !== refs[1].sheet,
    });
  }
  const edges = [...g.edges, ...manual];
  const active = edges.filter(
    (e) =>
      c.actions[e.id] === "accept" ||
      (!c.actions[e.id] && e.status !== "pending"),
  );
  const pending = g.edges.filter(
    (e) => e.status === "pending" && !c.actions[e.id],
  );
  for (const key of Object.keys(c.actions))
    if (!g.edges.some((e) => e.id === key)) missing.push(key);
  return { nodes, index, edges, active, pending, missing, manual };
}
export type Network = ReturnType<typeof resolve>;
