import { useEffect, useRef, useState } from "react";
import { Sparkles } from "lucide-react";
import type { Correction, Device, Link } from "./topologyModel";

export type Capture = () => string;
type Advice = Correction & {
  verdict: "一致" | "冲突" | "待核";
  evidence: string;
};

interface Props {
  project: string;
  revision: number;
  version: number;
  device: Device;
  edge?: Link;
  capture: () => string[];
  draft: (value: Correction) => void;
}

export function Assistant({
  project,
  revision,
  version,
  device,
  edge,
  capture,
  draft,
}: Props) {
  const [busy, wait] = useState(false);
  const [answer, set] = useState<Advice>();
  const [error, fail] = useState("");
  const [images, preview] = useState<string[]>([]);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  function prepare() {
    fail("");
    set(undefined);
    try {
      const clips = capture();
      if (clips.length !== (edge ? 2 : 1) || clips.some((s) => !s))
        throw Error();
      preview(clips);
    } catch {
      fail("请等待原图加载，或调整视图后重试。");
    }
  }
  async function send() {
    if (request.current) return;
    const control = new AbortController();
    request.current = control;
    wait(true);
    fail("");
    try {
      const r = await fetch("/api/topology/" + project + "/inspect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          revision,
          version,
          device: device.id,
          edge: edge?.id || "",
          images,
        }),
        signal: control.signal,
      });
      const data = await r.json();
      if (!r.ok)
        throw Error(
          typeof data.detail === "string" ? data.detail : "无法识别该区域",
        );
      set(data);
    } catch (e) {
      if (!control.signal.aborted) fail((e as Error).message);
    } finally {
      request.current = null;
      wait(false);
    }
  }
  return (
    <section className="glm">
      <div className="sideRow">
        <strong>
          <Sparkles /> GLM 辅助识别
        </strong>
        {!images.length ? (
          <button onClick={prepare}>预览选区</button>
        ) : busy ? (
          <span role="status">识别中，仍可查看原图…</span>
        ) : (
          <button
            onClick={() => {
              preview([]);
              set(undefined);
              fail("");
            }}
          >
            {answer ? "收起" : "取消"}
          </button>
        )}
      </div>
      {!images.length && !error && (
        <small>平移或缩放原图，选取需要核对的区域。</small>
      )}
      {images.length > 0 && (
        <div className="glmPreview">
          {images.map((img, i) => (
            <a
              key={i}
              href={img}
              download={"选区" + (i + 1) + ".png"}
              title="下载本次选区"
            >
              <img src={img} alt={"选区" + (i + 1)} />
            </a>
          ))}
          {!answer ? (
            <div>
              <small>
                仅发送这
                {edge
                  ? "两张截图、两端编号及相关 CAD 标注"
                  : "张截图和设备编号"}
                至硅基流动，按用量计费。{!busy && "调整视图后请重新取图。"}
              </small>
              {!busy && (
                <div>
                  <button onClick={prepare}>重新取图</button>
                  <button className="primary" onClick={send}>
                    发送并识别
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div role="status">
              <b>{answer.verdict}</b>　{answer.evidence}
              {!edge && (
                <p>
                  {[answer.name, answer.kind, answer.state]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              )}
              <small>
                {edge
                  ? "仅供参考，请根据原图确认或拒绝连接。"
                  : "仅供参考，保存修正后才会更新拓扑。"}
              </small>
              {!edge && (answer.name || answer.kind || answer.state) && (
                <button className="outline" onClick={() => draft(answer)}>
                  核对并修正
                </button>
              )}
            </div>
          )}
        </div>
      )}
      {error && <div role="alert">{error} 本地识别结果未改变。</div>}
    </section>
  );
}
