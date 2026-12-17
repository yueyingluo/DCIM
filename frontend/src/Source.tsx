import { useEffect, useRef, useState, type RefObject } from "react";
import {
  ZoomIn,
  ZoomOut,
  Maximize,
  Eye,
  EyeOff,
  LocateFixed,
  ArrowUpRight,
} from "lucide-react";
import { type Sheet, type Rect } from "./model";
import { type Drawing, view, surface, paint } from "./render";
import { type Evidence, type Device } from "./topologyModel";

import type { Capture } from "./Assistant";
interface Props {
  capture?: RefObject<Capture | null>;
  point: Evidence;
  sheet: Sheet;
  drawing?: Drawing;
  nodes: Device[];
  active: string;
  neighbors: Set<string>;
  pick: (id: string) => void;
  open: (s: Sheet) => void;
  compact?: boolean;
}
export function Source({
  capture,
  point,
  sheet,
  drawing,
  nodes,
  active,
  neighbors,
  pick,
  open,
  compact,
}: Props) {
  const canvas = useRef<HTMLCanvasElement>(null),
    hits = useRef<{ id: string; x: number; y: number; w: number; h: number }[]>(
      [],
    );
  const [show, toggle] = useState(true);
  const [cam, set] = useState({ x: 0, y: 0, z: 1, fit: false });
  const drag = useRef<
    { x: number; y: number; ox: number; oy: number } | undefined
  >(undefined);
  useEffect(
    () => set({ x: 0, y: 0, z: 1, fit: false }),
    [point.x, point.y, point.sheet],
  );
  const zoom = (factor: number, x = 0, y = 0) =>
    set((old) => {
      const z = Math.max(0.04, Math.min(35, old.z * factor));
      return {
        ...old,
        z,
        x: x + ((old.x - x) * z) / old.z,
        y: y + ((old.y - y) * z) / old.z,
      };
    });
  useEffect(() => {
    const el = canvas.current!;
    function wheel(e: WheelEvent) {
      e.preventDefault();
      zoom(
        e.deltaY > 0 ? 0.82 : 1.22,
        e.offsetX - el.clientWidth / 2,
        e.offsetY - el.clientHeight / 2,
      );
    }
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, []);
  useEffect(() => {
    const el = canvas.current!;
    function draw() {
      if (!drawing) return;
      const { c, w, h } = surface(el);
      if (!w || !h) return;
      const k = Math.max(0.036, Math.min(w / 12600, h / 7200));
      const x = point.x + (w * 0.13) / k,
        y = point.y;
      const rect: Rect = cam.fit
        ? sheet.bounds
        : [x - w / 2 / k, y - h / 2 / k, x + w / 2 / k, y + h / 2 / k];
      const v = view(rect, w, h, cam, cam.fit ? 12 : 0);
      const box = [...v.world(0, 0), ...v.world(w, h)] as Rect;
      const entries = drawing.select(box);
      paint(c, entries, v, sheet.bounds);
      // Render CAD only, before any derived markers and inferred edges.
      if (capture)
        capture.current = () => {
          const ratio = Math.min(2, 1600 / Math.max(w, h));
          const image = document.createElement("canvas");
          image.width = Math.round(w * ratio);
          image.height = Math.round(h * ratio);
          const context = image.getContext("2d")!;
          context.fillStyle = "white";
          context.fillRect(0, 0, image.width, image.height);
          context.scale(ratio, ratio);
          paint(context, entries, v, sheet.bounds);
          return image.toDataURL("image/png");
        };
      hits.current = [];
      if (!show) return;
      const marks = new Map<
        string,
        { id: string; x: number; y: number; w: number; h: number }
      >();
      const text = new Map(
        entries.filter((a) => a.e[3]).map((a) => [a.e[2].join(","), a.e]),
      );
      for (const node of nodes) {
        const refs = node.refs.filter((r) => r.sheet === sheet.id);
        if (!refs.length && node.id !== active) continue;
        const r =
          node.id === active
            ? point
            : refs.find((r) => r.text === node.id) || refs[0];
        const [px, py] = v.point(r.x, r.y);
        const item = text.get([r.x, r.y].join(","));
        const height = Math.max(12, (item?.[1] || 280) * v.k * 1.55);
        const width = item
          ? Math.max(16, height * 0.68 * r.text.length * (item[5] || 1))
          : height;
        const hit = {
          id: node.id,
          x: px - 4,
          y: py - height * 0.8,
          w: width + 8,
          h: height + 5,
        };
        if (px + width < 0 || py + height < 0 || px > w || py > h) continue;
        hits.current.push(hit);
        const key = px + "," + py;
        if (node.id === active || !marks.has(key)) marks.set(key, hit);
      }
      const [ax, ay] = v.point(point.x, point.y);
      if (!compact) {
        c.save();
        c.setLineDash([6, 5]);
        c.strokeStyle = "#3474d1";
        c.lineWidth = 1.6;
        for (const a of marks.values())
          if (neighbors.has(a.id)) {
            c.beginPath();
            c.moveTo(ax, ay);
            c.lineTo(a.x + 4, a.y + a.h * 0.7);
            c.stroke();
          }
        c.restore();
      }
      for (const m of marks.values()) {
        const color =
          m.id === active
            ? "#e27712"
            : neighbors.has(m.id)
              ? "#3375d5"
              : "#079788";
        c.fillStyle = color + "15";
        c.strokeStyle = color;
        c.lineWidth = m.id === active ? 2.4 : 1;
        c.beginPath();
        c.roundRect(m.x, m.y, m.w, m.h, 4);
        c.fill();
        c.stroke();
      }
      c.beginPath();
      c.arc(ax, ay, 5, 0, Math.PI * 2);
      c.fillStyle = "#ea871a";
      c.fill();
    }
    const obs = new ResizeObserver(draw);
    obs.observe(el);
    draw();
    return () => {
      obs.disconnect();
      if (capture) capture.current = null;
    };
  }, [
    cam,
    show,
    active,
    drawing,
    nodes,
    point,
    neighbors,
    sheet,
    compact,
    capture,
  ]);
  return (
    <div className="cadBox">
      <div className="cadTools">
        <button onClick={() => open(sheet)} title={sheet.title}>
          #{sheet.seq} {sheet.number.split("-").slice(-2).join("-")}
          <ArrowUpRight />
        </button>
        <span className="spacer" />
        <button title="隐藏或显示识别框" onClick={() => toggle(!show)}>
          {show ? <Eye /> : <EyeOff />}
        </button>
        <button
          title="整张图"
          onClick={() => set({ x: 0, y: 0, z: 1, fit: true })}
        >
          <Maximize />
        </button>
        <button
          title="回到定位点"
          onClick={() => set({ x: 0, y: 0, z: 1, fit: false })}
        >
          <LocateFixed />
        </button>
        <button title="缩小" onClick={() => zoom(0.72)}>
          <ZoomOut />
        </button>
        <button title="放大" onClick={() => zoom(1.4)}>
          <ZoomIn />
        </button>
      </div>
      <canvas
        ref={canvas}
        onPointerDown={(e) => {
          drag.current = { x: e.clientX, y: e.clientY, ox: cam.x, oy: cam.y };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (d)
            set({
              ...cam,
              x: d.ox + e.clientX - d.x,
              y: d.oy + e.clientY - d.y,
            });
        }}
        onPointerCancel={() => (drag.current = undefined)}
        onPointerUp={(e) => {
          const d = drag.current;
          drag.current = undefined;
          if (!d || Math.hypot(d.x - e.clientX, d.y - e.clientY) > 4) return;
          const { offsetX: x, offsetY: y } = e.nativeEvent;
          const group = hits.current.filter(
            (r) =>
              x >= r.x - 3 &&
              x <= r.x + r.w + 3 &&
              y >= r.y - 4 &&
              y <= r.y + r.h + 4,
          );
          if (group.length)
            pick(
              group[
                (group.findIndex((r) => r.id === active) + 1) % group.length
              ].id,
            );
        }}
      />
      <div className="cadHint">
        {compact
          ? point.text
          : show
            ? "橙色为选中位置 · 蓝色虚线表示关联，非原图导线 · 重叠位置可重复点击"
            : "滚轮缩放 · 拖动平移"}
        　·　图元 {point.handle}
      </div>
    </div>
  );
}
