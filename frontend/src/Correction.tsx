import { useState } from "react";
import { X } from "lucide-react";
import {
  nameOf,
  type Changes,
  type Correction,
  type Device,
  type Network,
  type Link,
} from "./topologyModel";
export type Form = {
  type: "edit" | "add" | "replace";
  link?: Link;
  draft?: Correction;
};
export function Editor({
  net,
  n,
  form,
  close,
  apply,
  c,
  busy,
  error,
}: {
  net: Network;
  n: Device;
  form: Form;
  close: () => void;
  apply: (changes: Changes) => void;
  c: Changes;
  busy: boolean;
  error: string;
}) {
  const [name, rename] = useState(form.draft?.name || n.attrs.人工名称 || n.id),
    [kind, retype] = useState(form.draft?.kind || n.kind),
    [state, change] = useState(form.draft?.state || n.attrs.正常状态 || "");
  const [from, setFrom] = useState(form.link?.source || n.id),
    [to, setTo] = useState(form.link?.target || ""),
    [both, direction] = useState(form.link?.direction === "both");
  const [find, search] = useState("");
  const edit = form.type === "edit",
    old = form.link;
  const choices = net.nodes.filter((x) =>
    [nameOf(x), x.id, x.kind]
      .join(" ")
      .toLowerCase()
      .includes(find.toLowerCase()),
  );
  const invalid =
    !net.index.has(from) || !net.index.has(to)
      ? "请选择两端设备"
      : from === to
        ? "不能连接设备自身"
        : net.edges.some(
              (e) =>
                (e.source === from && e.target === to) ||
                (e.source === to &&
                  e.target === from &&
                  (both || e.direction === "both")),
            )
          ? "关系已存在，请直接复核或恢复原连接"
          : "";
  return (
    <div className="veil">
      <article className="fix">
        <h2>
          {edit ? "修正设备" : old ? "重新选择连接对象" : "添加连接"}
          <button onClick={close}>
            <X />
          </button>
        </h2>
        {edit ? (
          <>
            {form.draft && (
              <p className="alertBox">
                已填入 GLM 建议，请逐项核对。原值为{" "}
                {[nameOf(n), n.kind, n.attrs.正常状态]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            )}
            <p>原始标识　{n.id}</p>
            <label>
              显示名称
              <input
                maxLength={160}
                value={name}
                onChange={(e) => rename(e.target.value)}
              />
            </label>
            <label>
              设备类型
              <input
                list="kinds"
                value={kind}
                maxLength={60}
                onChange={(e) => retype(e.target.value)}
              />
            </label>
            <datalist id="kinds">
              {Array.from(
                new Set([
                  ...net.nodes.map((x) => x.kind),
                  "电源",
                  "断路器",
                  "开关",
                  "熔断器",
                  "双电源切换",
                  "直流电源",
                  "整流器",
                  "末端负载",
                ]),
              ).map((k) => (
                <option key={k}>{k}</option>
              ))}
            </datalist>
            <label>
              设计常态
              <select value={state} onChange={(e) => change(e.target.value)}>
                <option value="">不适用</option>
                <option>未知</option>
                <option>合闸</option>
                <option>分闸</option>
              </select>
            </label>
          </>
        ) : (
          <>
            <p>
              可改上游或下游。
              {old
                ? "原关系将保留为已排除，撤销后可恢复。"
                : "添加后立即参与设计追踪。"}
            </p>
            <label>
              筛选两端选项
              <input
                value={find}
                placeholder="输入编号或名称"
                onChange={(e) => search(e.target.value)}
              />
            </label>
            {[from, to].map((value, i) => (
              <label key={i}>
                {i ? "下游设备" : "上游设备"}
                <select
                  value={value}
                  onChange={(e) => (i ? setTo : setFrom)(e.target.value)}
                >
                  <option value="">选择设备</option>
                  {net.nodes
                    .filter((x) => x.id === value || choices.includes(x))
                    .map((x) => (
                      <option key={x.id} value={x.id}>
                        {nameOf(x)} · {x.kind} · #{x.refs[0].seq}
                      </option>
                    ))}
                </select>
              </label>
            ))}
            <label>
              方向
              <select
                value={both ? "both" : "forward"}
                onChange={(e) => direction(e.target.value === "both")}
              >
                <option value="forward">上游 → 下游</option>
                <option value="both">双向联络</option>
              </select>
            </label>
            {invalid && <p>{invalid}</p>}
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="actions">
          <button className="outline" onClick={close}>
            取消
          </button>
          <button
            className="primary"
            disabled={busy || (edit ? !name.trim() || !kind.trim() : !!invalid)}
            onClick={() => {
              const updated = structuredClone(c);
              if (edit)
                updated.devices[n.id] = {
                  name: name.trim() === n.id ? "" : name.trim(),
                  kind: kind.trim(),
                  state: (state ||
                    (/开关|断路器/.test(kind)
                      ? "未知"
                      : "")) as Correction["state"],
                };
              else {
                if (old) {
                  updated.actions[old.id] = "reject";
                  updated.connections = updated.connections.filter(
                    (e) => e.replaces !== old.id,
                  );
                }
                updated.connections.push({
                  source: from,
                  target: to,
                  direction: both ? "both" : "forward",
                  replaces: old?.id || "",
                });
              }
              apply(updated);
            }}
          >
            保存并重新校验
          </button>
        </div>
      </article>
    </div>
  );
}
