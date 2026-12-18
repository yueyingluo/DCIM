import { useState } from "react";
import { ChevronRight, Check, ArrowUpRight, Undo2 } from "lucide-react";
import type { Project, Sheet } from "./model";
import { type Changes, type Network, type Link, nameOf } from "./topologyModel";
import { normal, type Finding } from "./power";
import { Queue, Rules } from "./ReviewTools";
import type { LocalRule, Priority } from "./reviewModel";
interface Props {
  items: Priority[];
  strict: boolean;
  createRule: (key: string) => void;
  preview: (r: LocalRule) => void;
  save: (next: Changes) => void;
  correct: (id: string) => void;
  section: number;
  choose: (i: number) => void;
  report: () => void;
  p: Project;
  issues: Finding[];
  net: Network;
  c: Changes;
  open: (s: Sheet) => void;
  review: (s: Sheet) => void;
  pick: (id: string) => void;
  inspect: (e: Link) => void;
  reset: (e: Link) => void;
  restore: (id: string) => void;
  back: () => void;
  busy: boolean;
}
export function Review({
  items,
  strict,
  createRule,
  preview,
  save,
  correct,
  section,
  choose,
  report,
  p,
  issues,
  net,
  c,
  open,
  review,
  pick,
  inspect,
  reset,
  restore,
  back,
  busy,
}: Props) {
  const [q, search] = useState(""),
    [done, history] = useState(false);
  const rows: {
    title: string;
    sub: string;
    action: string;
    click: () => void;
    extra?: () => void;
    label?: string;
    seed?: string;
    group: number;
    resolved: boolean;
  }[] = [];
  const primary = (s: Sheet) =>
    net.nodes.some((n) => n.refs.some((r) => s.id === r.sheet));
  for (const s of [...p.sheets].sort(
    (a, b) => Number(primary(b)) - Number(primary(a)),
  )) {
    const resolved = !!(s.approved || s.excluded);
    rows.push({
      title: "#" + s.seq + "　" + s.title,
      sub: [
        primary(s) ? "核心图" : "",
        s.number,
        s.excluded
          ? "已排除"
          : s.approved
            ? "已放行"
            : s.issues.join(" · ") || "自检通过，待放行",
      ]
        .filter(Boolean)
        .join("　"),
      action: "查看图纸",
      click: () => open(s),
      extra: s.issues.length && !resolved ? undefined : () => review(s),
      label: s.excluded ? "恢复" : s.approved ? "撤销放行" : "放行",
      group: 0,
      resolved,
    });
  }
  for (const [k, title] of Object.entries(p.missing))
    rows.push({
      title: k + " · " + title,
      sub: "未匹配目录项",
      group: 0,
      resolved: false,
      click: report,
      action: "查看对账",
    });
  for (const f of issues) {
    const node = net.index.get(f.id);
    rows.push({
      title: f.title,
      sub:
        (f.sheet ? "#" + f.sheet : node ? "#" + node.refs[0].seq : "") +
        "　" +
        f.detail,
      action: f.edge ? "核对连接" : "定位设备",
      click: () => (f.edge ? inspect(f.edge) : pick(f.id)),
      group: f.group === "供电逻辑" ? 2 : 1,
      resolved: false,
    });
  }
  for (const k of Object.keys(c.devices))
    if (net.index.has(k))
      rows.push({
        title: nameOf(net.index.get(k)!),
        seed: c.devices[k].batchId ? undefined : k,
        sub:
          (c.devices[k].batchId
            ? "批次 " + c.devices[k].batchId + " · "
            : "设备修正 · ") +
          k +
          " · " +
          c.devices[k].kind +
          " " +
          c.devices[k].state,
        action: "查看设备",
        click: () => pick(k),
        extra: () => restore(k),
        label: "恢复识别值",
        group: 3,
        resolved: true,
      });
  for (const e of net.edges) {
    const manual = e.status === "manual",
      action = c.actions[e.id];
    if (!action && !manual) continue;
    rows.push({
      title: e.source + " → " + e.target,
      sub:
        (manual ? "人工新增" : action === "accept" ? "已确认" : "已排除") +
        "　" +
        e.reason,
      action: manual ? "查看设备" : "核对连接",
      click: () => (manual ? pick(e.source) : inspect(e)),
      extra: () => reset(e),
      label: "撤销",
      group: 3,
      resolved: true,
    });
  }
  for (const e of net.active) {
    rows.push({
      title: e.source + " → " + e.target,
      sub: [
        e.cross ? "跨图" : "图内",
        e.status === "manual" || c.actions[e.id] ? "人工" : "自动",
        e.reason,
      ].join(" · "),
      action: "核对连接",
      click: () => inspect(e),
      group: 1,
      resolved: true,
    });
  }
  for (const n of net.nodes)
    if (normal(n).startsWith("假设"))
      rows.push({
        title: nameOf(n),
        sub:
          "#" +
          n.refs[0].seq +
          " · " +
          (n.attrs.用途 || n.kind) +
          " · " +
          normal(n),
        group: 4,
        resolved: false,
        action: "核对常态",
        click: () => pick(n.id),
      });
  const groups = [
    "图纸整理",
    "连接与拼接",
    "供电逻辑",
    "人工修正",
    "未知常态",
    "优先审阅",
    "项目规则",
  ];
  const order = net.nodes.length ? [5, 0, 1, 2, 4, 3, 6] : [0];
  const current = order.includes(section) ? section : 0;
  const chosen = rows
    .filter((r) => r.group === current && (current > 1 || r.resolved === done))
    .filter((r) =>
      (r.title + r.sub).toLowerCase().includes(q.trim().toLowerCase()),
    );
  return (
    <div className="reviewDesk">
      <div className="headingLine">
        <h2>校对管理</h2>
        <button className="outline" onClick={back}>
          {net.nodes.length ? "返回拓扑" : "返回图纸"} <ArrowUpRight />
        </button>
      </div>
      <div className="reviewLayout">
        <div className="categories">
          {order.map((i) => (
            <button
              key={i}
              aria-pressed={current === i}
              onClick={() => {
                choose(i);
                search("");
                history(false);
              }}
            >
              {groups[i]}
              <span>
                {i === 5
                  ? items.length
                  : i === 6
                    ? c.localRules?.length || 0
                    : rows.filter(
                        (r) => r.group === i && (i > 1 || !r.resolved),
                      ).length}
              </span>
            </button>
          ))}
          <small>
            图纸按当前文件管理。连接和分析仅覆盖 C 项目的 5
            张核心图。故障模拟不更改设计记录。
          </small>
        </div>
        {current === 5 ? (
          <Queue
            items={items}
            net={net}
            strict={strict}
            pick={pick}
            inspect={inspect}
            edit={correct}
          />
        ) : current === 6 ? (
          <Rules c={c} preview={preview} save={save} busy={busy} />
        ) : (
          <div className="tasks">
            <div className="taskbar">
              <strong>{groups[current]}</strong>
              {current <= 1 && (
                <div className="seg">
                  <button aria-pressed={!done} onClick={() => history(false)}>
                    待处理
                  </button>
                  <button aria-pressed={done} onClick={() => history(true)}>
                    {current === 0 ? "已处理" : "已采用"}
                  </button>
                </div>
              )}
              <input
                placeholder="搜索图号、问题或设备"
                value={q}
                onChange={(e) => search(e.target.value)}
              />
            </div>
            <p>
              {
                [
                  "有拆分风险的图纸请先查看原图。可在图纸整理中改框、分类或撤销放行。",
                  "未确认的候选不会进入供电计算。",
                  "按设计工况检查电源可达性、闭环和多路供电。",
                  "这里列出当前生效的设备与连接修正。图纸放行见图纸整理。",
                  "图纸未给出明确常态，请对照原图后在设备详情中修正。",
                ][current]
              }
            </p>
            {chosen.map((r, i) => (
              <div className="task" key={i}>
                <div>
                  <strong>{r.title}</strong>
                  <small>{r.sub}</small>
                </div>
                {r.seed && (
                  <button onClick={() => createRule(r.seed!)}>提炼规则</button>
                )}
                {r.extra && (
                  <button disabled={busy} onClick={r.extra}>
                    {r.label === "放行" ? <Check /> : <Undo2 />}
                    {r.label}
                  </button>
                )}
                <button onClick={r.click}>
                  {r.action}
                  <ChevronRight />
                </button>
              </div>
            ))}
            {!chosen.length && (
              <div className="clear">
                <Check />
                {q ? "没有匹配项" : "此分组暂无记录"}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
