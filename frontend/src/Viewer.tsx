import { useState, useLayoutEffect, useMemo, useRef } from "react";
import {
  Minus,
  Plus,
  Maximize,
  Scan,
  Download,
  Hand,
  MousePointer2,
  RotateCcw,
  Expand,
  Shrink,
} from "lucide-react";
import { Drawing, expand, paint, surface, union, view } from "./render";
import { pad, type Rect, type Sheet } from "./model";

function useCanvas(paintFn: (cv: HTMLCanvasElement) => void, deps: unknown[]) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const cv = ref.current!;
    let frame = 0;
    const resize = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => paintFn(cv));
    });
    resize.observe(cv);
    paintFn(cv);
    return () => {
      resize.disconnect();
      cancelAnimationFrame(frame);
    };
  }, deps);
  return ref;
}
export function MapView({
  sheets,
  current,
  choose,
}: {
  sheets: Sheet[];
  current: Sheet;
  choose: (s: Sheet) => void;
}) {
  const [l, t, r, b] = union(sheets.map((s) => s.bounds)),
    w = r - l,
    h = b - t;
  return (
    <svg
      className="map"
      viewBox={[-w * 0.02, -h * 0.02, w * 1.04, h * 1.04].join(" ")}
    >
      {sheets.map((s) => {
        const [x, y, a, z] = s.bounds;
        return (
          <rect
            key={s.id}
            onClick={() => choose(s)}
            x={x - l + 0.009 * (a - x)}
            y={y - t}
            width={(a - x) * 0.982}
            height={z - y}
            fill={s.id === current.id ? "#078676" : "#e1e8ed"}
            stroke={s.id === current.id ? "#046857" : "#a4b4c1"}
            strokeWidth={w / 390}
          >
            <title>{s.title}</title>
          </rect>
        );
      })}
    </svg>
  );
}
const initial = { x: 0, y: 0, z: 1 };
export function Viewer({
  drawing,
  s,
  all,
  mode,
  select,
  bounds,
  onBounds,
  wide,
  setWide,
}: {
  drawing: Drawing;
  s: Sheet;
  all: Sheet[];
  mode: string;
  select: (s: Sheet) => void;
  bounds: Rect;
  onBounds: (r: Rect) => void;
  wide: boolean;
  setWide: (v: boolean) => void;
}) {
  const overview = mode === "map",
    editing = mode === "crop" || mode === "add";
  const [cam, setCam] = useState(initial),
    [pan, setPan] = useState(!editing);
  const [mono, setMono] = useState(false);
  const drag = useRef<{
    x: number;
    y: number;
    corner: number;
    base: Rect;
  } | null>(null);
  const box = useMemo(
    () =>
      overview || mode === "add"
        ? expand(union(all.map((o) => o.bounds)), 0.09)
        : editing
          ? expand(s.bounds, 0.25)
          : s.bounds,
    [s, mode, all],
  );
  const entries = useMemo(
    () =>
      drawing
        .select(box)
        .filter((a) => overview || editing || !s.outside?.includes(a.e[0])),
    [box, drawing, overview, editing, s],
  );
  const transform = useRef(view(box, 1, 1));
  const ref = useCanvas(
    (cv) => {
      const { c, w, h } = surface(cv);
      if (w < 70 || h < 70) return;
      const v = view(box, w, h, cam, overview ? 35 : 32);
      transform.current = v;
      const [l, t, r, b] = box;
      const [x, y] = v.point(l, t),
        [u, z] = v.point(r, b);
      c.fillStyle = "white";
      c.shadowColor = "#2e455327";
      c.shadowBlur = 18;
      c.shadowOffsetY = 4;
      const m = editing ? 0 : Math.min(15 * cam.z, 36);
      c.fillRect(x - m, y - m, u - x + m * 2, z - y + m * 2);
      c.shadowColor = "transparent";
      const [i, j] = v.world(0, 0),
        [a, d] = v.world(w, h);
      paint(
        c,
        entries.filter(
          ({ rect: q }) => q[0] < a && q[1] < d && q[2] > i && q[3] > j,
        ),
        v,
        box,
        overview,
        mono,
      );
      if (overview || editing) {
        for (const item of editing ? [s] : all) {
          const region = editing ? bounds : item.bounds;
          const [x, y] = v.point(region[0], region[1]),
            [a, b] = v.point(region[2], region[3]);
          const chosen = editing || item.id === s.id;
          if (editing) {
            c.fillStyle = "#20344640";
            c.beginPath();
            c.rect(0, 0, w, h);
            c.rect(x, y, a - x, b - y);
            c.fill("evenodd");
          }
          c.strokeStyle = chosen
            ? "#008875"
            : item.excluded
              ? "#999"
              : item.issues.length && !item.approved
                ? "#d99a3a"
                : "#5799bb";
          c.lineWidth = chosen ? 2 : 1;
          c.strokeRect(x, y, a - x, b - y);
          if (editing) {
            for (const xx of [x, a])
              for (const yy of [y, b]) {
                c.fillStyle = "white";
                c.fillRect(xx - 5, yy - 5, 10, 10);
                c.strokeRect(xx - 5, yy - 5, 10, 10);
              }
          } else {
            c.fillStyle = c.strokeStyle;
            c.globalAlpha = chosen ? 0.24 : 0.07;
            c.fillRect(x, y, a - x, b - y);
            c.globalAlpha = 1;
            if (a - x > 25 && b - y > 14) {
              c.fillRect(x, y, 21, 14);
              c.fillStyle = "white";
              c.font = "10px Arial";
              c.fillText(pad(item.seq), x + 4, y + 11);
            }
          }
        }
      }
    },
    [drawing, cam, box, bounds, mono, all, s],
  );
  function zoom(f: number, x = 0, y = 0) {
    setCam((old) => {
      const z = Math.max(0.22, Math.min(old.z * f, 150));
      return {
        z,
        x: x + ((old.x - x) * z) / old.z,
        y: y + ((old.y - y) * z) / old.z,
      };
    });
  }
  function exportImage() {
    const [x, y, a, b] = bounds,
      scale = 4400 / Math.max(a - x, b - y);
    const cv = document.createElement("canvas");
    cv.width = Math.ceil((a - x) * scale) + 60;
    cv.height = Math.ceil((b - y) * scale) + 60;
    const c = cv.getContext("2d")!;
    c.fillStyle = "white";
    c.fillRect(0, 0, cv.width, cv.height);
    paint(
      c,
      drawing.select(bounds).filter((a) => !s.outside?.includes(a.e[0])),
      view(bounds, cv.width, cv.height, initial, 30),
      bounds,
      false,
      mono,
    );
    const link = document.createElement("a");
    link.download = pad(s.seq) + "-" + s.title + ".png";
    link.href = cv.toDataURL();
    link.click();
  }
  return (
    <div className="viewer">
      <canvas
        className="drawing"
        ref={ref}
        style={{ cursor: editing && !pan ? "crosshair" : "grab" }}
        onWheel={(e) => {
          const cv = e.currentTarget;
          zoom(
            Math.exp(-Math.max(-200, Math.min(200, e.deltaY)) * 0.002),
            e.nativeEvent.offsetX - cv.clientWidth / 2,
            e.nativeEvent.offsetY - cv.clientHeight / 2,
          );
        }}
        onPointerDown={(e) => {
          const { offsetX: x, offsetY: y } = e.nativeEvent;
          const v = transform.current;
          let corner = -1;
          if (editing && !pan) {
            corner = 4;
            for (let i = 0; i < 4; i++) {
              const [a, b] = v.point(
                bounds[(i % 2) * 2],
                bounds[i < 2 ? 1 : 3],
              );
              if (Math.hypot(a - x, b - y) < 18) corner = i;
            }
          }
          drag.current = { x, y, corner, base: bounds };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d || !e.buttons) return;
          if (d.corner < 0) {
            setCam((o) => ({
              ...o,
              x: o.x + e.movementX,
              y: o.y + e.movementY,
            }));
            return;
          }
          const v = transform.current,
            [x, y] = v.world(e.nativeEvent.offsetX, e.nativeEvent.offsetY);
          const r: Rect = [...d.base];
          if (d.corner === 4) {
            const [i, j] = v.world(d.x, d.y);
            r[0] = Math.min(x, i);
            r[1] = Math.min(y, j);
            r[2] = Math.max(i, x);
            r[3] = Math.max(j, y);
          } else {
            r[(d.corner % 2) * 2] = x;
            r[d.corner < 2 ? 1 : 3] = y;
          }
          if ((r[2] - r[0]) * v.k > 8 && (r[3] - r[1]) * v.k > 8)
            onBounds(r.map(Math.round) as Rect);
        }}
        onPointerUp={(e) => {
          const d = drag.current;
          drag.current = null;
          if (
            overview &&
            d &&
            Math.hypot(
              d.x - e.nativeEvent.offsetX,
              d.y - e.nativeEvent.offsetY,
            ) < 4
          ) {
            const [x, y] = transform.current.world(d.x, d.y);
            const found = all.find(
              ({ bounds: [l, t, r, b] }) =>
                x >= l && x <= r && y >= t && y <= b,
            );
            if (found) select(found);
          }
        }}
        onPointerCancel={() => (drag.current = null)}
        onDoubleClick={() => zoom(1.5)}
      />
      <div className="tools">
        <button
          title={editing ? "切换平移或框选" : "平移"}
          className="active"
          onClick={() => editing && setPan(!pan)}
        >
          {pan ? <Hand /> : <MousePointer2 />}
        </button>
        <i />
        <button title="缩小" onClick={() => zoom(0.8)}>
          <Minus />
        </button>
        <button className="percent" onClick={() => setCam(initial)}>
          {Math.round(100 * cam.z)}%
        </button>
        <button title="放大" onClick={() => zoom(1.25)}>
          <Plus />
        </button>
        <i />
        <button title="适应窗口" onClick={() => setCam(initial)}>
          <Scan />
        </button>
        <button title="专注模式" onClick={() => setWide(!wide)}>
          {wide ? <Shrink /> : <Expand />}
        </button>
        {editing ? (
          <button
            title="恢复原始范围"
            onClick={() => {
              onBounds(s.original);
              setCam(initial);
            }}
          >
            <RotateCcw />
          </button>
        ) : (
          !overview && (
            <button title="导出高清 PNG" onClick={exportImage}>
              <Download />
            </button>
          )
        )}
      </div>
      <button
        className="ink"
        title="切换线稿颜色"
        onClick={() => setMono(!mono)}
      >
        <span style={{ background: mono ? "#23374b" : "#078778" }} />
        {mono ? "单色" : "双色"}
      </button>
      {overview && <span className="tip">点击图框进入单张预览</span>}
      {editing && (
        <span className="tip">
          {pan
            ? "拖动画布，点击手型切换框选"
            : "拖动四角调整范围，或拖出新选区"}
        </span>
      )}
    </div>
  );
}
