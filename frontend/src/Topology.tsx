import { useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUpRight,
  Check,
  ChevronRight,
  Download,
  GitFork,
  Scan,
  Search,
  Unplug,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  download,
  offline,
  type Project,
  type Sheet,
  type Rect,
} from "./model";
import { paint, surface, view, type Drawing } from "./render";
import {
  graph,
  decide,
  type Graph,
  type Evidence,
  type Link,
} from "./topologyModel";
import "./topology.css";

interface Props {
  p: Project;
  drawing?: Drawing;
  open: (s: Sheet) => void;
}
function Source({ point, drawing, p, open }: Props & { point: Evidence }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [z, zoom] = useState(1);
  const sheet = p.sheets.find((s) => s.id === point.sheet)!;
  useEffect(() => {
    const el = canvas.current!;
    function draw() {
      if (!drawing) return;
      const { c, w, h } = surface(el);
      if (!w || !h) return;
      const { x, y } = point;
      const k = z * Math.max(0.037, w / 10600);
      const box: Rect = [
        x - (w * 0.36) / k,
        y - (h * 0.53) / k,
        x + (w * 0.64) / k,
        y + (h * 0.47) / k,
      ];
      const v = view(box, w, h);
      paint(c, drawing.select(box), v, sheet.bounds);
      c.beginPath();
      c.arc(v.x + x * k, v.y + y * k, 10, 0, 2 * Math.PI);
      c.fillStyle = "#ffac3345";
      c.fill();
      c.strokeStyle = "#ec8308";
      c.lineWidth = 2;
      c.stroke();
    }
    const observer = new ResizeObserver(draw);
    observer.observe(el);
    return () => observer.disconnect();
  }, [drawing, point, sheet, z]);
  return (
    <div className="sourceBox">
      <div>
        <button onClick={() => open(sheet)}>
          #{point.seq} · {point.number.split("-").slice(-2).join("-")}{" "}
          <ArrowUpRight />
        </button>
        <small>图元 {point.handle}</small>
        <span className="spacer" />
        <button title="缩小" onClick={() => zoom(Math.max(0.1, z / 1.5))}>
          <ZoomOut />
        </button>
        <button title="放大" onClick={() => zoom(Math.min(6, z * 1.5))}>
          <ZoomIn />
        </button>
      </div>
      <canvas ref={canvas} />
    </div>
  );
}
const short = (s: string) => s.split(" / ").slice(-2).join(" / ");
const tabs = ["连接关系", "原图定位", "跨图拼接"];
export function Topology(props: Props) {
  const { p } = props;
  const [g, set] = useState<Graph>(),
    [err, error] = useState(""),
    [busy, saving] = useState(false);
  const [id, pick] = useState(""),
    [mode, tab] = useState(0),
    [kind, filter] = useState(""),
    [q, search] = useState(""),
    [eid, edge] = useState(""),
    [idx, locate] = useState(0);
  useEffect(() => {
    graph(p)
      .then(set)
      .catch((e) => error(e.message));
  }, [p]);
  if (!g) return <div className="empty">{err || "正在核对图元与回路…"}</div>;
  if (!g.nodes.length)
    return (
      <div className="empty">
        当前图纸没有可识别的配电设备，请检查分类和排除状态。
      </div>
    );
  const byId = new Map(g.nodes.map((n) => [n.id, n]));
  const n = byId.get(id) || byId.get("10kV · A") || g.nodes[0];
  const list = g.nodes.filter(
    (x) =>
      (!kind || x.kind === kind) &&
      [x.id, x.kind, ...Object.values(x.attrs)]
        .join(" ")
        .toLowerCase()
        .includes(q.trim().toLowerCase()),
  );
  const cross = g.edges
    .filter((e) => e.cross || e.status !== "inferred")
    .sort(
      (a, b) => Number(b.status === "pending") - Number(a.status === "pending"),
    );
  const waiting = cross.filter(
    (e) => e.status === "pending" && !g.decisions[e.id],
  );
  const link = cross.find((e) => e.id === eid) || cross[0];
  const review = mode === 2 && link;
  const refs = review ? link.refs : n.refs;
  const ref = refs[idx] || refs[0];
  const active = g.edges.filter(
    (e) =>
      g.decisions[e.id] === "accept" ||
      (!g.decisions[e.id] && e.status !== "pending"),
  );
  const label = (e: Link) =>
    g.decisions[e.id] === "accept"
      ? "已确认"
      : g.decisions[e.id] === "reject"
        ? "已排除"
        : e.status === "pending"
          ? "待核对"
          : e.status === "matched"
            ? "已匹配"
            : "推断";
  const choose = (key: string) => {
    pick(key);
    locate(0);
    tab(g.edges.length ? 0 : 1);
  };
  const inspect = (e: Link) => {
    edge(e.id);
    tab(2);
    locate(0);
  };
  const save = async (action: "accept" | "reject" | "reset") => {
    saving(true);
    error("");
    try {
      set({ ...g, decisions: await decide(p, g.decisions, link.id, action) });
    } catch (e) {
      error((e as Error).message);
    } finally {
      saving(false);
    }
  };
  function row(e: Link) {
    const other = byId.get(e.source === n.id ? e.target : e.source)!;
    return (
      <button
        key={e.id}
        title={e.reason}
        onClick={() => {
          choose(other.id);
          search("");
          filter("");
        }}
      >
        <strong>{short(other.id)}</strong>
        <small>
          {other.attrs.用途 || other.kind}{" "}
          {other.attrs.正常状态 && other.attrs.正常状态 !== "未知"
            ? other.attrs.正常状态
            : ""}
        </small>
      </button>
    );
  }
  const adjacent = active.filter((e) => e.source === n.id || e.target === n.id);
  const up = adjacent.filter(
      (e) => e.direction === "forward" && e.target === n.id,
    ),
    down = adjacent.filter(
      (e) => e.direction === "forward" && e.source === n.id,
    ),
    tie = adjacent.filter((e) => e.direction === "both");
  const unresolved = waiting.filter((e) => [e.source, e.target].includes(n.id));
  const reviewed = p.sheets.filter(
    (s) => g.sheets.includes(s.id) && s.approved,
  ).length;
  const otherPage =
    refs.find((r) => r.sheet !== ref.sheet && r.number.endsWith("-SP-06")) ??
    refs.find((r) => r.sheet !== ref.sheet);
  const conflicts =
    review && link.status === "pending"
      ? refs.filter((r) => r.number.endsWith("-SP-06")).map((r) => r.text)
      : [];
  const summary = g.edges.length
    ? g.sheets.length +
      " / " +
      g.scope.length +
      " 张系统图参与建图 · 已放行 " +
      reviewed +
      " 张"
    : "仅识别标注候选，暂无可靠连线";
  return (
    <div className="topo">
      <div className="tbar">
        {tabs.map((t, i) => (
          <button
            key={t}
            aria-pressed={mode === i}
            disabled={i === 2 && !cross.length}
            onClick={() => {
              tab(i);
              locate(0);
            }}
          >
            {t}
            {i === 2 && !!waiting.length && <b>{waiting.length}</b>}
          </button>
        ))}
        <span className="spacer" />
        <small>{summary}</small>
        <button
          className="outline"
          onClick={() =>
            download(p.name + "-topology.json", {
              ...g,
              revision: p.revision,
              edges: active,
              withheld: g.edges.filter((e) => !active.includes(e)),
              approvedSheets: p.sheets
                .filter((s) => s.approved)
                .map((s) => s.id),
              scopeNote: summary + "；设计关系，含模板实例，非实时通电状态",
            })
          }
        >
          <Download />
          导出拓扑
        </button>
      </div>
      <div className="tgrid">
        <div className="inventory">
          {review ? (
            <>
              <h3>跨图关系 · {cross.length}</h3>
              <small>待核对的连接暂不纳入拓扑</small>
              <div className="tlist">
                {cross.map((e) => (
                  <button
                    key={e.id}
                    aria-pressed={link === e}
                    onClick={() => inspect(e)}
                  >
                    <strong>
                      {e.source} <small>{label(e)}</small>
                    </strong>
                    → {short(e.target)}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <>
              <h3>
                {g.edges.length ? "设备与回路" : "标注候选"} · {list.length}
              </h3>
              <label>
                <Search />
                <input
                  aria-label="搜索设备"
                  value={q}
                  placeholder="搜索编号、用途或区域"
                  onChange={(e) => search(e.target.value)}
                />
              </label>
              <select value={kind} onChange={(e) => filter(e.target.value)}>
                <option value="">全部类型</option>
                {Array.from(new Set(g.nodes.map((x) => x.kind))).map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
              <div className="tlist">
                {list.map((x) => (
                  <button
                    key={x.id}
                    aria-pressed={n === x}
                    onClick={() => {
                      pick(x.id);
                      locate(0);
                    }}
                  >
                    <strong>{short(x.id)}</strong>
                    <small>
                      {x.kind} ·{" "}
                      {x.attrs.用途 || x.attrs.区域 || "#" + x.refs[0].seq}
                    </small>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
        <div className="stage">
          {review ? (
            <>
              <h3>
                {link.source} {link.direction === "both" ? "↔" : "→"}{" "}
                {short(link.target)}
              </h3>
              <p>
                {link.reason} · {label(link)}
                {conflicts.length > 0 && (
                  <>
                    <br />
                    干线表　{conflicts.join("　")}
                  </>
                )}
              </p>
              <Source {...props} point={ref} />
              {otherPage && <Source {...props} point={otherPage} />}
            </>
          ) : mode === 1 || !g.edges.length ? (
            <>
              <h3>{n.id}</h3>
              <Source {...props} point={ref} />
            </>
          ) : (
            <div className="network" key={n.id}>
              <p>设计连接 · 点击设备逐级查看，箭头表示设计方向</p>
              <h4>上游 · {up.length}</h4>
              <div>{up.map(row)}</div>
              <ArrowDown />
              <div className="focusNode">
                <GitFork />
                <strong>{short(n.id)}</strong>
                {n.kind}
              </div>
              <ArrowDown />
              <h4>下游 · {down.length}</h4>
              <div>{down.map(row)}</div>
              {!!tie.length && (
                <>
                  <h4>双向连接 · {tie.length}</h4>
                  <div>{tie.map(row)}</div>
                </>
              )}
              {unresolved.map((e) => (
                <button className="flag" key={e.id} onClick={() => inspect(e)}>
                  {e.reason} · 去核对 <ChevronRight />
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="facts">
          {review ? (
            <>
              <h3>复核连接</h3>
              <p>{link.reason}</p>
              <button
                className="primary"
                disabled={busy}
                onClick={() => save("accept")}
              >
                <Check />
                确认连接
              </button>{" "}
              <button
                className="outline"
                disabled={busy}
                onClick={() => save("reject")}
              >
                <Unplug />
                排除
              </button>
              {g.decisions[link.id] && (
                <p>
                  {label(link)} ·{" "}
                  <button disabled={busy} onClick={() => save("reset")}>
                    撤销操作
                  </button>
                </p>
              )}
              {err && <p role="alert">{err}</p>}
              <p>{offline ? "保存在当前浏览器" : "保存到当前图纸版本"}</p>
            </>
          ) : (
            <>
              <h3>{n.id}</h3>
              <p>
                {n.kind} · {g.edges.length ? "设计拓扑" : "标注候选"}
              </p>
              {Object.entries(n.attrs).map(([k, v]) => (
                <div className="pair" key={k}>
                  <small>{k}</small>
                  {v}
                </div>
              ))}
              {mode === 0 && !!g.edges.length && (
                <Source {...props} point={ref} />
              )}
            </>
          )}
          <h4>
            <Scan /> 原图证据 · {refs.length}
          </h4>
          {refs.map((r, i) => (
            <button
              className="proof"
              key={i}
              aria-pressed={ref === r}
              onClick={() => {
                locate(i);
                if (!review) tab(1);
              }}
            >
              <small>#{r.seq}</small>
              {r.text}
              <ChevronRight />
            </button>
          ))}
          {!review && adjacent.length > 0 && (
            <>
              <h4>连接依据</h4>
              {adjacent.map((e) => (
                <button
                  className="proof"
                  disabled={!cross.includes(e)}
                  key={e.id}
                  onClick={() => inspect(e)}
                >
                  {short(n.id === e.source ? e.target : e.source)} · {e.reason}
                </button>
              ))}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
