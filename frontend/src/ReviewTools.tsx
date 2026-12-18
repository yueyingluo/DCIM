import { useState } from "react";
import {
  ArrowRight,
  ChevronRight,
  X,
  Undo2,
  Layers,
  ScanSearch,
} from "lucide-react";
import {
  type Changes,
  type Network,
  type Graph,
  type Link,
  nameOf,
  resolve,
} from "./topologyModel";
import { run, audit, load, compareRuns } from "./power";
import {
  type LocalRule,
  type Priority,
  coverage,
  candidates,
  commitRule,
  describe,
  undoBatch,
} from "./reviewModel";

type Save = (next: Changes) => void;
type QueueProps = {
  net: Network;
  items: Priority[];
  pick: (id: string) => void;
  inspect: (e: Link) => void;
  edit: (id: string) => void;
  strict: boolean;
};

export function Queue({ net, items, pick, inspect, edit, strict }: QueueProps) {
  const [query, search] = useState(""),
    [group, filter] = useState("全部");
  const stats = coverage(net, items);
  const visible = items.filter(
    (r) =>
      (group === "全部" || group === r.group) &&
      [
        r.id,
        r.detail,
        r.title,
        r.edge?.source,
        net.index.get(r.object)?.attrs.人工名称,
        ...r.loads,
      ]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  return (
    <section className="tasks priority">
      <div className="scoreBand">
        <div>
          <small>优先审阅　/　{items.length} 项</small>
          <h2>
            {!items.length
              ? "当前没有待核项"
              : stats.total
                ? "前 " + stats.top + " 项覆盖 " + stats.percent + "% 的末端"
                : "当前没有可统计的末端"}
          </h2>
          <span>
            涉及 {stats.count} / {stats.total} 个末端、{stats.devices}{" "}
            台下游设备，已去重
          </span>
        </div>
        <div
          className="meter"
          style={{
            background:
              "conic-gradient(#70dfbf " + stats.percent + "%, #ffffff28 0)",
          }}
        >
          <b>{stats.total ? stats.percent + "%" : "—"}</b>
        </div>
      </div>
      <details className="measure">
        <summary>如何排序和计算覆盖率？</summary>
        按末端数、其他下游设备数依次降序。按{strict ? "严格阻断" : "默认假设"}
        的设计工况，从待核点沿供电方向统计，遇到其他断开的开关即停。待核连接只从接收端起算，不并入其他路径。分母为当前范围全部末端，含未配对柜。摘要始终按全队列前三项的并集计算，表示潜在涉及范围，不能推断停电或已完成审阅。
      </details>
      <div className="taskbar">
        <select
          aria-label="问题类别"
          value={group}
          onChange={(e) => filter(e.target.value)}
        >
          {["全部", "跨图拼接", "未知常态", "供电逻辑", "设备连接"].map((k) => (
            <option key={k} value={k}>
              {k} · {items.filter((r) => k === "全部" || r.group === k).length}
            </option>
          ))}
        </select>
        <input
          placeholder="搜索设备、问题或末端"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
      </div>
      <div className="rankList">
        {visible.map((item, i) => {
          const n = net.index.get(item.object),
            rank = items.indexOf(item) + 1;
          return (
            <div
              className="priorityRow"
              key={item.id + item.title + item.detail + i}
            >
              <span className={rank <= 3 ? "lead" : ""}>{rank}</span>
              <div>
                <strong>
                  {item.edge ? item.title : n ? nameOf(n) : item.id}
                </strong>
                <small>
                  {item.group} · #{item.sheet || n?.refs[0].seq}
                  {" · "}
                  {item.edge || item.group === "未知常态"
                    ? item.detail
                    : item.title + " · " + item.detail}
                </small>
              </div>
              <details>
                <summary>
                  {item.loads.length} 末端 · {item.devices.length} 设备
                </summary>
                <div className="chipList">
                  {[...item.loads, ...item.devices].map((k) => (
                    <button key={k} onClick={() => pick(k)}>
                      {nameOf(net.index.get(k)!)}
                    </button>
                  ))}
                  {!item.loads.length && !item.devices.length && "无可达下游"}
                </div>
              </details>
              <div className="rowBtns">
                {!item.edge && item.group === "未知常态" && (
                  <button onClick={() => pick(item.id)}>定位</button>
                )}
                <button
                  onClick={() =>
                    item.edge
                      ? inspect(item.edge)
                      : item.group === "未知常态"
                        ? edit(item.id)
                        : pick(item.id)
                  }
                >
                  {item.edge
                    ? "核对连接"
                    : item.group === "未知常态"
                      ? "核对常态"
                      : "定位设备"}
                  <ChevronRight />
                </button>
              </div>
            </div>
          );
        })}
      </div>
      {!visible.length && <div className="clear">没有符合条件的待核项</div>}
    </section>
  );
}

interface PreviewProps {
  graph: Graph;
  c: Changes;
  rule: LocalRule;
  busy: boolean;
  error: string;
  close: () => void;
  save: Save;
  strict: boolean;
}

export function RulePreview({
  graph,
  c,
  rule,
  busy,
  error,
  close,
  save,
  strict,
}: PreviewProps) {
  const [r, set] = useState(rule),
    [excluded, skip] = useState(new Set<string>());
  const existing = c.localRules?.some((x) => x.id === r.id);
  const seed = graph.nodes.find((n) => n.id === r.source);
  const { matches, protectedCount, invalid } = candidates(graph, c, r);
  const chosen = new Set(
    matches.filter((x) => !excluded.has(x.node.id)).map((x) => x.node.id),
  );
  const next = invalid ? c : commitRule(graph, c, r, chosen);
  const baseline = resolve(graph, c),
    future = resolve(graph, next);
  function stats(net: Network) {
    const base = run(net, new Set(), false, strict);
    return {
      base,
      reachable: net.nodes.filter((n) => load(n) && base.paths.has(n.id))
        .length,
      issues: audit(net, base).length,
    };
  }
  const before = stats(baseline),
    after = stats(future);
  const delta = compareRuns(baseline, before.base, future, after.base);
  const terminals = (ids: string[]) =>
    ids.filter((k) => load(baseline.index.get(k)!));
  const lost = terminals(delta.lost),
    reduced = terminals(delta.reduced),
    battery = terminals(delta.batteryOnly);
  const uncertain = before.base.limited || after.base.limited;
  function diff(kind: string, state: string, name: string) {
    return [r.kind && kind, r.state && state, r.template && name]
      .filter(Boolean)
      .join(" · ");
  }
  const prompt = existing ? "重新预览" : "提炼项目规则";
  return (
    <div className="veil">
      <article className="rulePreview">
        <h2>
          {prompt}
          <button aria-label="关闭预览" onClick={close}>
            <X />
          </button>
        </h2>
        <p>来自 {rule.source} · 仅限当前项目</p>
        <div className="ruleCriteria">
          <strong>匹配相同编号格式、类型、用途、规格与原常态</strong>
          <div>
            {[
              seed?.kind,
              seed?.attrs.用途,
              seed?.attrs.型号 || seed?.attrs.参数,
              seed?.attrs.额定电流,
              seed?.attrs.正常状态,
            ]
              .filter(Boolean)
              .join(" · ")}
          </div>
          <div className="chipList">
            <select
              disabled={existing}
              aria-label="匹配范围"
              value={r.sheet}
              onChange={(e) => set({ ...r, sheet: e.target.value })}
            >
              <option value="">全部核心图</option>
              {seed && (
                <option value={seed.refs[0].sheet}>
                  仅 #{seed.refs[0].seq} 图
                </option>
              )}
            </select>
            {rule.kind && (
              <label>
                <input
                  type="checkbox"
                  disabled={existing}
                  checked={!!r.kind}
                  onChange={(e) =>
                    set({ ...r, kind: e.target.checked ? rule.kind : "" })
                  }
                />
                类型改为 {rule.kind}
              </label>
            )}
            {rule.state && (
              <label>
                <input
                  type="checkbox"
                  disabled={existing}
                  checked={!!r.state}
                  onChange={(e) =>
                    set({ ...r, state: e.target.checked ? rule.state : "" })
                  }
                />
                常态改为 {rule.state}
              </label>
            )}
          </div>
          {(rule.template || (!existing && c.devices[r.source]?.name)) && (
            <label>
              名称模板
              <input
                disabled={existing}
                aria-label="名称模板"
                value={r.template}
                maxLength={160}
                placeholder="例如 出线-{编号}"
                onChange={(e) => set({ ...r, template: e.target.value })}
              />
            </label>
          )}
        </div>
        <div className="sideRow">
          <h3>变更预览</h3>
          <small>
            已选 {chosen.size} / {matches.length} · 跳过 {protectedCount}{" "}
            项已修正或已明确常态
          </small>
        </div>
        {invalid ? (
          <p className="alertBox">{invalid}</p>
        ) : (
          <>
            <div className="diffTable">
              <label>
                <input
                  type="checkbox"
                  disabled={!matches.length}
                  checked={!!matches.length && chosen.size === matches.length}
                  onChange={(e) =>
                    skip(
                      new Set(
                        e.target.checked ? [] : matches.map((x) => x.node.id),
                      ),
                    )
                  }
                />
                全选其他匹配项
              </label>
              {matches.map(({ node, change }) => (
                <label key={node.id}>
                  <input
                    type="checkbox"
                    checked={chosen.has(node.id)}
                    onChange={(e) => {
                      const ex = new Set(excluded);
                      if (e.target.checked) ex.delete(node.id);
                      else ex.add(node.id);
                      skip(ex);
                    }}
                  />
                  <span>
                    #{node.refs[0].seq}　{node.id}
                  </span>
                  <del>{diff(node.kind, node.attrs.正常状态, node.id)}</del>
                  <ArrowRight />
                  <strong>
                    {diff(change.kind, change.state, change.name)}
                  </strong>
                </label>
              ))}
              {!matches.length && (
                <p>暂无其他未确认的匹配项。已保存的规则可以稍后重新预览。</p>
              )}
            </div>
            <div className="forecast">
              <div className="forecastStats">
                <span>{strict ? "严格阻断" : "设计工况"}</span>
                <span>
                  可供电末端 {before.reachable} → {after.reachable}
                </span>
                <span>
                  校验问题 {before.issues} → {after.issues}
                </span>
              </div>
              {uncertain ? (
                <strong>路径数量超限，无法完整预测影响。请分批核查。</strong>
              ) : (
                lost.length + reduced.length > 0 && (
                  <details>
                    <summary>
                      末端变化 · 完全停电 {lost.length} · 失去冗余{" "}
                      {reduced.length}
                      {battery.length
                        ? "（其中 " + battery.length + " 个仅靠电池）"
                        : ""}
                    </summary>
                    {[...lost, ...reduced].map((k) => (
                      <div key={k}>
                        {nameOf(baseline.index.get(k)!)} ·{" "}
                        {lost.includes(k)
                          ? "完全停电"
                          : battery.includes(k)
                            ? "仅靠电池"
                            : "失去冗余"}
                      </div>
                    ))}
                  </details>
                )
              )}
            </div>
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="sideRow">
          <button onClick={close}>取消</button>
          {!existing && (
            <button
              className="outline"
              disabled={!!invalid || busy}
              onClick={() => save(commitRule(graph, c, r, new Set()))}
            >
              仅保存规则
            </button>
          )}
          <button
            className="primary"
            disabled={!!invalid || busy || uncertain || !chosen.size}
            onClick={() => save(next)}
          >
            确认应用 {chosen.size} 项
          </button>
        </div>
      </article>
    </div>
  );
}

export function Rules({
  c,
  preview,
  save,
  busy,
}: {
  c: Changes;
  preview: (r: LocalRule) => void;
  save: Save;
  busy: boolean;
}) {
  return (
    <section className="tasks ruleBook">
      <h3>
        <Layers />
        项目规则
      </h3>
      <p>
        规则只在预览并确认后应用。撤销批次会保留之后的单独修正和最初的样例。
      </p>
      {!c.localRules?.length && (
        <div className="clear">保存一次设备修正后，选择「提炼规则」。</div>
      )}
      {c.localRules?.map((r) => {
        const batches = c.batches?.filter((b) => b.rule === r.id) || [];
        return (
          <div key={r.id} className="ruleEntry">
            <div className="sideRow">
              <div>
                <strong>
                  {r.source}　→　{describe(r)}
                </strong>
                <p>
                  {r.sheet ? "同张图" : "全部核心图"} ·{" "}
                  {r.signature
                    .split("|")
                    .slice(1, 5)
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
              <button className="outline" onClick={() => preview(r)}>
                <ScanSearch />
                预览匹配项
              </button>
              {!batches.length && (
                <button
                  disabled={busy}
                  onClick={() =>
                    save({
                      ...c,
                      localRules: c.localRules?.filter((x) => x.id !== r.id),
                    })
                  }
                >
                  删除规则
                </button>
              )}
            </div>
            {batches.map((b) => {
              const active = b.targets.filter(
                (k) => c.devices[k]?.batchId === b.id,
              );
              return (
                <div className="sideRow batch" key={b.id}>
                  <details>
                    <summary>
                      批次 {b.id} · 仍生效 {active.length} / {b.targets.length}{" "}
                      项
                    </summary>
                    {b.targets.map((k) => (
                      <p key={k}>
                        {k}
                        {active.includes(k) ? "" : " · 已单独处理"}
                      </p>
                    ))}
                  </details>
                  <button disabled={busy} onClick={() => save(undoBatch(c, b))}>
                    <Undo2 />
                    {active.length ? "撤销批次" : "移除记录"}
                  </button>
                </div>
              );
            })}
          </div>
        );
      })}
    </section>
  );
}
