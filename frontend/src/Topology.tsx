import { useRef, useEffect, useState, useMemo } from "react";
import { Download, Search, X, Files, ArrowRight } from "lucide-react";
import { offline, download, type Sheet, type Project } from "./model";
import type { Drawing } from "./render";
import {
  initial,
  saveChanges,
  resolve,
  nameOf,
  graph,
  type Changes,
  type Graph,
  type Link,
  type Evidence,
} from "./topologyModel";
import { Editor, type Form } from "./Correction";
import { BranchMap } from "./Flow";
import { Assistant, type Capture } from "./Assistant";
import { Source } from "./Source";
import { Inspector } from "./Inspector";
import { Review } from "./Review";
import { audit, study, interlocks, load, normal } from "./power";
import { derive, prioritize, type LocalRule } from "./reviewModel";
import { RulePreview } from "./ReviewTools";
import "./topology.css";
export const CORE = "ca175d9c9e5229c50537";
const empty: Graph = {
  nodes: [],
  edges: [],
  decisions: {},
  modes: [],
  rules: [],
  scope: [],
  sheets: [],
};
const clean: Changes = {
  devices: {},
  actions: {},
  connections: [],
  version: 0,
};
interface Props {
  report: () => void;
  module: number;
  go: (i: number) => void;
  entry: string;
  p: Project;
  drawing?: Drawing;
  open: (s: Sheet) => void;
  reviewSheet: (s: Sheet) => void;
}
export function Topology({
  report,
  module,
  go,
  entry,
  p,
  drawing,
  open,
  reviewSheet,
}: Props) {
  const [g, set] = useState(empty),
    [c, update] = useState(clean),
    [busy, saving] = useState(false),
    [err, error] = useState(""),
    [problem, fail] = useState("");
  const [id, select] = useState(""),
    [q, search] = useState(""),
    [menu, list] = useState(false),
    [point, locate] = useState<Evidence>(),
    [link, inspect] = useState<Link>(),
    [form, edit] = useState<Form>();
  const [faults, simulate] = useState(new Set<string>()),
    [strict, limit] = useState(false),
    [transfer, auto] = useState(false),
    [route, focus] = useState(-1),
    [analysis, setAnalysis] = useState(false);
  const [section, choose] = useState(p.key === CORE ? 5 : 0);
  const [rule, preview] = useState<LocalRule>();
  const [seed, suggest] = useState("");
  const core = !offline || !!offline.topology[p.key];
  const opened = module !== 0;
  const leftCapture = useRef<Capture | null>(null),
    rightCapture = useRef<Capture | null>(null);
  useEffect(() => {
    let live = true;
    if (core && opened)
      graph(p)
        .then((data) => {
          if (live) {
            update(initial(p, data));
            set(data);
            const valid = new Set(data.nodes.map((n) => n.id));
            simulate((old) => new Set([...old].filter((id) => valid.has(id))));
            fail(
              (p.key === CORE && data.sheets.length !== 5) || !data.nodes.length
                ? "请检查配电系统图分类、范围和设备标注。"
                : "",
            );
          }
        })
        .catch((e) => {
          if (live) {
            set(empty);
            fail(e.message);
          }
        });
    return () => {
      live = false;
    };
  }, [p, opened, core]);
  useEffect(() => {
    if (module === 0) {
      suggest("");
      preview(undefined);
      setAnalysis(false);
      locate(undefined);
      inspect(undefined);
      edit(undefined);
    }

    focus(-1);
    list(false);
  }, [module]);
  useEffect(() => {
    if (entry) select("");
  }, [entry]);
  const net = useMemo(() => resolve(g, c), [g, c]);
  const groups = useMemo(() => interlocks(net), [net]);
  const canTransfer = groups.some((x) => x.allowed && faults.has(x.grid));
  const result = useMemo(
    () =>
      study(
        net,
        analysis ? faults : new Set(),
        analysis && canTransfer && transfer,
        strict,
      ),
    [net, analysis, faults, canTransfer, transfer, strict],
  );
  const issues = useMemo(() => audit(net, result.base), [net, result]);
  const queue = useMemo(
    () => prioritize(net, result.base, issues),
    [net, result.base, issues],
  );
  const sheets = p.sheets.filter((s) => g.sheets.includes(s.id));
  const local = entry
    ? net.nodes.filter((n) => n.refs.some((r) => r.sheet === entry))
    : [];
  const pool = local.length ? local : net.nodes;
  const first =
    pool.find((n) => load(n) && result.base.paths.has(n.id)) ||
    pool.find((n) => n.kind === "市电") ||
    pool.find((n) => n.kind === "UPS") ||
    pool[0];
  const initialId = first?.id;
  const n = net.index.get(id) || net.index.get(initialId) || net.nodes[0];
  if (module === 0) return null;
  function createRule(key: string) {
    const source = g.nodes.find((x) => x.id === key);
    if (source && c.devices[key]) {
      error("");
      preview(derive(source, c));
    }
  }
  const apply = async (next: Changes) => {
    if (busy) return;
    saving(true);
    error("");
    try {
      update(await saveChanges(p, next));
      suggest(form?.type === "edit" ? n.id : "");
      if (form?.type === "edit") locate(undefined);
      if (rule) {
        preview(undefined);
        choose(6);
        go(2);
      }
      edit(undefined);
      inspect(undefined);
      focus(-1);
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
  function pick(k: string) {
    select(k);
    focus(-1);
    search("");
    list(false);
    locate(undefined);
    inspect(undefined);
    if (module === 2) {
      setAnalysis(false);
      go(1);
    }
  }
  function toggle(k: string) {
    const next = new Set(faults);
    if (next.has(k)) next.delete(k);
    else next.add(k);
    if (!groups.some((x) => x.allowed && next.has(x.grid))) auto(false);
    focus(-1);
    simulate(next);
  }
  function panel(r: Evidence, key: string, second = false) {
    const sheet = sheets.find((s) => s.id === r.sheet);
    return (
      sheet && (
        <Source
          capture={
            g.glmReady ? (second ? rightCapture : leftCapture) : undefined
          }
          point={r}
          sheet={sheet}
          drawing={drawing}
          nodes={net.nodes}
          active={key}
          neighbors={
            new Set(
              net.active.flatMap((e) =>
                e.source === key
                  ? [e.target]
                  : e.target === key
                    ? [e.source]
                    : [],
              ),
            )
          }
          pick={pick}
          open={open}
          compact={!!link}
        />
      )
    );
  }
  const paths = result.now.paths.get(n?.id) || [];
  const matches = net.nodes.filter((a) =>
    [nameOf(a), a.id, a.kind]
      .join(" ")
      .toLowerCase()
      .includes(q.trim().toLowerCase()),
  );
  const released = sheets.filter((s) => s.approved).length;
  const snapshot = () =>
    download(p.name + "-topology.json", {
      project: p.name,
      revision: p.revision,
      sheets,
      released,
      strict,
      transfer: analysis && transfer,
      changesVersion: c.version,
      priority: queue,
      localRules: c.localRules,
      batches: c.batches,
      rules: g.rules,
      modes: g.modes,
      excluded: net.edges.filter((e) => c.actions[e.id] === "reject"),
      nodes: net.nodes.map((a) => ({ ...a, assumption: normal(a, strict) })),
      active: net.active,
      pending: net.pending,
      issues,
      faults: [...result.faults],
      lost: result.lost,
      reduced: result.reduced,
      batteryOnly: result.batteryOnly,
      run: {
        ...result.now,
        closed: [...result.now.closed],
        paths: Object.fromEntries(result.now.paths),
      },
    });
  const right =
    link &&
    (link.refs.find((r) => r.sheet !== link.refs[0].sheet) ||
      link.refs[link.refs.length - 1]);
  const subject = link ? net.index.get(link.source) : n;
  const assistant = g.glmReady &&
    subject &&
    (!link || link.status !== "manual") && (
      <Assistant
        key={JSON.stringify([
          subject.id,
          point,
          link?.id,
          c.version,
          p.revision,
        ])}
        device={subject}
        edge={link}
        project={p.key}
        revision={p.revision}
        version={c.version}
        capture={() =>
          link
            ? [leftCapture.current!(), rightCapture.current!()]
            : [leftCapture.current!()]
        }
        draft={(draft) => edit({ type: "edit", draft })}
      />
    );
  const assumptions = net.nodes.filter((a) => normal(a).startsWith("假设"));
  return (
    <div className="powerDesk">
      {(problem || err) && <div className="alertBox">{problem || err}</div>}
      {seed && c.devices[seed] && !rule && (
        <div className="ruleNotice" role="status">
          <strong>已保存 {seed} 的修正</strong>
          <button onClick={() => createRule(seed)}>
            提炼规则 <ArrowRight />
          </button>
          <button aria-label="忽略提示" onClick={() => suggest("")}>
            <X />
          </button>
        </div>
      )}
      {module === 2 ? (
        <Review
          section={section}
          items={queue}
          strict={strict}
          createRule={createRule}
          preview={preview}
          save={apply}
          correct={(key) => {
            select(key);
            focus(-1);
            error("");
            edit({ type: "edit" });
          }}
          choose={choose}
          report={report}
          p={p}
          net={net}
          issues={issues}
          c={c}
          open={open}
          review={reviewSheet}
          pick={pick}
          inspect={inspect}
          busy={busy}
          reset={(e) => change(e, "reset")}
          restore={(k) => {
            const next = structuredClone(c);
            delete next.devices[k];
            apply(next);
          }}
          back={() => go(core ? 1 : 0)}
        />
      ) : !core || problem || !n ? (
        <div className="clear">
          {!core || problem ? (
            <button onClick={() => go(0)}>返回图纸整理</button>
          ) : (
            "正在解析供电拓扑…"
          )}
        </div>
      ) : (
        <>
          <div className="workbar">
            <strong>{p.key === CORE ? "1A 供电系统" : "供电系统"}</strong>
            <button
              onClick={() =>
                locate(n.refs.find((r) => r.sheet === entry) || n.refs[0])
              }
            >
              <Files />
              {sheets.length} 张原图 ·{" "}
              {released === sheets.length
                ? "已放行"
                : "预览 " + released + "/" + sheets.length + " 已放行"}
            </button>
            <div
              className="finder"
              onBlur={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget)) list(false);
              }}
            >
              <Search />
              <input
                placeholder="查找设备或回路"
                value={q}
                onFocus={() => list(true)}
                onChange={(e) => {
                  list(true);
                  search(e.target.value);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && matches.length) pick(matches[0].id);
                  if (e.key === "Escape") list(false);
                }}
              />
              {menu && (
                <div>
                  {matches.map((a) => (
                    <button key={a.id} onClick={() => pick(a.id)}>
                      {nameOf(a)} <small>{a.kind}</small>
                    </button>
                  ))}
                  {!matches.length && "未找到设备"}
                </div>
              )}
            </div>
            <span className="spacer" />
            <button
              className="queueBtn"
              onClick={() => {
                choose(5);
                go(2);
              }}
            >
              优先审阅 · {queue.length} <ArrowRight />
            </button>
            <button title="导出分析及图元依据" onClick={snapshot}>
              <Download />
            </button>
          </div>
          <div className="workbody">
            <div className="board">
              <BranchMap
                net={net}
                selected={n.id}
                result={result}
                pick={pick}
                focus={paths[route]}
              />
              <div className="policy">
                <label>
                  <input
                    type="checkbox"
                    checked={strict}
                    onChange={(e) => {
                      limit(e.target.checked);
                      focus(-1);
                    }}
                  />
                  阻断未知开关
                </label>
                <button
                  onClick={() => {
                    choose(4);
                    go(2);
                  }}
                >
                  {assumptions.length} 个开关常态待核
                </button>
                <span>
                  {" "}
                  {strict
                    ? "未知均阻断"
                    : "工作支路按合闸，母联、旁路与备用按分闸"}{" "}
                  · 仅分析 A 路至列头柜
                </span>
              </div>
            </div>
            <Inspector
              net={net}
              n={n}
              result={result}
              analysis={analysis}
              switchMode={(active) => {
                focus(-1);
                setAnalysis(active);
              }}
              savedCount={faults.size}
              strict={strict}
              select={pick}
              toggle={toggle}
              edit={() => edit({ type: "edit" })}
              source={() =>
                locate(n.refs.find((r) => r.sheet === entry) || n.refs[0])
              }
              link={inspect}
              remove={(e) => change(e, "reject")}
              add={() => edit({ type: "add" })}
              trace={(r) => focus(r ? paths.indexOf(r) : -1)}
              focus={paths[route]}

              transfer={transfer}
              auto={(b) => {
                auto(b);
                focus(-1);
              }}
              clear={() => {
                simulate(new Set());
                auto(false);
                focus(-1);
              }}
              canTransfer={canTransfer}
            />
          </div>
        </>
      )}
      {point && n && (
        <div className="veil">
          <article className="evidence">
            <div className="sideRow">
              <h2>图纸依据 · {nameOf(n)}</h2>
              <button onClick={() => locate(undefined)}>
                <X />
              </button>
            </div>
            <div className="chipList">
              {sheets.map((s) => (
                <button
                  key={s.id}
                  aria-pressed={point.sheet === s.id}
                  onClick={() => {
                    const a = net.nodes.find((a) =>
                      a.refs.some((r) => r.sheet === s.id),
                    );
                    if (a) {
                      select(a.id);
                      focus(-1);
                      locate(a.refs.find((r) => r.sheet === s.id));
                    }
                  }}
                >
                  #{s.seq} {s.number.slice(-5)}
                </button>
              ))}
            </div>
            {panel(point, n.id)}
            {assistant}
            <div className="chipList">
              {n.refs.map((r, i) => (
                <button key={i} onClick={() => locate(r)}>
                  #{r.seq} · {r.text}
                </button>
              ))}
            </div>
          </article>
        </div>
      )}
      {link && right && (
        <div className="veil">
          <article className="evidence">
            <div className="sideRow">
              <h2>
                {link.source} → {link.target}
              </h2>
              <button onClick={() => inspect(undefined)}>
                <X />
              </button>
            </div>
            <strong>{link.reason}</strong>
            <div className="pair">
              {panel(link.refs[0], link.source)}
              {panel(right, link.target, true)}
            </div>
            {assistant}
            <div className="chipList">
              {link.refs.map((r, i) => (
                <button
                  key={i}
                  onClick={() => {
                    select(i ? link.target : link.source);
                    inspect(undefined);
                    locate(r);
                    focus(-1);
                  }}
                >
                  #{r.seq} · {r.text}
                </button>
              ))}
            </div>
            <div className="sideRow">
              <span>{err || "修改后自动重新追踪和校验"}</span>
              {link.status !== "manual" && (
                <button onClick={() => edit({ type: "replace", link })}>
                  重新配对
                </button>
              )}
              <button disabled={busy} onClick={() => change(link, "reject")}>
                拒绝连接
              </button>
              {link.status !== "manual" && (
                <button
                  disabled={busy}
                  className="primary"
                  onClick={() => change(link, "accept")}
                >
                  确认连接
                </button>
              )}
            </div>
          </article>
        </div>
      )}
      {rule && (
        <RulePreview
          rule={rule}
          graph={g}
          c={c}
          busy={busy}
          error={err}
          close={() => preview(undefined)}
          save={apply}
          strict={strict}
        />
      )}
      {form && n && (
        <Editor
          net={net}
          n={n}
          form={form}
          close={() => edit(undefined)}
          apply={apply}
          c={c}
          busy={busy}
          error={err}
        />
      )}
    </div>
  );
}
