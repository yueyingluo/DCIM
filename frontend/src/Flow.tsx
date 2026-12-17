import { useState } from "react";
import {
  Layers,
  ArrowDown,
  BatteryCharging,
  Box,
  Cable,
  ChevronRight,
  CircuitBoard,
  Cpu,
  GitFork,
  Server,
  Zap,
} from "lucide-react";
import {
  brief,
  isEnd,
  isSource,
  trace,
  supply,
  type Network,
  type Device,
} from "./topologyModel";
export function Glyph({ n }: { n: Device }) {
  const Icon = isSource(n)
    ? Zap
    : n.kind === "变压器"
      ? CircuitBoard
      : n.kind === "UPS"
        ? BatteryCharging
        : n.kind === "母线"
          ? GitFork
          : n.kind === "列头柜"
            ? Server
            : isEnd(n)
              ? Cpu
              : n.attrs.正常状态
                ? Cable
                : Box;
  return (
    <i
      className={
        "glyph " +
        (isSource(n)
          ? "power"
          : n.kind === "UPS"
            ? "ups"
            : n.attrs.正常状态
              ? "breaker"
              : "")
      }
    >
      <Icon />
    </i>
  );
}
interface Props {
  net: Network;
  n: Device;
  pick: (id: string) => void;
}
function route(
  net: Network,
  n: Device,
  policy: "design" | "strict" | "possible",
) {
  const up = trace(net, n.id, true, policy),
    down = trace(net, n.id, false, policy);
  const sources = net.nodes.filter((x) => isSource(x) && up.has(x.id));
  const ends = net.nodes.filter((x) => isEnd(x) && down.has(x.id));
  const primary = {
    ...net,
    active: net.active.filter((e) => e.direction === "forward"),
  };
  const directUp = trace(primary, n.id, true, policy),
    directDown = trace(primary, n.id, false, policy);
  const first =
    sources.find((x) => directUp.has(x.id))?.id ||
    sources[0]?.id ||
    Array.from(up.keys()).pop();
  const last =
    ends.find((x) => directDown.has(x.id))?.id ||
    ends[0]?.id ||
    Array.from(down.keys()).pop();
  const incoming = first
    ? [...(directUp.get(first) || up.get(first)!)].reverse()
    : [];
  const outgoing = last
    ? (directDown.get(last) || down.get(last)!).slice(1)
    : [];
  // Stop at a cycle. Removing an intermediate step would imply a nonexistent connection.
  const cycle = outgoing.findIndex((id) => incoming.includes(id));
  const ids = incoming.concat(cycle < 0 ? outgoing : outgoing.slice(0, cycle));
  return { ids, sources, ends, up, down };
}
export function Flow({
  net,
  n,
  pick,
  analysis,
}: { analysis: boolean } & Props) {
  const [depth, level] = useState(0),
    [strict, limit] = useState(false),
    [outage, trip] = useState("");
  const [overview, overviewMode] = useState(false);
  const mode = analysis ? (strict ? "strict" : "possible") : "design";
  const { ids, sources, ends, up, down } = route(net, n, mode);
  const steps = ids.map((k) => net.index.get(k)!);
  const unknown = steps.filter((x) => x.attrs.正常状态 === "未知");
  const before =
      outage && analysis ? supply(net, "", strict) : new Set<string>(),
    after =
      outage && analysis ? supply(net, outage, strict) : new Set<string>();
  const victims = net.nodes.filter(
    (x) => isEnd(x) && before.has(x.id) && !after.has(x.id),
  );
  const path = steps.filter((x, i) => {
    if (i === 0 || i === steps.length - 1 || x.id === n.id || depth === 2)
      return true;
    if (
      isSource(x) ||
      isEnd(x) ||
      ["变压器", "UPS", "列头柜", "整流器", "逆变器"].includes(x.kind)
    )
      return true;
    if (depth === 0) return false;
    return (
      x.kind === "母线" ||
      (!!x.attrs.柜号 && x.attrs.柜号 !== steps[i - 1]?.attrs.柜号)
    );
  });
  const blocked = steps.some((x) => x.attrs.正常状态 === "分闸");
  return (
    <div className="flow">
      <div className="flowTop">
        <h3>{analysis ? "供电追踪" : "项目拓扑"}</h3>
        {!analysis && (
          <button
            className="overviewToggle"
            onClick={() => overviewMode(!overview)}
          >
            <Layers />
            {overview ? "返回链路" : "全项目分支"}
          </button>
        )}
        <div className="level">
          {["系统级", "柜体级", "回路级"].map((v, i) => (
            <button
              key={v}
              aria-pressed={i === depth}
              onClick={() => {
                level(i);
                overviewMode(false);
              }}
            >
              {v}
            </button>
          ))}
        </div>
      </div>
      {overview && !analysis ? (
        <Overview
          net={net}
          n={n}
          pick={(k) => {
            pick(k);
            overviewMode(false);
          }}
        />
      ) : (
        <>
          {analysis ? (
            <div className="analysisOptions">
              <label>
                <input
                  type="checkbox"
                  checked={strict}
                  onChange={(e) => limit(e.target.checked)}
                />
                只通过已知合闸开关
              </label>
              <button
                className="outline"
                onClick={() => trip(outage ? "" : n.id)}
              >
                {outage ? "结束模拟" : "模拟此设备退出"}
              </button>
            </div>
          ) : null}
          {outage && analysis && (
            <div className="alertLine">
              模拟移除 {brief(net.index.get(outage)!)} 后，{victims.length}{" "}
              个已建模末端失去可达电源。未模拟自动切换。
              <div className="chips">
                {victims.map((x) => (
                  <button key={x.id} onClick={() => pick(x.id)}>
                    {brief(x)}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="metrics">
            <span>
              上游设备 <b>{Math.max(0, up.size - 1)}</b>
            </span>
            <span>
              下游设备 <b>{Math.max(0, down.size - 1)}</b>
            </span>
            <span>
              末端去向 <b>{ends.length}</b>
            </span>
          </div>
          <div className="routeInfo">
            {analysis
              ? (strict ? "分闸、未知均阻断" : "分闸阻断，未知按可能导通计算") +
                " · 不代表现场带电状态"
              : "示例路径 · 包含联络与旁路的设计关系，不代表通电"}{" "}
          </div>
          {!sources.length && (
            <div className="alertLine">
              {analysis && n.attrs.正常状态 === "分闸"
                ? "当前开关常态为分闸，供电追踪在此停止。"
                : analysis && strict && n.attrs.正常状态 === "未知"
                  ? "当前开关常态未知，严格模式在此停止。"
                  : "未追溯到已建模电源，请检查上游缺口或开关状态。"}
            </div>
          )}
          {analysis && !!unknown.length && (
            <p>本路径有 {unknown.length} 个开关常态未知</p>
          )}
          {blocked && <p>路径中含正常分闸开关</p>}
          <div className="chain">
            {path.map((x, i) => {
              const gap = i
                ? ids.indexOf(x.id) - ids.indexOf(path[i - 1].id) - 1
                : 0;
              const options = net.active.filter(
                (e) => e.source === x.id && e.direction !== "both",
              );
              return (
                <div key={x.id}>
                  {i > 0 && (
                    <div className="wire">
                      <ArrowDown />
                      {gap > 0 && (
                        <button onClick={() => level(2)}>
                          展开 {gap} 个中间节点
                        </button>
                      )}
                    </div>
                  )}
                  <button
                    className="station"
                    aria-pressed={n.id === x.id}
                    onClick={() => pick(x.id)}
                  >
                    <Glyph n={x} />
                    <span>
                      <strong>
                        {depth === 1 && x.attrs.柜号 && !x.attrs.人工名称
                          ? x.attrs.柜号
                          : brief(x)}
                      </strong>
                      <small>
                        {x.kind}
                        {"　"}
                        {x.attrs.用途 ||
                          x.attrs.容量 ||
                          x.attrs.电压 ||
                          x.attrs.区域}
                      </small>
                    </span>
                    <span className="spacer" />
                    {x.attrs.正常状态 && (
                      <small className="chip">{x.attrs.正常状态}</small>
                    )}
                    <small>#{x.refs[0].seq}</small>
                    <ChevronRight />
                  </button>
                  {options.length > 1 && (
                    <details className="fork">
                      <summary>查看 {options.length} 条设计分支</summary>
                      <div className="chips">
                        {options.map((e) => (
                          <button key={e.id} onClick={() => pick(e.target)}>
                            {brief(net.index.get(e.target)!)}
                          </button>
                        ))}
                      </div>
                    </details>
                  )}
                </div>
              );
            })}
          </div>
          {analysis && (
            <div className="resultList">
              {[
                ["可达电源", sources],
                [
                  "上游追踪",
                  net.nodes.filter((x) => x.id !== n.id && up.has(x.id)),
                ],
                [
                  "下游追踪",
                  net.nodes.filter((x) => x.id !== n.id && down.has(x.id)),
                ],
              ].map(([title, rows]) => (
                <details key={String(title)} open={title === "可达电源"}>
                  <summary>
                    {String(title)} · {rows.length}
                  </summary>
                  <div className="chips">
                    {(rows as Device[]).map((x) => (
                      <button key={x.id} onClick={() => pick(x.id)}>
                        {brief(x)}
                      </button>
                    ))}
                  </div>
                </details>
              ))}
            </div>
          )}
        </>
      )}{" "}
    </div>
  );
}

function Overview({ net, n, pick }: Props) {
  const forward = {
    ...net,
    active: net.active.filter((e) => e.direction === "forward"),
  };
  const incoming = new Set(forward.active.map((e) => e.target));
  const sources = net.nodes.filter(
    (x) =>
      (isSource(x) && x.kind !== "蓄电池") ||
      (x.kind === "变压器" && !incoming.has(x.id)),
  );
  return (
    <div className="branches">
      <p>
        按主供方向汇总，不列电池支路，不穿过双向联络和维护旁路。展开任一电源查看分支。
      </p>
      {sources.map((src) => {
        const ids = trace(forward, src.id);
        const reachable = net.nodes.filter(
          (x) => ids.has(x.id) && x.id !== src.id,
        );
        const items = reachable.filter(
          (x) =>
            ["变压器", "母线", "UPS", "列头柜"].includes(x.kind) &&
            !(x.kind === "母线" && x.attrs.区域),
        );
        return (
          <details key={src.id} open={ids.has(n.id) && src.kind === "市电"}>
            <summary>
              <Glyph n={src} /> {brief(src)}
              {"　"}
              <small>
                {reachable.length} 个下游 · {reachable.filter(isEnd).length}{" "}
                个末端
              </small>
            </summary>
            <button className="textAct" onClick={() => pick(src.id)}>
              沿此电源查看 <ChevronRight />
            </button>
            {["变压器", "母线", "UPS", "列头柜"].map((kind) => {
              const group = items.filter((x) => x.kind === kind);
              return (
                group.length > 0 && (
                  <div key={kind}>
                    <small>
                      {kind} · {group.length}
                    </small>
                    <div className="chips">
                      {group.map((x) => (
                        <button
                          key={x.id}
                          aria-pressed={n.id === x.id}
                          onClick={() => pick(x.id)}
                        >
                          {brief(x)}
                        </button>
                      ))}
                    </div>
                  </div>
                )
              );
            })}
          </details>
        );
      })}
      {!sources.length && <p>尚未识别电源。可在设备目录中选择设备核对。</p>}
    </div>
  );
}
