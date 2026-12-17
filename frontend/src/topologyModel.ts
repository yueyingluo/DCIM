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
  status: "matched" | "pending" | "inferred";
  refs: Evidence[];
  cross: boolean;
}
type Actions = Record<string, "accept" | "reject">;
export interface Graph {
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
          method: "POST",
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
  if (!offline) return api(p);
  const base = offline.projects.find((x) => x.key === p.key)!;
  if (
    JSON.stringify(base.sheets.map(signature)) !==
    JSON.stringify(p.sheets.map(signature))
  )
    throw Error(
      "图纸范围或分类已更改。离线版仅含原始拓扑快照，请在服务版重新解析。",
    );
  return {
    ...(await unpack(offline.topology[p.key])),
    decisions: JSON.parse(localStorage.getItem(storage(p)) || "{}"),
  };
}
export async function decide(
  p: Project,
  old: Actions,
  edge: string,
  action: "accept" | "reject" | "reset",
): Promise<Actions> {
  if (!offline) return api(p, { edge, action, revision: p.revision });
  const updated = { ...old };
  if (action === "reset") delete updated[edge];
  else updated[edge] = action;
  localStorage.setItem(storage(p), JSON.stringify(updated));
  return updated;
}
