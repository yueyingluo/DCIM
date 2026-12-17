import { useState } from "react";
import { Pencil, FileSearch, Plus, X, ChevronRight } from "lucide-react";
import {
  type Study,
  normal,
  tie,
  type Route,
  load,
  GRID,
  cabinet,
} from "./power";
import {
  nameOf,
  brief,
  type Device,
  type Link,
  type Network,
} from "./topologyModel";
export function Inspector({
  net,
  n,
  result,
  analysis,
  strict,
  select,
  toggle,
  edit,
  source,
  link,
  remove,
  add,
  trace,
  focus,

  transfer,
  auto,
  clear,
  canTransfer,
}: {
  net: Network;
  n: Device;
  result: Study;
  analysis: boolean;
  strict: boolean;
  select: (k: string) => void;
  toggle: (k: string) => void;
  edit: () => void;
  source: () => void;
  link: (e: Link) => void;
  remove: (e: Link) => void;
  add: () => void;
  trace: (r?: Route) => void;
  focus?: Route;

  transfer: boolean;
  auto: (b: boolean) => void;
  clear: () => void;
  canTransfer: boolean;
}) {
  const [all, expand] = useState(false);
  const id = n.id,
    rows = result.now.paths.get(id) || [],
    current = rows.filter((p) => !p.reserve),
    backup = rows.filter((p) => p.reserve);
  const main = focus || current[0];
  const around = net.active.filter((e) => e.source === id || e.target === id);
  const pending = net.pending.filter((e) => e.target === id || e.source === id);
  const label = (k: string) => brief(net.index.get(k)!);
  const state = normal(n, strict);
  const faults = Array.from(result.faults);
  const total = net.nodes.filter(
    (a) => (all || load(a)) && result.base.paths.has(a.id),
  ).length;
  const before = (result.base.paths.get(id) || []).filter((r) => !r.reserve);
  const units = (routes: Route[]) =>
    new Set(
      routes.flatMap((r) =>
        r.path.filter((k) => net.index.get(k)?.kind === "UPS"),
      ),
    ).size;
  const isReduced = result.reduced.includes(id);
  const impact = (list: string[]) =>
    list.filter((k) => all || load(net.index.get(k)!));
  const lost = impact(result.lost),
    reduced = impact(result.reduced);
  const group = (list: string[], title: string, style: string) => (
    <details
      className={"impact " + style}
      open={list.length > 0 && list.length < 9}
    >
      <summary>
        {title}
        <b>{list.length}</b>
      </summary>
      <div className="chipList">
        {list.map((k) => (
          <button key={k} onClick={() => select(k)}>
            {label(k).replace(/^M1-F2-IT01 \/ /, "")}
            {result.batteryOnly.includes(k) ? " · 仅电池" : ""}
          </button>
        ))}
      </div>
    </details>
  );
  return (
    <div className="inspector">
      {analysis && (
        <div className="scenario">
          <div className="sideRow">
            <h3>模拟退出</h3>
            <button onClick={clear}>重置</button>
          </div>
          <div className="chipList">
            {faults.map((k) => (
              <button key={k} onClick={() => toggle(k)}>
                {label(k)}
                <X />
              </button>
            ))}
          </div>
          {!faults.length && (
            <p>选择图中设备加入模拟，可同时断开多处。也可从下方场景开始。</p>
          )}
          <div className="presets">
            {[GRID, "1TR-01A", "01UPS-01A"].map(
              (k) =>
                net.index.has(k) &&
                !faults.includes(k) && (
                  <button key={k} onClick={() => toggle(k)}>
                    + {k}
                  </button>
                ),
            )}
          </div>
          {faults.includes(GRID) && (
            <label>
              <input
                type="checkbox"
                disabled={!canTransfer}
                checked={transfer}
                onChange={(e) => auto(e.target.checked)}
              />
              按 #16 失电工况模拟柴发切换
            </label>
          )}
          {transfer && (
            <p>
              {result.now.switched
                ? "市电进线断开，柴发进线合闸。"
                : "柴发或进线不可用，未投入。"}
            </p>
          )}
          {faults.length > 0 && (
            <>
              <div className="sideRow">
                <strong>基准可达 {total} 个</strong>
                <div className="seg">
                  <button aria-pressed={!all} onClick={() => expand(false)}>
                    列头柜
                  </button>
                  <button aria-pressed={all} onClick={() => expand(true)}>
                    全部设备
                  </button>
                </div>
              </div>
              {result.now.limited || result.base.limited ? (
                <p>路径过多，结果不完整。</p>
              ) : (
                <>
                  {group(lost, "完全停电", "red")}
                  {group(reduced, "失去冗余", "gold")}
                </>
              )}
              <p>
                {!total ? "基准下没有可达对象，无法比较。" : "与设计工况比较。"}
                {net.pending.length > 0 ? "待核连接未计入。" : ""}
                电池按短时可用计算，不估算续航或容量。
              </p>
            </>
          )}
        </div>
      )}
      <div className="sideRow">
        <small>
          {n.kind} · #{n.refs[0].seq}
        </small>
        <button title="修正设备" onClick={edit}>
          <Pencil />
          修正
        </button>
      </div>
      <h2>{nameOf(n)}</h2>
      <div className="factsLine">
        {[
          state,
          n.attrs.型号,
          n.attrs.容量,
          n.attrs.参数,
          n.attrs.额定电流,
          n.attrs.用途,
          n.attrs.电压,
        ]
          .filter(Boolean)
          .join("　")}
      </div>
      <div className="sideActions">
        <button className="outline" onClick={source}>
          <FileSearch />
          原图
        </button>
        <button className="primary" onClick={() => toggle(id)}>
          {result.faults.has(id)
            ? "恢复设备"
            : analysis
              ? "加入模拟"
              : "模拟退出"}
        </button>
      </div>
      {pending.map((e) => (
        <button key={e.id} className="warning" onClick={() => link(e)}>
          {e.reason} · 核对
          <ChevronRight />
        </button>
      ))}
      {tie(id) && <p>母联对侧在本次范围外，不把它当作供电来源。</p>}
      {analysis && isReduced && (
        <p className="warning">
          失去冗余 ·{" "}
          {result.batteryOnly.includes(id)
            ? "仅靠蓄电池维持"
            : units(before) > units(current)
              ? "可用 UPS 从 " +
                units(before) +
                " 台降至 " +
                units(current) +
                " 台"
              : result.now.switched
                ? "柴发接替市电"
                : "部分供电或后备支路退出"}
        </p>
      )}
      {analysis && result.lost.includes(id) && (
        <p className="alertBox">
          完全停电 · 模拟前有 {before.length} 条有效路径
        </p>
      )}
      {id === GRID && net.index.has(cabinet(1)) && (
        <button className="inline" onClick={() => select(cabinet(1))}>
          从 RPPA-01A 回看整条路径 <ChevronRight />
        </button>
      )}
      <div className="traceBox">
        <div className="sideRow">
          <h3>上游溯源</h3>
          <small>{current.length} 条有效路径</small>
        </div>
        {!main ? (
          <p>
            {pending.length
              ? "待核连接尚未采用。"
              : result.faults.has(id)
                ? "此设备正在模拟退出。"
                : !result.now.closed.has(id)
                  ? "开关断开或常态未确认，溯源停止。"
                  : "当前没有可达电源。"}
          </p>
        ) : (
          <>
            <p>
              {Array.from(new Set(current.map((r) => label(r.path[0])))).join(
                "、",
              )}{" "}
              {current.every((r) => r.battery) ? "· 电池供电" : ""}
            </p>
            {rows.length > 1 && (
              <select
                aria-label="选择上游路径"
                value={focus ? rows.indexOf(focus) : -1}
                onChange={(e) => trace(rows[Number(e.target.value)])}
              >
                <option value="-1">高亮全部有效路径</option>
                {rows.map((r, i) => (
                  <option key={i} value={i}>
                    {r.reserve ? "备用" : "有效"} · {label(r.path[0])}{" "}
                    {r.path
                      .filter((k) => net.index.get(k)?.kind === "UPS")
                      .join(" ")}
                  </option>
                ))}
              </select>
            )}
            <details open={!!focus}>
              <summary>
                {focus ? "查看所选路径" : "展开第一条路径"} · {main.path.length}{" "}
                个节点
              </summary>
              <ol>
                {main.path.map((k) => (
                  <li key={k}>
                    <button onClick={() => select(k)}>
                      {label(k)} <small>{net.index.get(k)?.kind}</small>
                    </button>
                  </li>
                ))}
              </ol>
            </details>
            {!!backup.length && (
              <small>{backup.length} 条电池后备支路，不计为独立市电。</small>
            )}
          </>
        )}
      </div>
      <details className="connections">
        <summary>设备与连接 · {around.length}</summary>
        {around.map((e) => (
          <div key={e.id} className="sideRow">
            <button
              onClick={() => select(e.source === id ? e.target : e.source)}
            >
              {e.source === id ? "下游" : "上游"} ·{" "}
              {label(e.source === id ? e.target : e.source)}
            </button>
            <button title="核对依据" onClick={() => link(e)}>
              <FileSearch />
            </button>
            <button title="移除连接" onClick={() => remove(e)}>
              <X />
            </button>
          </div>
        ))}
        <button className="inline" onClick={add}>
          <Plus />
          添加连接
        </button>
        {Object.entries(n.attrs).map(([k, v]) => (
          <p key={k}>
            {k}　{v}
          </p>
        ))}
      </details>
    </div>
  );
}
