import { useState, useMemo, useEffect, useRef } from "react";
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
import { type Study, type Route } from "./power";
import { regions, branchLayout, type Spot } from "./branchLayout";
// Preserve the differentiating circuit suffix in long CAD tags.
const fit = (label: string, units: number) => {
  const chars = [...label];
  const size = (c: string) =>
    c.charCodeAt(0) > 255 ? 1 : /[MW]/.test(c) ? 0.9 : 0.65;
  if (chars.reduce((sum, c) => sum + size(c), 0) <= units) return label;
  let tail = "",
    used = 1;
  for (const c of chars.reverse()) {
    if (used + size(c) > units) break;
    used += size(c);
    tail = c + tail;
  }
  return "…" + tail;
};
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

  const [all, overview] = useState(false);
  const [fitAll, fitWindow] = useState(false);
  const parts = useMemo(() => regions(net), [net]);
  const part = all ? undefined : parts.find((p) => p.has(selected));
  const { spots, lines, width, height, counts } = useMemo(
    () =>
      branchLayout(
        !part || parts.length === 1
          ? net
          : {
              ...net,
              nodes: net.nodes.filter((n) => part.has(n.id)),
              active: net.active.filter((e) => part.has(e.source)),
              pending: net.pending.filter((e) => part.has(e.source)),
            },
        full,
      ),
    [net, full, part, parts],
  );
  const target = useRef<SVGGElement>(null);
  useEffect(() => {
    if (!spots.has(selected)) show(true);
  }, [selected]);
  useEffect(() => {
    target.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [selected, spots]);
  const { now, faults, lost, reduced } = result;
  const paths = focus
    ? [focus]
    : now.paths.get(selected)?.filter((p) => !p.reserve) || [];
  const lit = new Set(paths.flatMap((p) => p.edges)),
    travel = new Set(paths.flatMap((p) => p.path));
  const bad = new Set(lost),
    less = new Set(reduced);
  const ink = (k: string) =>
    faults.has(k) || bad.has(k)
      ? "#bf4244"
      : less.has(k)
        ? "#b76d0a"
        : travel.has(k)
          ? "#007f74"
          : "#506780";
  function wire(line: (typeof lines)[number], i: number) {
    const d = line.points
      .map(({ x, y }, i) => (i ? "L" : "M") + x + " " + y)
      .join(" ");
    const { x, y } = line.points[Math.floor(line.points.length / 2)];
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
            <circle cx={x} cy={y} r={7} stroke={color} fill="white" />
            <path
              stroke={color}
              strokeWidth={2.4}
              d={
                "M" +
                (x - 4) +
                " " +
                (y + 4) +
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
    const chosen = selected === id;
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
      n.kind === "市电"
        ? UtilityPole
        : ["柴发进线", "柴油发电机"].includes(n.kind)
          ? Factory
          : n.kind === "UPS"
            ? Zap
            : n.kind === "列头柜"
              ? Server
              : n.kind === "蓄电池"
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
              : ["柴发进线", "柴油发电机"].includes(n.kind)
                ? net.active.some(
                    (e) => e.source === id && now.closed.has(e.target),
                  )
                  ? "应急投入"
                  : "进线分闸"
                : offline
                  ? "无有效路径"
                  : counts.has(id)
                    ? counts.get(id) + " 组电池"
                    : n.attrs.容量 || n.attrs.电压 || n.kind;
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
        ref={chosen ? target : undefined}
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
          {fit(label, bar ? 15 : tiny ? 7 : w < 140 ? 5.9 : 7.6)}
        </text>
        {!tiny && (
          <text
            x={w < 120 ? 10 : 7}
            y={16}
            fontSize="11.7"
            textAnchor="middle"
            fill={offline || unresolved || less.has(id) ? color : "#677d8c"}
          >
            {fit(hint, 9)}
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
        {parts.length > 1 && (
          <select
            aria-label="查看支路"
            style={{ maxWidth: 180 }}
            value={part ? parts.indexOf(part) : -1}
            onChange={(e) => {
              const next = parts[Number(e.target.value)];
              overview(!next);
              if (next) pick([...next][0]);
            }}
          >
            <option value={-1}>全部支路 · {net.nodes.length} 台</option>
            {parts.map((p, i) => (
              <option key={i} value={i}>
                {i + 1} · {nameOf(net.index.get([...p][0])!)}（{p.size}）
              </option>
            ))}
          </select>
        )}
        <span className="spacer" />
        <span
          className={faults.size ? "operating simulated" : "operating"}
          role="status"
        >
          {faults.size ? "模拟中 · " + faults.size + " 处停运" : "设计工况"}
        </span>
        <span className="spacer" />
        <button title="缩小" onClick={() => scale(Math.max(0.3, zoom - 0.2))}>
          <Minus />
        </button>
        <button
          title="适应窗口"
          onClick={() => {
            fitWindow(true);
            scale(1);
          }}
        >
          <Maximize2 />
        </button>
        <button
          title="放大"
          onClick={() => {
            fitWindow(false);
            scale(Math.min(2.6, zoom + 0.2));
          }}
        >
          <Plus />
        </button>
      </div>
      <div className="scroller">
        <svg
          className="map diagram"
          viewBox={"0 0 " + width + " " + height}
          style={{
            width:
              full && !fitAll
                ? zoom * 100 + "%"
                : "min(" +
                  zoom * 100 +
                  "%, " +
                  (width * 100 * zoom) / height +
                  "cqh)",
            minWidth: fitAll ? 0 : Math.max(320, width * 0.76) * zoom,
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
