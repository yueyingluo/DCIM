import { regions } from "./branchLayout";
import { useState, useMemo } from "react";
import {
  Pencil,
  FileSearch,
  Plus,
  X,
  ChevronRight,
  Route as RouteIcon,
  Unplug,
} from "lucide-react";
import {
  type Study,
  normal,
  tie,
  type Route,
  load,
  source as isSource,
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
  switchMode,
  savedCount,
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
  switchMode: (active: boolean) => void;
  savedCount: number;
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
  const endpoint =
    isSource(n) &&
    net.nodes.find(
      (x) =>
        load(x) && result.now.paths.get(x.id)?.some((r) => r.path[0] === id),
    );
  const part = useMemo(() => regions(net).find((p) => p.has(id)), [net, id]);
  const presets = ["市电", "变压器", "UPS"]
    .map((kind) => net.nodes.find((x) => x.kind === kind && part?.has(x.id)))
    .filter((x): x is Device => !!x);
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
            {label(k).split(" / ").at(-1)}
            {result.batteryOnly.includes(k) ? " · 仅电池" : ""}
          </button>
        ))}
      </div>
    </details>
  );
  return (
    <div className="inspector">
      <div className="seg modes" role="group" aria-label="拓扑工具">
        <button aria-pressed={!analysis} onClick={() => switchMode(false)}>
          <RouteIcon />
          供电追踪
        </button>
        <button
          aria-label="故障模拟"
          aria-pressed={analysis}
          onClick={() => switchMode(true)}
        >
          <Unplug />
          故障模拟{savedCount > 0 && <b>{savedCount}</b>}
        </button>
      </div>
      <div
        className="inspectorBody"
        key={(analysis ? "simulate" : "trace") + id}
      >
        <div className="sideRow">
          <small>
            {n.kind} · #{n.refs[0].seq}
          </small>
          <button onClick={source}>
            <FileSearch />
            查看原图
          </button>
        </div>
        <h2>{nameOf(n)}</h2>
        {!analysis && (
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
        )}
        {analysis ? (
          <button className="primary simulateAction" onClick={() => toggle(id)}>
            {result.faults.has(id)
              ? "取消停运"
              : state
                ? "模拟断开"
                : "模拟停运"}
          </button>
        ) : (
          <div className="sideActions">
            <button className="outline" onClick={edit}>
              <Pencil />
              修正设备
            </button>
            <button className="outline" onClick={add}>
              <Plus />
              添加连接
            </button>
          </div>
        )}
        {pending.map((e) => (
          <button key={e.id} className="warning" onClick={() => link(e)}>
            {e.reason} · 核对
            <ChevronRight />
          </button>
        ))}
        {tie(n) && around.length < 2 && (
          <p>母联对侧在本次范围外，不把它当作供电来源。</p>
        )}
        {analysis && (
          <div className="scenario">
            <div className="sideRow">
              <h3>
                {faults.length ? "已停运 · " + faults.length : "快速模拟"}
              </h3>
              {faults.length > 0 && <button onClick={clear}>重置模拟</button>}
            </div>
            <div className="chipList">
              {faults.map((k) => (
                <button
                  key={k}
                  aria-label={"恢复 " + label(k)}
                  onClick={() => toggle(k)}
                >
                  {label(k)}
                  <X />
                </button>
              ))}
            </div>
            {!faults.length && (
              <p>点选图中设备，再模拟停运。可叠加多个故障，不会修改图纸。</p>
            )}
            {!faults.length && (
              <div className="presets">
                {presets.map((x) => (
                  <button
                    key={x.id}
                    title={nameOf(x)}
                    onClick={() => toggle(x.id)}
                  >
                    {x.kind === "市电"
                      ? "市电中断"
                      : x.kind === "UPS"
                        ? "UPS " +
                          (nameOf(x).match(/UPS[- ]?(\d+)/i)?.[1] ||
                            nameOf(x)) +
                          " 故障"
                        : "变压器故障"}
                  </button>
                ))}
              </div>
            )}
            {faults.some((k) => net.index.get(k)?.kind === "市电") && (
              <label>
                <input
                  type="checkbox"
                  disabled={!canTransfer}
                  checked={transfer}
                  onChange={(e) => auto(e.target.checked)}
                />
                切换至柴发（按运行规则）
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
                  <strong>影响范围</strong>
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
                  {!total
                    ? "基准下没有可达对象，无法比较。"
                    : "原有 " + total + " 个可供电对象。"}
                  {net.pending.length > 0 ? "待核连接未计入。" : ""}
                  电池按短时可用计算，不估算续航或容量。
                </p>
              </>
            )}
          </div>
        )}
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
        {!analysis && endpoint && (
          <button className="inline" onClick={() => select(endpoint.id)}>
            从 {label(endpoint.id)} 回看整条路径 <ChevronRight />
          </button>
        )}
        <div className="traceBox">
          <div className="sideRow">
            <h3>{analysis && faults.length ? "模拟后供电来源" : "供电来源"}</h3>
            <small>{current.length} 条有效路径</small>
          </div>
          {!main ? (
            <p>
              {pending.length
                ? "待核连接尚未采用。"
                : result.faults.has(id)
                  ? "该设备已模拟停运。"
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
                  {focus ? "查看所选路径" : "展开第一条路径"} ·{" "}
                  {main.path.length} 个节点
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
        {!analysis && (
          <details className="connections">
            <summary>连接与参数 · {around.length}</summary>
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

            {Object.entries(n.attrs).map(([k, v]) => (
              <p key={k}>
                {k}　{v}
              </p>
            ))}
          </details>
        )}
      </div>
    </div>
  );
}
