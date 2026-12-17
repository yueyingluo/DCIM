export type Rect = [number, number, number, number];
export type Entity = [string, number, number[], string?, number?, number?];
export interface Sheet {
  id: string;
  seq: number;
  number: string;
  title: string;
  category: string;
  bounds: Rect;
  original: Rect;
  issues: string[];
  method: string;
  textCount: number;
  approved?: boolean;
  excluded?: boolean;
  outside?: string[];
}
export interface Project {
  key: string;
  revision: number;
  name: string;
  size: number;
  sheets: Sheet[];
  missing: Record<string, string>;
  catalog: Record<string, string>;
  warnings: string[];
  totalHint: number;
  stats: {
    entities: number;
    layers: number;
    tables: number;
    skipped: Record<string, number>;
  };
}
export const categories = [
  "配电系统图",
  "目录",
  "设计说明",
  "设备材料表",
  "平面图",
  "安装详图",
  "其他",
];
export const offline = (window as any).__offline as
  | {
      projects: Project[];
      topology: Record<string, string>;
      data: Record<string, string>;
    }
  | undefined;
export async function request(url: string, opts?: RequestInit) {
  const r = await fetch("/api/projects" + url, opts);
  const d = await r.json();
  if (!r.ok)
    throw Error(
      typeof d.detail === "string" ? d.detail : "操作失败，请检查数据",
    );
  return d;
}
export async function projects(): Promise<Project[]> {
  return offline
    ? offline.projects.map(
        (p) => JSON.parse(localStorage.getItem("ty-" + p.key) || "null") || p,
      )
    : request("");
}
export async function geometry(p: Project): Promise<Entity[]> {
  if (!offline) return request("/" + p.key + "/items");
  const data = offline.data[p.key];
  if (!data.startsWith("d100:")) return unpack(data);
  const items: Entity[] = await unpack(data.slice(5));
  // Decode cumulative integer hundredths per axis across all entities.
  const last = [0, 0];
  for (const item of items) {
    const points = item[2];
    for (let i = 0; i < points.length; i++) {
      const axis = i % 2;
      last[axis] += points[i];
      points[i] = last[axis] / 100;
    }
  }
  return items;
}
export async function unpack(value: string) {
  const bytes = Uint8Array.from(atob(value), (x) => x.charCodeAt(0));
  return new Response(
    new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip")),
  ).json();
}
export async function persist(p: Project): Promise<Project> {
  if (!offline)
    return request("/" + p.key, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ sheets: p.sheets, revision: p.revision }),
    });
  localStorage.setItem("ty-" + p.key, JSON.stringify(p));
  return p;
}
export const pad = (n: number) => String(n).padStart(2, "0");
export const state = (s: Sheet) =>
  s.excluded
    ? "已排除"
    : s.approved
      ? "已放行"
      : s.issues.length
        ? "待复核"
        : "自检通过";
export function intersect(a: Rect, b: Rect) {
  return (
    Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) *
    Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]))
  );
}
export function download(name: string, data: unknown) {
  const link = document.createElement("a");
  link.download = name;
  link.href = URL.createObjectURL(
    new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
  );
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 3000);
}
