import { useState, useEffect } from "react";
import {
  BatteryCharging,
  CircuitBoard,
  Factory,
  Power,
  Server,
  UtilityPole,
  Zap,
  Minus,
  Plus,
  Maximize2,
} from "lucide-react";
import { type Network, nameOf } from "./topologyModel";
import {
  GRID,
  GEN,
  HIGH,
  MAIN,
  BUS,
  BYPASS,
  cabinet,
  feeder,
  ups,
  type Study,
  type Route,
} from "./power";
type Spot = {
  x: number;
  y: number;
  w: number;
  h: number;
  bar?: boolean;
  label?: string;
};
function layout(full: boolean) {
  const spots = new Map<string, Spot>();
  const put = (
    key: string,
    x: number,
    y: number,
    w = 152,
    h = 48,
    label?: string,
    bar = false,
  ) => spots.set(key, { x, y, w, h, label, bar });
  put(GRID, 310, 44, 186, 52, "市电 1A");
  put(GEN, 680, 44, 186, 52, "柴发备用");
  if (full) {
    put("1AH01A", 310, 119, 138, 32);
    put("1AH02A", 310, 177, 138, 32);
    put("1AH04A", 680, 177, 138, 32);
  }
  const hv = full ? 234 : 117;
  put(HIGH, 495, hv, 456, 24, "10 kV  ·  A 段", true);
  put("1AH12A", 836, hv, 132, 32, "母联 · A");
  if (full) {
    put("1AH05A", 495, hv + 54, 134, 32);
    put("1AK-01A", 495, hv + 110, 134, 32);
  }
  const tx = hv + (full ? 177 : 67);
  put("1TR-01A", 495, tx, 192, 52, "1TR-01A");
  if (full) put("01AN-01A", 495, tx + 72, 146, 32);
  const lv = tx + (full ? 133 : 68);
  put(MAIN, 489, lv, 830, 24, "0.4 kV  ·  主母线", true);
  put("01AN-02A", 885, lv - 57, 136, 31, "低压母联");
  const row = lv + (full ? 127 : 79);
  for (let i = 1; i <= 4; i++) {
    const x = 126 + (i - 1) * 208,
      tag = "01AN-" + String(i * 2 + 2).padStart(2, "0") + "A-";
    if (full) {
      put(tag + 1, x, lv + 54, 143, 32);
      put(tag + 2, x, row + 113, 143, 32);
    }
    put(ups(i), x, row, 165, 54);
    put(
      "CB-" + ups(i) + " / 总开关",
      x - 23,
      row + 58,
      119,
      26,
      "电池柜 0" + i,
    );
  }
  put(BYPASS, 926, row, 112, 39, "维护旁路");
  const bottom = row + (full ? 175 : 107);
  put(BUS, 492, bottom, 886, 24, "UPS 输出母线", true);
  for (let i = 1; i <= 8; i++) {
    const x = 72 + (i - 1) * 122;
    put(feeder(i), x, bottom + 58, 109, 31, feeder(i).replace("01AN-", ""));
    put(cabinet(i), x, bottom + 128, 113, 57, "RPPA-0" + i + "A");
  }
  return { spots, height: bottom + 175 };
}
export function BranchMap({
  net,
  selected,
  result,
  pick,
  focus,
}: {
  net: Network;
  selected: string;
  result: Study;
  pick: (id: string) => void;
  focus?: Route;
}) {
  const [full, show] = useState(false),
    [zoom, scale] = useState(1);

  useEffect(() => {
    if (!layout(false).spots.has(selected) && layout(true).spots.has(selected))
      show(true);
  }, [selected]);
  const { spots, height } = layout(full);
  const { now, faults, lost, reduced } = result;
  const paths = focus
    ? [focus]
    : now.paths.get(selected)?.filter((p) => !p.reserve) || [];
  const lit = new Set(paths.flatMap((p) => p.edges)),
    travel = new Set(paths.flatMap((p) => p.path));
  const bad = new Set(lost),
    less = new Set(reduced);
  const visible = new Set([...spots.keys()].filter((k) => net.index.has(k)));
  const lines: {
    a: string;
    b: string;
    ids: string[];
    mid: string[];
    pending: boolean;
  }[] = [];
  function walk(
    a: string,
    k: string,
    ids: string[],
    mid: string[],
    pending: boolean,
  ) {
    for (const e of [...net.active, ...net.pending]) {
      if (e.source !== k || ids.includes(e.id)) continue;
      const next = e.target,
        unresolved = pending || net.pending.includes(e);
      if (visible.has(next))
        lines.push({
          a,
          b: next,
          ids: [...ids, e.id],
          mid,
          pending: unresolved,
        });
      else if (!mid.includes(next) && mid.length < 6)
        walk(a, next, [...ids, e.id], [...mid, next], unresolved);
    }
  }
  for (const key of visible) walk(key, key, [], [], false);
  const ink = (k: string) =>
    faults.has(k) || bad.has(k)
      ? "#bf4244"
      : less.has(k)
        ? "#b76d0a"
        : travel.has(k)
          ? "#007f74"
          : "#506780";
  function wire(line: (typeof lines)[number], i: number) {
    const a = spots.get(line.a)!,
      b = spots.get(line.b)!;
    let x = a.bar
      ? Math.max(a.x - a.w / 2 + 10, Math.min(b.x, a.x + a.w / 2 - 10))
      : a.x;
    let u = b.bar
      ? Math.min(b.x + b.w / 2 - 8, Math.max(x, b.x - b.w / 2 + 8))
      : b.x;
    const sign = b.y > a.y ? 1 : -1;
    let y = a.y + (sign * a.h) / 2,
      v = b.y - (sign * b.h) / 2;
    let d = "M" + x + " " + y + " V" + (y + v) / 2 + " H" + u + " V" + v;
    if (a.y === b.y)
      d = "M" + (a.x + a.w / 2) + " " + a.y + " H" + (b.x - b.w / 2);
    if (line.a.startsWith("CB-"))
      d =
        "M" +
        (a.x - a.w / 2) +
        " " +
        a.y +
        " h-9 V" +
        b.y +
        " H" +
        (b.x - b.w / 2);
    if (line.a.startsWith("01UPS-") && b.y > a.y) {
      x = a.x + 58;
      d =
        "M" + x + " " + y + " V" + (v - 13) + " H" + (b.bar ? x : u) + " V" + v;
    }
    const hot = line.ids.some((id) => lit.has(id)),
      interrupted = [line.a, ...line.mid, line.b].some(
        (k) => !now.closed.has(k),
      );
    const fault = line.mid.some((k) => faults.has(k));
    const color = line.pending
      ? "#ce9027"
      : fault
        ? "#c23838"
        : interrupted
          ? "#aeb8c4"
          : hot
            ? ink(line.b)
            : "#acbecb";
    return (
      <g key={i}>
        <path
          d={d}
          stroke={color}
          strokeWidth={hot ? 2.8 : 1.65}
          fill="none"
          strokeLinejoin="round"
          strokeDasharray={interrupted || line.pending ? "5 5" : undefined}
        />
        {!!line.mid.length && (
          <g
            className="mapTarget"
            onClick={() => {
              show(true);
              pick(line.mid.find((k) => faults.has(k)) || line.mid[0]);
            }}
          >
            <title>{line.mid.join(" → ")}</title>
            <circle cx={x} cy={(v + y) / 2} r={7} stroke={color} fill="white" />
            <path
              stroke={color}
              strokeWidth={2.4}
              d={
                "M" +
                (x - 4) +
                " " +
                ((v + y) / 2 + 4) +
                " l" +
                (interrupted ? "10 -2" : "8 -8")
              }
            />
          </g>
        )}
      </g>
    );
  }
  function tile(id: string, s: Spot) {
    const n = net.index.get(id);
    if (!n) return null;
    const chosen =
      selected === id ||
      (selected.startsWith("CB-") &&
        selected.split(" / ")[0] === id.split(" / ")[0]);
    const unresolved = net.pending.some((e) => e.target === id);
    const offline = !now.paths.has(id);
    const color = unresolved ? "#ab6815" : ink(id);
    const bg = bad.has(id)
      ? "#fff0f0"
      : less.has(id) || unresolved
        ? "#fffaec"
        : chosen
          ? "#e0f5ef"
          : offline
            ? "#f1f4f7"
            : "#fff";
    const label = n.attrs.人工名称 || s.label || id;
    const { x, y, w, h } = s;
    const Icon =
      id === GRID
        ? UtilityPole
        : id === GEN
          ? Factory
          : n.kind === "UPS"
            ? Zap
            : n.kind === "列头柜"
              ? Server
              : id.startsWith("CB-")
                ? BatteryCharging
                : n.kind === "变压器"
                  ? CircuitBoard
                  : Power;
    const closed = now.closed.has(id);
    const hint = unresolved
      ? "待核对"
      : faults.has(id)
        ? "模拟停运"
        : bad.has(id)
          ? "完全停电"
          : result.batteryOnly.includes(id)
            ? "电池维持"
            : less.has(id)
              ? "冗余下降"
              : id === GEN
                ? now.closed.has("1AH04A")
                  ? "应急投入"
                  : "进线分闸"
                : offline
                  ? "无有效路径"
                  : n.attrs.容量 ||
                    n.attrs.电压 ||
                    (n.kind === "变压器" ? "变压器" : "列头柜");
    const tiny = h < 44,
      bar = s.bar;
    const stroke = chosen
      ? "#08796f"
      : unresolved
        ? "#dfa44b"
        : bad.has(id) || less.has(id) || travel.has(id)
          ? color
          : "#cedae3";
    return (
      <g
        key={id}
        className="mapTarget"
        role="button"
        tabIndex={0}
        aria-label={id}
        onKeyDown={(e) => {
          if (e.key === "Enter") pick(id);
        }}
        onClick={() => pick(id)}
        transform={"translate(" + x + " " + y + ")"}
      >
        <title>
          {nameOf(n)} · {hint}
        </title>
        <rect
          x={-w / 2}
          y={-h / 2}
          width={w}
          height={h}
          rx={bar ? 6 : 9}
          fill={
            bar
              ? bad.has(id)
                ? "#a33b46"
                : less.has(id)
                  ? "#925815"
                  : travel.has(id)
                    ? "#17665f"
                    : "#39546c"
              : bg
          }
          stroke={stroke}
          strokeWidth={chosen ? 2.7 : 1.2}
          strokeDasharray={unresolved ? "5 3" : undefined}
        />
        {!bar && (
          <Icon
            size={tiny ? 14 : 19}
            x={-w / 2 + (tiny ? 8 : 11)}
            y={tiny ? -7 : -10}
            color={color}
          />
        )}
        <text
          x={bar ? 0 : tiny ? 9 : w < 120 ? 11 : 7}
          y={tiny ? 4.5 : -2}
          fontSize={tiny ? 12.3 : w < 120 ? 12.8 : 15}
          textAnchor="middle"
          fontWeight="650"
          fill={bar ? "white" : color}
        >
          {label.length > (bar ? 40 : 15) ? label.slice(0, 13) + "…" : label}
        </text>
        {!tiny && (
          <text
            x={w < 120 ? 10 : 7}
            y={16}
            fontSize="11.7"
            textAnchor="middle"
            fill={offline || unresolved || less.has(id) ? color : "#677d8c"}
          >
            {hint}
          </text>
        )}
        {tiny && !bar && (
          <circle
            cx={w / 2 - 6}
            cy={-h / 2 + 5}
            r={3.8}
            fill={
              faults.has(id) || bad.has(id)
                ? "#c53e47"
                : closed
                  ? "#159b87"
                  : "#b3bdca"
            }
          />
        )}
      </g>
    );
  }
  return (
    <div className="mapWrap">
      <div className="canvasBar">
        <div className="seg">
          <button aria-pressed={!full} onClick={() => show(false)}>
            系统图
          </button>
          <button aria-pressed={full} onClick={() => show(true)}>
            展开开关
          </button>
        </div>
        <span className="spacer" />
        <span
          className={faults.size ? "operating simulated" : "operating"}
          role="status"
        >
          {faults.size ? "模拟中 · " + faults.size + " 处停运" : "设计工况"}
        </span>
        <span className="spacer" />
        <button title="缩小" onClick={() => scale(Math.max(0.7, zoom - 0.2))}>
          <Minus />
        </button>
        <button title="适应窗口" onClick={() => scale(1)}>
          <Maximize2 />
        </button>
        <button title="放大" onClick={() => scale(Math.min(2.6, zoom + 0.2))}>
          <Plus />
        </button>
      </div>
      <div className="scroller">
        <svg
          className="map diagram"
          viewBox={"0 0 1000 " + height}
          style={{
            width: full
              ? zoom * 100 + "%"
              : "min(" + zoom * 100 + "%, " + (100000 * zoom) / height + "cqh)",
            minWidth: 720 * zoom,
          }}
        >
          {lines.map(wire)}
          {Array.from(spots).map(([id, s]) => tile(id, s))}
        </svg>
      </div>
      <div className="keyline">
        <span>选中路径</span>
        <span>断开 / 未供电</span>
        <span>待核对或冗余下降</span>
        <span>完全停电</span>
      </div>
    </div>
  );
}
