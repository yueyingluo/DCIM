import { useState, useEffect } from "react";
import {
  Activity,
  ArrowUpRight,
  Check,
  ChevronRight,
  Download,
  FileSearch,
  GitFork,
  Link2,
  Plus,
  Search,
  Pencil,
  Undo2,
  X,
} from "lucide-react";
import { download, offline, type Sheet, type Project } from "./model";
import type { Drawing } from "./render";
import {
  initial,
  saveChanges,
  resolve,
  brief,
  nameOf,
  graph,
  isEnd,
  supply,
  type Changes,
  type Graph,
  type Link,
  type Evidence,
  type Device,
} from "./topologyModel";
import { Editor, type Form } from "./Correction";
import { Flow, Glyph } from "./Flow";
import { Source } from "./Source";
import "./topology.css";

interface Props {
  module: number;
  go: (module: number) => void;
  entry: string;
  p: Project;
  drawing?: Drawing;
  open: (s: Sheet) => void;
}
export function Topology({ module, go, entry, p, drawing, open }: Props) {
  const [g, set] = useState<Graph>(),
    [c, update] = useState<Changes>(),
    [busy, saving] = useState(false),
    [err, error] = useState(""),
    [note, notify] = useState("");
  const [id, select] = useState(""),
    [mode, tab] = useState(entry ? 1 : 0),
    [kind, filter] = useState(""),
    [q, search] = useState(""),
    [page, scope] = useState(entry);
  const [expanded, expand] = useState<Set<string>>(new Set());
  const [eid, edge] = useState(""),
    [focus, locate] = useState<Evidence>(),
    [form, edit] = useState<Form>(),
    [reviewFilter, queue] = useState("全部");
  useEffect(() => {
    let live = true;
    graph(p)
      .then((data) => {
        if (live) {
          update(initial(p, data));
          set(data);
        }
      })
      .catch((e) => error(e.message));
    return () => {
      live = false;
    };
  }, [p]);
  useEffect(() => {
    if (note) {
      const timer = setTimeout(() => notify(""), 2200);
      return () => clearTimeout(timer);
    }
  }, [note]);
  if (!g || !c)
    return <div className="empty">{err || "正在匹配设备与回路…"}</div>;
  if (!g.nodes.length)
    return (
      <div className="empty">没有识别到设备，请检查图纸分类和排除状态。</div>
    );
  const net = resolve(g, c);
  const { index, nodes, active, pending } = net;
  const n =
    index.get(id) ||
    nodes.find((x) => x.refs.some((r) => r.sheet === entry)) ||
    index.get("01UPS-01A") ||
    nodes[0];
  const list = nodes.filter(
    (x) =>
      (!page || x.refs.some((r) => r.sheet === page)) &&
      (!kind || kind === x.kind) &&
      [x.id, x.kind, ...Object.values(x.attrs)]
        .join(" ")
        .toLowerCase()
        .includes(q.trim().toLowerCase()),
  );
  const grouped = new Map<string, Device[]>();
  for (const node of list) {
    const key =
      node.attrs.区域 && node.attrs.柜号
        ? node.attrs.区域 + " / " + node.attrs.柜号
        : node.attrs.柜号 && node.attrs.柜号 !== node.id
          ? node.attrs.柜号
          : node.attrs.所属设备 || node.kind;
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key)!.push(node);
  }
  const check = module === 3,
    analysis = module === 2;
  const label = (e: Link) =>
    c.actions[e.id] === "accept"
      ? "已确认"
      : c.actions[e.id] === "reject"
        ? "已排除"
        : e.status === "pending"
          ? "待核对"
          : e.status === "matched"
            ? "已匹配"
            : e.status === "manual"
              ? "人工添加"
              : "推断";
  const cross = g.edges
    .filter((e) => e.cross || e.status !== "inferred")
    .sort(
      (a, b) =>
        Number(b.status === "pending") - Number(a.status === "pending") ||
        Number(b.target.includes("RPPA")) - Number(a.target.includes("RPPA")),
    );
  const filtered = cross.filter(
    (e) => reviewFilter === "全部" || label(e) === reviewFilter,
  );
  const link = filtered.find((e) => e.id === eid) || filtered[0];
  const review = module === 1 && mode === 2;
  const adjacent = active.filter((e) => [e.source, e.target].includes(n.id));
  const others = new Set(
    adjacent.map((e) => (e.source === n.id ? e.target : e.source)),
  );
  const related = pending.filter((e) => [e.source, e.target].includes(n.id));
  const activeIds = new Set(active.map((e) => e.id));
  const approved = p.sheets.filter(
    (s) => s.approved && g.sheets.includes(s.id),
  );
  const apply = async (next: Changes) => {
    saving(true);
    error("");
    try {
      update(await saveChanges(p, next));
      notify("已保存 · 追踪与校验已更新");
      edit(undefined);
    } catch (e) {
      error((e as Error).message);
    } finally {
      saving(false);
    }
  };
  const change = (e: Link, action: "accept" | "reject" | "reset") => {
    const next = structuredClone(c);
    next.connections = next.connections.filter(
      (x) =>
        x.replaces !== e.id && "manual:" + x.source + "→" + x.target !== e.id,
    );
    if (action === "reset" || e.status === "manual") delete next.actions[e.id];
    else next.actions[e.id] = action;
    if (e.status === "manual") {
      const pair = c.connections.find(
        (x) => x.source === e.source && x.target === e.target,
      );
      if (pair?.replaces) delete next.actions[pair.replaces];
    }
    apply(next);
  };
  const pick = (key: string) => {
    select(key);
    locate(undefined);
    if (!list.some((x) => x.id === key)) {
      search("");
      filter("");
    }
    if (page && !index.get(key)?.refs.some((r) => r.sheet === page)) scope("");
    if (review || check) {
      tab(0);
      go(1);
    }
  };
  const inspect = (e: Link) => {
    edge(e.id);
    queue("全部");
    locate(undefined);
    tab(2);
    go(1);
  };
  const show = (x: Device, r: Evidence) => {
    select(x.id);
    locate(r);
    scope(r.sheet);
    search("");
    filter("");
    tab(1);
    go(1);
  };
  const fed = supply(net);
  const gaps = nodes.filter((x) => isEnd(x) && !fed.has(x.id));
  const dangling = nodes.filter(
    (x) => x.attrs.待核 && !active.some((e) => e.source === x.id),
  );
  const unknown = nodes.filter((x) => x.attrs.正常状态 === "未知");
  const counts = new Map<string, number>();
  for (const e of active)
    if (e.direction === "forward")
      counts.set(e.target, (counts.get(e.target) || 0) + 1);
  const duplicate = nodes.filter(
    (x) =>
      (counts.get(x.id) || 0) > 1 &&
      ["列头柜", "末端负载", "出线去向"].includes(x.kind),
  );
  const unused = p.sheets.filter(
    (s) => g.scope.includes(s.id) && !g.sheets.includes(s.id),
  );
  const cad = (x: Device, r: Evidence, compact = false) => (
    <Source
      sheet={p.sheets.find((s) => s.id === r.sheet)!}
      point={r}
      drawing={drawing}
      nodes={compact ? [x] : list.includes(x) ? list : [x, ...list]}
      active={x.id}
      neighbors={others}
      pick={(key) => {
        if (!compact) pick(key);
      }}
      open={open}
      compact={compact}
    />
  );
  const point =
    focus && n.refs.includes(focus)
      ? focus
      : n.refs.find((r) => r.sheet === page) || n.refs[0];
  const a = link && index.get(link.source)!,
    b = link && index.get(link.target)!;
  const left =
    link?.refs.find((r) => r.sheet === a.refs[0].sheet && r.text === a.id) ||
    a?.refs[0];
  const right =
    link?.refs.find((r) => /-SP-0[67]$/.test(r.number)) ||
    b?.refs.find((r) => r.sheet !== left.sheet) ||
    link?.refs.find((r) => r.sheet !== left.sheet) ||
    b?.refs[0];
  const restored = (key: string) => {
    const next = structuredClone(c);
    delete next.devices[key];
    apply(next);
  };
  const links = (e: Link) => (
    <div key={e.id} className="connection">
      <button onClick={() => pick(n.id === e.source ? e.target : e.source)}>
        <small>
          {e.direction === "both"
            ? "双向"
            : n.id === e.source
              ? "下游"
              : "上游"}
        </small>
        {brief(index.get(n.id === e.source ? e.target : e.source)!)}
        <ChevronRight />
      </button>
      <button
        disabled={busy}
        title="移除连接"
        onClick={() => change(e, "reject")}
      >
        <X />
      </button>
      <small>
        {e.reason}{" "}
        {e.status !== "manual" && cross.includes(e) && (
          <button className="seeLink" onClick={() => inspect(e)}>
            核对
          </button>
        )}
      </small>
    </div>
  );
  const controls = link && (
    <>
      <p>{link.reason}</p>
      <div className="reviewBtns">
        <button
          className="primary"
          disabled={busy || label(link) === "已确认"}
          onClick={() => change(link, "accept")}
        >
          <Check />
          确认连接
        </button>
        <button
          className="outline"
          disabled={busy || label(link) === "已排除"}
          onClick={() => change(link, "reject")}
        >
          拒绝连接
        </button>
      </div>
      <button
        className="textAct"
        onClick={() => edit({ type: "replace", link })}
      >
        重新选择对象
      </button>
      {net.manual
        .filter((m) =>
          c.connections.some(
            (x) =>
              x.replaces === link.id &&
              x.source === m.source &&
              x.target === m.target,
          ),
        )
        .map((m) => (
          <p key={m.id}>
            已改接　{m.source} → {m.target}
          </p>
        ))}
      {c.actions[link.id] && (
        <button
          className="textAct"
          disabled={busy}
          onClick={() => change(link, "reset")}
        >
          <Undo2 />
          撤销复核
        </button>
      )}
    </>
  );
  const affected = Object.keys(c.devices).filter((k) => index.has(k));
  return (
    <div className="topo">
      <div className="tbar">
        {module === 1 ? (
          <>
            {["项目拓扑", "原图解析", "跨图拼接"].map((label, i) => (
              <button
                key={i}
                aria-pressed={mode === i}
                onClick={() => {
                  tab(i);
                  locate(undefined);
                  queue("全部");
                }}
              >
                {i === 0 ? <GitFork /> : i === 1 ? <FileSearch /> : <Link2 />}
                {label}
                {i === 2 && pending.length > 0 && <b>{pending.length}</b>}
              </button>
            ))}
          </>
        ) : (
          <>
            <button
              onClick={() => {
                tab(0);
                go(1);
              }}
            >
              ‹ 返回项目拓扑
            </button>
            <strong>{analysis ? "供电分析" : "校对管理"}</strong>
          </>
        )}
        <span className="spacer" />
        <button className="summaryBtn" onClick={() => go(3)}>
          {g.sheets.length}/{g.scope.length} 张建图 · {approved.length} 张放行
        </button>
        <button
          className="outline"
          onClick={() =>
            download(p.name + "-topology.json", {
              ...g,
              revision: p.revision,
              changes: c,
              decisions: c.actions,
              nodes,
              edges: active,
              withheld: g.edges.filter((e) => !activeIds.has(e.id)),
              approvedSheets: approved.map((s) => s.id),
              validation: {
                unpaired: dangling.map((n) => n.id),
                pending: pending.map((e) => e.id),
                missing: net.missing,
                unreachable: gaps.map((x) => x.id),
                multiple: duplicate.map((x) => x.id),
              },
              preview:
                approved.length !== g.sheets.length ||
                !!(
                  pending.length +
                  duplicate.length +
                  net.missing.length +
                  dangling.length +
                  gaps.length +
                  unused.length
                ),
            })
          }
        >
          <Download />
          导出拓扑
        </button>
      </div>
      <div className={"tgrid " + (review ? "compare" : "")}>
        <div className="inventory">
          {review ? (
            <>
              <h3>
                拼接与疑点 <small>{filtered.length}</small>
              </h3>
              <select
                value={reviewFilter}
                onChange={(e) => {
                  queue(e.target.value);
                  locate(undefined);
                }}
              >
                {["全部", "待核对", "已匹配", "推断", "已确认", "已排除"].map(
                  (k) => (
                    <option key={k}>{k}</option>
                  ),
                )}
              </select>
              <div className="tlist">
                {filtered.map((e) => (
                  <button
                    key={e.id}
                    aria-pressed={e === link}
                    onClick={() => {
                      edge(e.id);
                      locate(undefined);
                    }}
                  >
                    <strong>{brief(index.get(e.source)!)}</strong>
                    <small>→ {brief(index.get(e.target)!)}</small>
                    <small className={label(e) === "待核对" ? "amber" : ""}>
                      {label(e)}
                    </small>
                  </button>
                ))}
              </div>
            </>
          ) : (
            <>
              <h3>
                设备目录 <small>{list.length}</small>
              </h3>
              <label>
                <Search />
                <input
                  placeholder="搜索设备、柜号或区域"
                  value={q}
                  onChange={(e) => search(e.target.value)}
                />
                {q && (
                  <button onClick={() => search("")}>
                    <X />
                  </button>
                )}
              </label>
              <select
                aria-label="选择图纸"
                value={page}
                onChange={(e) => {
                  const k = e.target.value;
                  scope(k);
                  filter("");
                  search("");
                  locate(undefined);
                  const x = nodes.find((x) =>
                    x.refs.some((r) => r.sheet === k),
                  );
                  if (x) select(x.id);
                }}
              >
                <option value="">全部系统图</option>
                {p.sheets
                  .filter((s) => g.scope.includes(s.id))
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      #{s.seq} {s.title}{" "}
                      {g.sheets.includes(s.id) ? "" : "· 未建图"}
                    </option>
                  ))}
              </select>
              <select
                aria-label="设备类型"
                value={kind}
                onChange={(e) => filter(e.target.value)}
              >
                <option value="">全部设备类型</option>
                {Array.from(new Set(nodes.map((x) => x.kind))).map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
              <div className="tlist">
                {Array.from(grouped)
                  .sort(
                    (a, b) =>
                      Number(b[1].includes(n)) - Number(a[1].includes(n)),
                  )
                  .map(([title, group]) => (
                    <details
                      key={title}
                      open={
                        !!q ||
                        !!kind ||
                        group.includes(n) ||
                        expanded.has(title)
                      }
                      onToggle={(e) => {
                        const yes = e.currentTarget.open;
                        if (
                          !q &&
                          !kind &&
                          !group.includes(n) &&
                          yes !== expanded.has(title)
                        )
                          expand((old) => {
                            const next = new Set(old);
                            if (yes) next.add(title);
                            else next.delete(title);
                            return next;
                          });
                      }}
                    >
                      <summary>
                        {title} <small>{group.length}</small>
                      </summary>
                      {(!!q ||
                        !!kind ||
                        group.includes(n) ||
                        expanded.has(title)) &&
                        group.map((x) => (
                          <button
                            key={x.id}
                            aria-pressed={n.id === x.id}
                            onClick={() => pick(x.id)}
                          >
                            <strong>{brief(x)}</strong>
                            <small>
                              {x.kind} ·{" "}
                              {x.attrs.用途 ||
                                x.attrs.区域 ||
                                "#" + x.refs[0].seq}
                            </small>
                          </button>
                        ))}
                    </details>
                  ))}
                {!list.length && (
                  <p>
                    当前筛选没有设备。
                    <button
                      onClick={() => {
                        scope("");
                        filter("");
                        search("");
                      }}
                    >
                      清除筛选
                    </button>
                  </p>
                )}
              </div>
            </>
          )}
        </div>
        <div className="stage">
          {check ? (
            <div className="checks">
              <h3>校验与人工修正</h3>
              <p>每次保存后自动更新。未放行图纸仅供预览。</p>
              <div className="quality">
                <span>
                  待核对 <b>{pending.length}</b>
                </span>
                <span>
                  未溯源末端 <b>{gaps.length}</b>
                </span>
                <span>
                  多路接入 <b>{duplicate.length}</b>
                </span>
              </div>
              <h4>待核对连接 · {pending.length}</h4>
              {pending.map((e) => (
                <button key={e.id} onClick={() => inspect(e)}>
                  {e.source} → {e.target}
                  <ChevronRight />
                </button>
              ))}
              {(
                [
                  ["末端未追溯到电源", gaps],
                  ["未匹配到 UPS 的电池柜", dangling],
                  ["末端或列头柜多路接入", duplicate],
                  ["开关常态未知", unknown],
                ] as [string, Device[]][]
              ).map(([title, items]) => (
                <details key={title}>
                  <summary>
                    {title} · {items.length}
                  </summary>
                  {items.map((x) => (
                    <button key={x.id} onClick={() => pick(x.id)}>
                      {nameOf(x)}
                      <ChevronRight />
                    </button>
                  ))}
                </details>
              ))}
              <details>
                <summary>尚未建图 · {unused.length} 张</summary>
                {unused.map((s) => (
                  <button key={s.id} onClick={() => open(s)}>
                    #{s.seq} {s.title}
                    <ArrowUpRight />
                  </button>
                ))}
              </details>
              <h4>人工修正 · 第 {c.version} 版</h4>
              {!c.version && <p>暂无修正</p>}
              {affected.map((k) => (
                <button key={k} onClick={() => pick(k)}>
                  {k} · {nameOf(index.get(k)!)}
                  <ChevronRight />
                </button>
              ))}
              {net.manual.map((e) => (
                <button
                  key={e.id}
                  disabled={busy}
                  onClick={() => change(e, "reset")}
                >
                  撤销新增　{e.source} → {e.target}
                  <Undo2 />
                </button>
              ))}
              {g.edges
                .filter((e) => c.actions[e.id])
                .map((e) => (
                  <button
                    key={e.id}
                    disabled={busy}
                    onClick={() => change(e, "reset")}
                  >
                    {label(e)} · {e.source} → {e.target}　撤销
                    <Undo2 />
                  </button>
                ))}
              {net.missing.length > 0 && (
                <p>源对象已变化，保留但未应用　{net.missing.join("、")}</p>
              )}
            </div>
          ) : review ? (
            link ? (
              <>
                <h3>
                  核对连接　<small>{label(link)}</small>
                </h3>
                <div className="pairView">
                  {[a, b].map((x, i) => {
                    const r =
                      focus &&
                      link.refs.includes(focus) &&
                      (i
                        ? focus.sheet !== left.sheet || focus === b.refs[0]
                        : focus.sheet === left.sheet && focus !== b.refs[0])
                        ? focus
                        : i
                          ? right
                          : left;
                    return (
                      <div key={i}>
                        <small>{i ? "下游 / 对照图" : "上游 / 出线图"}</small>
                        <button onClick={() => pick(x.id)}>
                          {nameOf(x)}
                          <ChevronRight />
                        </button>
                        {cad(x, r, true)}
                        <p>
                          {x.attrs.柜号 || x.attrs.区域 || x.kind}　
                          {x.attrs.电压 || ""}
                        </p>
                      </div>
                    );
                  })}
                </div>
                <div className="basis">
                  <strong>匹配依据</strong>
                  <p>{link.reason}</p>
                  {link.refs
                    .filter((r) => /-SP-0[67]$/.test(r.number))
                    .map((r, i) => (
                      <button key={i} onClick={() => locate(r)}>
                        {r.text}
                      </button>
                    ))}
                </div>
              </>
            ) : (
              <p>没有符合筛选条件的关系。</p>
            )
          ) : page &&
            !nodes.some((x) => x.refs.some((r) => r.sheet === page)) ? (
            <div className="checks">
              <h3>此图暂无可验证的设备关系</h3>
              <button
                onClick={() => open(p.sheets.find((s) => s.id === page)!)}
              >
                回到图纸整理
              </button>
              <button onClick={() => scope("")}>浏览项目拓扑</button>
            </div>
          ) : mode === 1 && !analysis ? (
            <>
              <h3>
                #{point.seq}　
                {p.sheets.find((s) => s.id === point.sheet)?.title}
              </h3>
              {cad(n, point)}
            </>
          ) : (
            <Flow net={net} n={n} pick={pick} analysis={analysis} />
          )}
        </div>
        <div className="facts">
          {review ? (
            link && (
              <>
                <h3>拼接复核</h3>
                {controls}
                <h4>原图证据</h4>
                {link.refs.map((r, i) => (
                  <button
                    className="proof"
                    key={i}
                    aria-pressed={focus === r}
                    onClick={() => locate(r)}
                  >
                    <small>#{r.seq}</small>
                    {r.text}
                    <ChevronRight />
                  </button>
                ))}
              </>
            )
          ) : (
            <>
              <div className="factTitle">
                <Glyph n={n} />
                <div>
                  <small>
                    {n.kind} ·{" "}
                    {c.devices[n.id]
                      ? "人工修正"
                      : n.attrs.编号来源 || n.attrs.范围
                        ? "模板推断"
                        : n.attrs.识别 || "图元识别"}
                  </small>
                  <h3>{nameOf(n)}</h3>
                </div>
                <button title="修正设备" onClick={() => edit({ type: "edit" })}>
                  <Pencil />
                </button>
              </div>
              {c.devices[n.id] && (
                <button
                  className="textAct"
                  onClick={() => restored(n.id)}
                  disabled={busy}
                >
                  恢复识别值
                </button>
              )}
              {Object.entries(n.attrs)
                .filter(([k]) => k !== "人工名称")
                .map(([k, v]) => (
                  <div className="pair" key={k}>
                    <small>{k}</small>
                    {v}
                  </div>
                ))}
              <div className="reviewBtns">
                <button className="outline" onClick={() => show(n, n.refs[0])}>
                  <FileSearch />
                  查看原图
                </button>
                <button
                  className="primary"
                  onClick={() => {
                    if (analysis) tab(0);
                    go(analysis ? 1 : 2);
                  }}
                >
                  <Activity />
                  {analysis ? "查看拓扑" : "追踪供电"}
                </button>
              </div>
              {related.map((e) => (
                <button className="flag" key={e.id} onClick={() => inspect(e)}>
                  {e.reason} · 核对
                </button>
              ))}
              <h4>
                连接关系 · {adjacent.length}
                <button onClick={() => edit({ type: "add" })}>
                  <Plus />
                  添加连接
                </button>
              </h4>
              {adjacent.map(links)}
              {g.edges
                .filter(
                  (e) =>
                    c.actions[e.id] === "reject" &&
                    [e.source, e.target].includes(n.id),
                )
                .map((e) => (
                  <button
                    className="proof"
                    key={e.id}
                    onClick={() => change(e, "reset")}
                  >
                    恢复 {e.id}
                    <Undo2 />
                  </button>
                ))}
              <h4>原图证据 · {n.refs.length}</h4>
              <p>
                依据强度 ·
                {related.length || n.attrs.识别 || dangling.includes(n)
                  ? "待核实"
                  : adjacent.some((e) => e.status === "matched")
                    ? "多处标注匹配"
                    : n.attrs.编号来源 || n.attrs.范围
                      ? "清单模板推断"
                      : "图内标注"}
              </p>
              {n.refs.map((r, i) => (
                <button className="proof" key={i} onClick={() => show(n, r)}>
                  <small>#{r.seq}</small>
                  {r.text}
                  <ChevronRight />
                </button>
              ))}
            </>
          )}
          <p>
            {offline ? "修正保存在此浏览器" : "修正保存在项目中"} · 第{" "}
            {c.version} 版
          </p>
        </div>
      </div>
      {form && (
        <Editor
          net={net}
          n={n}
          form={form}
          c={c}
          close={() => {
            edit(undefined);
            error("");
          }}
          apply={apply}
          busy={busy}
          error={err}
        />
      )}
      {(note || err) && !form && <div className="toast">{err || note}</div>}
    </div>
  );
}
