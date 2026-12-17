import { useState, useEffect, useRef, useMemo } from "react";
import { createRoot } from "react-dom/client";
import {
  Layers,
  ChevronRight,
  ChevronDown,
  Download,
  Upload,
  Search,
  SlidersHorizontal,
  Check,
  CheckCircle2,
  AlertTriangle,
  ChevronLeft,
  Scan,
  Map,
  FileText,
  Pencil,
  ScanLine,
  Info,
  X,
  ClipboardCheck,
  ArrowUpRight,
  FolderOpen,
  Undo2,
  Plus,
  Ban,
  FileCheck2,
  LoaderCircle,
  PanelRight,
} from "lucide-react";
import {
  categories,
  download,
  geometry,
  intersect,
  offline,
  pad,
  persist,
  projects,
  request,
  state,
  type Project,
  type Sheet,
  type Rect,
} from "./model";
import { Drawing } from "./render";
import { Viewer, MapView } from "./Viewer";
import "./style.css";
import { Topology, CORE } from "./Topology";
const statuses = ["全部状态", "待复核", "自检通过", "已放行", "已排除"];
const kind = (s: Sheet) =>
  s.excluded ? "off" : s.approved ? "ok" : s.issues.length ? "warn" : "pass";
function App() {
  const [module, setModule] = useState(0),
    [entry, enter] = useState("");
  const topo = module !== 0;
  const [list, setList] = useState<Project[]>([]),
    [key, setKey] = useState(""),
    [id, setId] = useState("");
  const [data, setData] = useState<Drawing>(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [toast, setToast] = useState("");
  const [mode, setMode] = useState("sheet"),
    [wide, setWide] = useState(false),
    [popup, pop] = useState("");
  const [q, search] = useState(""),
    [cat, category] = useState(""),
    [status, filter] = useState("全部状态");
  const [draft, edit] = useState<Sheet>(),
    [crop, setCrop] = useState<Rect>([0, 0, 0, 0]);
  const input = useRef<HTMLInputElement>(null),
    active = useRef<HTMLButtonElement>(null);
  const p = list.find((d) => d.key === key);
  const sheet = p?.sheets.find((s) => s.id === id);
  const visible = useMemo(
    () =>
      p?.sheets.filter(
        (s) =>
          (!cat || s.category === cat) &&
          (status === statuses[0] || state(s) === status) &&
          [s.title, s.number, pad(s.seq)]
            .join(" ")
            .toLowerCase()
            .includes(q.toLowerCase().trim()),
      ) || [],
    [p, cat, status, q],
  );
  function reset() {
    search("");
    category("");
    filter(statuses[0]);
  }
  function choose(s: Sheet) {
    setId(s.id);
    setMode("sheet");
    pop("");
  }
  function open(a: Project) {
    enter("");
    reset();
    setKey(a.key);
    choose(
      (a.key === CORE && a.sheets.find((s) => s.seq === 16)) ||
        a.sheets.find((s) => s.title.includes("10kV高压系统单线图")) ||
        a.sheets.find((s) => s.title.includes("高压配电系统示意图")) ||
        a.sheets[0],
    );
    setWide(false);
  }
  useEffect(() => {
    projects()
      .then((arr) => {
        setList(arr);
        if (arr.length)
          open(arr.find((d) => d.name === "project-c.dwg") || arr[0]);
      })
      .catch((e) => setError(e.message));
  }, []);
  useEffect(() => {
    if (!key || !p) return;
    let live = true;
    setData(undefined);
    geometry(p)
      .then((items) => {
        if (live) setData(new Drawing(items));
      })
      .catch((e) => setError(e.message));
    return () => {
      live = false;
    };
  }, [key]);
  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => setToast(""), 2400);
      return () => clearTimeout(timer);
    }
  }, [toast]);
  useEffect(() => {
    active.current?.scrollIntoView({ block: "nearest" });
  }, [id, data, wide]);
  useEffect(() => {
    if (
      visible.length &&
      !visible.some((s) => s.id === id) &&
      mode !== "crop" &&
      mode !== "add"
    )
      choose(visible[0]);
  }, [visible]);
  const idx = visible.findIndex((s) => s.id === id);
  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if (e.key === "Escape") {
        if (popup) pop("");
        else if (mode === "crop" || mode === "add") setMode("sheet");
        else setWide(false);
        return;
      }
      if (
        topo ||
        popup ||
        mode === "crop" ||
        mode === "add" ||
        ["INPUT", "SELECT", "TEXTAREA"].includes(
          (e.target as HTMLElement).tagName,
        )
      )
        return;
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const next = visible[idx + (e.key === "ArrowDown" ? 1 : -1)];
        if (next) choose(next);
      }
    }
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, [visible, idx, popup, mode, topo]);
  async function upload(file: File) {
    const form = new FormData();
    form.append("file", file);
    setBusy(true);
    try {
      const a = (await request("", { method: "POST", body: form })) as Project;
      setList((old) => [...old.filter((t) => t.key !== a.key), a]);
      open(a);
      setToast("已完成拆分，共 " + a.sheets.length + " 张");
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  async function commit(s: Sheet, message = "修改已保存") {
    if (!p || busy) return;
    setBusy(true);
    try {
      const sheets = p.sheets.some((o) => o.id === s.id)
        ? p.sheets.map((o) => (o.id === s.id ? s : o))
        : [...p.sheets, s];
      const saved = await persist({ ...p, sheets });
      setList((old) => old.map((o) => (o.key === key ? saved : o)));
      choose(s);
      setToast(message);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  const uploader = (
    <input
      type="file"
      hidden
      ref={input}
      accept=".dwg,.dxf"
      onChange={(e) => {
        const f = e.target.files?.[0];
        if (f) upload(f);
        e.target.value = "";
      }}
    />
  );
  if (!p || !sheet)
    return (
      <main className="empty">
        {uploader}
        <Layers />
        <h2>图屿 · 图纸工作台</h2>
        {error ||
          (busy ? (
            "正在解析…"
          ) : (
            <button className="primary" onClick={() => input.current?.click()}>
              导入 CAD 图纸
            </button>
          ))}
      </main>
    );
  const s = sheet,
    all = p.sheets,
    editing = mode === "crop" || mode === "add",
    map = mode === "map";
  const needs = all.filter((o) => state(o) === "待复核").length;
  const total = all.filter((o) => !o.excluded).length,
    passed = all.filter((o) => o.approved && !o.excluded).length;
  const adding = mode === "add";
  const updateCrop = (r: Rect) => setCrop(r);
  const cropIssues = () => {
    const warnings: string[] = [];
    if (
      all.some(
        (o) =>
          (adding || o.id !== s.id) &&
          !o.excluded &&
          intersect(o.bounds, crop) > 10,
      )
    )
      warnings.push("选区与相邻图框重叠");
    const items = data?.select(crop) || [];
    if (items.length < 10) warnings.push("区域内图元过少");
    if (
      items.some(
        ({ e, rect }) =>
          e[3] &&
          rect[0] < crop[2] &&
          rect[2] > crop[0] &&
          e[2][0] >= crop[0] &&
          e[2][0] < crop[2] &&
          e[2][1] >= crop[1] &&
          e[2][1] <= crop[3] &&
          e[2][1] - e[1] < crop[1],
      )
    )
      warnings.push("上缘可能截断文字");
    if (
      !adding &&
      s.number &&
      !items.some(
        ({ e }) =>
          e[3] === s.number &&
          e[2][0] >= crop[0] &&
          e[2][0] <= crop[2] &&
          e[2][1] >= crop[1] &&
          e[2][1] <= crop[3],
      )
    )
      warnings.push("选区未包含原图号");
    return warnings;
  };
  const risks = editing ? cropIssues() : s.issues;
  function saveBounds() {
    const textCount = data?.select(crop).filter((e) => e.e[3]).length || 0;
    if (adding) {
      reset();
      commit({
        id: crypto.randomUUID(),
        seq: 1 + Math.max(...all.map((o) => o.seq)),
        bounds: crop,
        original: crop,
        method: "手动补图",
        title: "新增图纸 " + (all.length + 1),
        category: "其他",
        number: "",
        issues: [...risks, "待补图签信息"],
        textCount,
      });
    } else
      commit({
        ...s,
        bounds: crop,
        method: "手动调整",
        approved: false,
        issues: [
          ...new Set([
            ...s.issues.filter(
              (i) =>
                !i.startsWith("选区") &&
                !i.startsWith("区域内") &&
                !i.startsWith("上缘"),
            ),
            ...risks,
            "已调整范围，等待复核",
          ]),
        ],
        textCount,
      });
  }

  const modalTitle: Record<string, string> = {
    project: "切换源文件",
    report: "拆分质量报告",
    edit: "编辑图纸信息",
    download: "导出整理结果",
    help: "工作台使用说明",
  };
  return (
    <div
      className={"shell " + (wide ? "wide " : "") + (editing ? "editing" : "")}
    >
      {uploader}
      <header>
        <div className="brand">
          <span>
            <Layers size={23} />
          </span>
          图屿 <small>DCIM</small>
        </div>
        <div className="crumb">
          <nav className="modules">
            {["图纸整理", "拓扑解析", "供电分析", "校对管理"].map(
              (label, i) => (
                <button
                  key={label}
                  aria-pressed={module === i}
                  disabled={editing}
                  onClick={() => {
                    setWide(false);
                    if (!topo) enter("");
                    setModule(i);
                  }}
                >
                  {label}
                </button>
              ),
            )}
          </nav>
          <ChevronRight />
          <button onClick={() => pop("project")} disabled={editing}>
            <FolderOpen />
            {p.name}
            <ChevronDown />
          </button>
        </div>
        <div className="spacer" />
        <button className="bare" onClick={() => pop("help")} title="使用说明">
          <Info />
        </button>
        {!offline && (
          <button
            className="outline"
            onClick={() => input.current?.click()}
            disabled={editing}
          >
            <Upload />
            导入图纸
          </button>
        )}
        {!topo && (
          <button className="primary" onClick={() => pop("download")}>
            <Download />
            导出结果
          </button>
        )}
      </header>
      <Topology
        module={module}
        report={() => pop("report")}
        reviewSheet={(s) =>
          commit(
            s.excluded
              ? { ...s, excluded: false, approved: false }
              : { ...s, approved: !s.approved },
          )
        }
        switchCore={() => {
          const x = list.find((x) => x.key === CORE);
          if (x) open(x);
        }}
        go={setModule}
        entry={entry}
        key={p.key}
        p={p}
        drawing={data}
        open={(o) => {
          reset();
          choose(o);
          setMode("sheet");
          setModule(0);
        }}
      />
      {!topo && (
        <main>
          <aside className="left">
            <div className="sidehead">
              <h3>
                图纸目录 <small>{all.length}</small>
              </h3>
              <button
                className="bare"
                title="拆分报告"
                onClick={() => pop("report")}
              >
                <ClipboardCheck />
              </button>
            </div>
            <div className="filters">
              <label>
                <Search />
                <input
                  value={q}
                  placeholder="搜索图名、图号或序号"
                  onChange={(e) => search(e.target.value)}
                />
                {q && <X onClick={() => search("")} />}
              </label>
              <div className="filterrow">
                <label>
                  <SlidersHorizontal />
                  <select
                    value={cat}
                    onChange={(e) => category(e.target.value)}
                  >
                    <option value="">全部类型</option>
                    {categories.map((k) => (
                      <option key={k}>{k}</option>
                    ))}
                  </select>
                  <ChevronDown />
                </label>
                <label>
                  <select
                    value={status}
                    onChange={(e) => filter(e.target.value)}
                  >
                    {statuses.map((k) => (
                      <option key={k}>{k}</option>
                    ))}
                  </select>
                  <ChevronDown />
                </label>
              </div>
            </div>
            <div className="listhead">
              <span>{visible.length} 张图纸</span>
              <button
                onClick={() =>
                  filter(status === "待复核" ? statuses[0] : "待复核")
                }
                className={status === "待复核" ? "selected" : ""}
              >
                <i className="dot warn" />
                待复核 {needs}
              </button>
            </div>
            <section className="rows">
              {visible.map((o) => (
                <button
                  key={o.id}
                  ref={o.id === id ? active : null}
                  className={"row " + (o.id === id ? "current" : "")}
                  onClick={() => choose(o)}
                  title={o.title + " · " + state(o)}
                >
                  <span className="counter">{pad(o.seq)}</span>
                  <div>
                    <strong>{o.title.split(" · ")[0]}</strong>
                    <small>
                      {o.number || o.title.split(" · ")[1] || o.category}
                    </small>
                  </div>
                  {o.approved && !o.excluded ? (
                    <CheckCircle2 className="green" />
                  ) : (
                    <i className={"dot " + kind(o)} />
                  )}
                </button>
              ))}
              {!visible.length && (
                <div className="empty">
                  无匹配图纸
                  <button className="outline" onClick={reset}>
                    清空筛选
                  </button>
                </div>
              )}
            </section>
            <button className="progress" onClick={() => pop("report")}>
              <div>
                <span>人工放行进度</span>
                <b>
                  {passed} / {total}
                </b>
                <ChevronRight />
              </div>
              <div>
                <i style={{ width: (100 * passed) / (total || 1) + "%" }} />
              </div>
            </button>
          </aside>
          <section className="workspace">
            <div className="bar">
              {editing ? (
                <h3>
                  <Scan /> {adding ? "补充图框" : "调整拆分范围"}
                </h3>
              ) : (
                <div className="switch">
                  {[
                    ["sheet", "单张预览", FileText],
                    ["map", "整套概览", Map],
                  ].map(([m, n, Icon]) => (
                    <button
                      key={String(m)}
                      className={mode === m ? "on" : ""}
                      onClick={() => setMode(String(m))}
                    >
                      <Icon />
                      {String(n)}
                    </button>
                  ))}
                </div>
              )}
              <div className="spacer" />
              {editing ? (
                <>
                  <button className="outline" onClick={() => setMode("sheet")}>
                    取消
                  </button>
                  <button className="primary" onClick={saveBounds}>
                    保存范围
                  </button>
                </>
              ) : (
                <>
                  {map && (
                    <button
                      className="bare crop"
                      onClick={() => {
                        setCrop(s.bounds);
                        setMode("add");
                      }}
                    >
                      <Plus />
                      手动补图
                    </button>
                  )}
                  {mode === "sheet" && (
                    <button
                      className="bare crop"
                      onClick={() => {
                        setCrop(s.bounds);
                        setMode("crop");
                      }}
                    >
                      <ScanLine />
                      调整范围
                    </button>
                  )}
                  <button
                    title="显示或隐藏侧栏"
                    className="bare"
                    onClick={() => setWide(!wide)}
                  >
                    <PanelRight />
                  </button>
                </>
              )}
            </div>
            {mode === "sheet" && (
              <div className="heading">
                <h2>{s.title}</h2>
                <span className={"badge " + kind(s)}>{state(s)}</span>
              </div>
            )}
            {!visible.length && !map && !editing ? (
              <div className="empty">
                没有匹配的图纸
                <button className="outline" onClick={reset}>
                  清空筛选
                </button>
              </div>
            ) : !data ? (
              <div className="empty">
                <LoaderCircle className="spin" />
                加载图元…
              </div>
            ) : (
              <Viewer
                key={key + id + mode}
                s={s}
                drawing={data}
                all={all}
                mode={mode}
                select={choose}
                bounds={editing ? crop : s.bounds}
                onBounds={updateCrop}
                wide={wide}
                setWide={setWide}
              />
            )}
            <footer>
              <span>
                {map
                  ? "原图布局 · " + all.length + " 张"
                  : editing
                    ? "模型空间坐标"
                    : "滚轮缩放 · 拖动平移"}
              </span>
              <div className="spacer" />
              {!editing && mode === "sheet" && (
                <>
                  <button
                    title="上一张"
                    disabled={idx <= 0}
                    onClick={() => choose(visible[idx - 1])}
                  >
                    <ChevronLeft />
                  </button>
                  <b>
                    {idx + 1} <em>/</em> {visible.length}
                  </b>
                  <button
                    title="下一张"
                    disabled={idx < 0 || idx === visible.length - 1}
                    onClick={() => choose(visible[idx + 1])}
                  >
                    <ChevronRight />
                  </button>
                </>
              )}
            </footer>
          </section>
          <aside className="right">
            <div className="sidehead">
              <h3>图纸信息</h3>
              <button
                className="bare"
                disabled={editing}
                title="编辑信息"
                onClick={() => {
                  edit({ ...s });
                  pop("edit");
                }}
              >
                <Pencil />
              </button>
            </div>
            <div className="rightscroll">
              <dl>
                {[
                  ["图纸序号", pad(s.seq)],
                  ["图号", s.number || "未标注"],
                  ["图纸类型", s.category],
                  ["拆分依据", s.method],
                ].map(([k, v]) => (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd>
                      {k === "图纸类型" ? (
                        <span className="badge type">{v}</span>
                      ) : (
                        v
                      )}
                    </dd>
                  </div>
                ))}
              </dl>
              <section>
                <h4>
                  原图位置
                  <button
                    disabled={editing}
                    onClick={() => setMode("map")}
                    title="查看整套概览"
                  >
                    <ArrowUpRight />
                  </button>
                </h4>
                <MapView
                  sheets={all}
                  current={s}
                  choose={(o) => {
                    if (!editing) choose(o);
                  }}
                />
              </section>
              <section>
                <h4>
                  拆分自检
                  <button onClick={() => pop("report")}>
                    查看报告
                    <ChevronRight />
                  </button>
                </h4>
                {[
                  [
                    risks.some((r) => /边|少|调整|框|区域|等待|重叠/.test(r)),
                    "图框完整性",
                  ],
                  [
                    risks.some((r) => /同名|图号|页码|图签|目录/.test(r)),
                    "图名与图号",
                  ],
                  [risks.some((r) => /重叠/.test(r)), "相邻图纸重叠"],
                ].map(([bad, n]) => (
                  <div className="test" key={String(n)}>
                    {bad ? (
                      <AlertTriangle className="amber" />
                    ) : (
                      <CheckCircle2 className="green" />
                    )}
                    {n}
                    <span>{bad ? "需核对" : "通过"}</span>
                  </div>
                ))}
                {risks.map((n) => (
                  <p key={n} className="notice">
                    {n}
                  </p>
                ))}
                {!!p.warnings.length && (
                  <button
                    className="notice reportlink"
                    onClick={() => pop("report")}
                  >
                    <Info />
                    {p.warnings[0]}
                    <ChevronRight />
                  </button>
                )}
              </section>
            </div>
            {!editing && p.key === CORE && (
              <button
                className="launch"
                onClick={() => {
                  setWide(false);
                  enter([16, 21, 22, 87, 98].includes(s.seq) ? s.id : "");
                  setModule(1);
                }}
              >
                {[16, 21, 22, 87, 98].includes(s.seq)
                  ? "查看此图拓扑"
                  : "进入核心拓扑"}{" "}
                <ArrowUpRight />
              </button>
            )}
            <div className="actions">
              <button
                className="primary"
                disabled={
                  editing ||
                  !visible.length ||
                  s.excluded ||
                  s.issues.includes("待补图签信息")
                }
                onClick={() =>
                  commit(
                    { ...s, approved: !s.approved },
                    s.approved ? "已撤销放行" : "已确认放行",
                  )
                }
              >
                {s.approved ? <Undo2 /> : <Check />}
                {s.approved ? "撤销放行" : "确认放行"}
              </button>
              <button
                className="bare"
                disabled={editing || !visible.length}
                onClick={() =>
                  commit({ ...s, excluded: !s.excluded, approved: false })
                }
              >
                {s.excluded ? <Undo2 /> : <Ban />}
                {s.excluded ? "恢复图纸" : "排除此图"}
              </button>
            </div>
          </aside>
        </main>
      )}
      {popup && (
        <div className="veil" onMouseDown={() => pop("")}>
          <article onMouseDown={(e) => e.stopPropagation()}>
            <h2>
              {modalTitle[popup]}
              <button aria-label="关闭" onClick={() => pop("")}>
                <X />
              </button>
            </h2>
            {popup === "project" &&
              list.map((a) => (
                <button className="project" key={a.key} onClick={() => open(a)}>
                  <Layers />
                  <div>
                    <b>{a.name}</b>
                    <small>
                      {a.sheets.length} 张子图　·　{a.stats.layers} 个图层　·　
                      {(a.size / 1e6).toFixed(1)} MB
                    </small>
                  </div>
                  {a.key === key && <Check />}
                </button>
              ))}
            {popup === "report" && (
              <>
                <h4>{p.name}</h4>
                <p>
                  {p.stats.entities.toLocaleString()} 个顶层图元 ·{" "}
                  {p.stats.layers} 个图层 · {p.stats.tables} 个表格图块
                </p>
                <p>
                  识别 {all.length} 张，待复核 {needs} 张，已排除{" "}
                  {all.length - total} 张。
                  {p.totalHint
                    ? "图签或目录给出的数量为 " + p.totalHint + "。"
                    : ""}
                </p>
                {p.warnings.map((w) => (
                  <p key={w} className="notice">
                    {w}
                  </p>
                ))}
                {Object.keys(p.stats.skipped).length > 0 && (
                  <p>
                    未渲染对象　
                    {Object.entries(p.stats.skipped)
                      .map(([k, n]) => k + " × " + n)
                      .join(" ")}
                  </p>
                )}
                {!!Object.keys(p.missing).length && (
                  <details>
                    <summary>
                      未匹配目录项（{Object.keys(p.missing).length}）
                    </summary>
                    <p>
                      可能是源文件未收录，也可能是图签未识别。请对照原图确认。
                    </p>
                    {Object.entries(p.missing)
                      .sort()
                      .map(([k, v]) => (
                        <p key={k}>
                          {k}　{v}
                        </p>
                      ))}
                  </details>
                )}
                <h4>待复核图纸</h4>
                {!needs && <p>当前无待复核子图。</p>}
                {all
                  .filter((o) => state(o) === "待复核")
                  .map((o) => (
                    <button
                      className="project"
                      disabled={editing}
                      key={o.id}
                      onClick={() => {
                        reset();
                        choose(o);
                      }}
                    >
                      <AlertTriangle className="amber" />
                      <div>
                        {pad(o.seq)} · {o.title}
                        <small>{o.issues.join("；")}</small>
                      </div>
                    </button>
                  ))}
              </>
            )}
            {popup === "edit" && draft && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (draft.title.trim())
                    commit({
                      ...draft,
                      title: draft.title.trim(),
                      approved: false,
                      issues: [
                        ...new Set([
                          ...draft.issues.filter((i) => i !== "待补图签信息"),
                          "信息已修改，等待复核",
                        ]),
                      ],
                    });
                }}
              >
                <label>
                  图名
                  <input
                    required
                    value={draft.title}
                    onChange={(e) => edit({ ...draft, title: e.target.value })}
                  />
                </label>
                <label>
                  图号
                  <input
                    value={draft.number}
                    onChange={(e) => edit({ ...draft, number: e.target.value })}
                  />
                </label>
                <label>
                  序号
                  <input
                    type="number"
                    required
                    min={1}
                    value={draft.seq || ""}
                    onChange={(e) => edit({ ...draft, seq: +e.target.value })}
                  />
                </label>
                <label>
                  类型
                  <select
                    value={draft.category}
                    onChange={(e) =>
                      edit({ ...draft, category: e.target.value })
                    }
                  >
                    {categories.map((n) => (
                      <option key={n}>{n}</option>
                    ))}
                  </select>
                </label>
                <button className="primary">保存信息</button>
              </form>
            )}
            {popup === "download" && (
              <>
                <p>
                  导出 JSON
                  包含图号、图名、分类、范围、复核状态及源文件标识。单张高清 PNG
                  请使用画布下方的下载按钮。
                </p>
                <button
                  className="project"
                  onClick={() => download(p.name + ".json", p)}
                >
                  <FileText />
                  完整拆分与质检清单 · {all.length} 张
                </button>
                <button
                  className="project"
                  disabled={!visible.length}
                  onClick={() =>
                    download("selected.json", {
                      source: p.key,
                      sheets: visible,
                    })
                  }
                >
                  <SlidersHorizontal />
                  当前筛选 · {visible.length} 张
                </button>
                <button
                  className="project"
                  disabled={
                    !all.some(
                      (o) =>
                        o.approved &&
                        !o.excluded &&
                        o.category === categories[0],
                    )
                  }
                  onClick={() =>
                    download("approved.json", {
                      source: p.key,
                      sheets: all.filter(
                        (o) =>
                          o.approved &&
                          !o.excluded &&
                          o.category === categories[0],
                      ),
                    })
                  }
                >
                  <FileCheck2 />
                  仅已放行配电系统图 ·{" "}
                  {
                    all.filter(
                      (o) =>
                        o.approved &&
                        !o.excluded &&
                        o.category === categories[0],
                    ).length
                  }{" "}
                  张
                </button>
              </>
            )}
            {popup === "help" && (
              <>
                <p>
                  点击顶部文件名切换项目。使用 ↑ ↓
                  浏览筛选结果，点击原图位置可切换图纸。
                </p>
                <p>
                  【调整范围】可拖动四角或重新框选。确认图纸边界及信息后点击放行。双击放大，Esc
                  退出编辑或专注模式。
                </p>
                <p>
                  自检通过只表示未触发当前规则。图纸使用替代字体和双色线稿，表格为静态快照，特殊对象与原生
                  CAD 显示可能不同。
                </p>
                <p>
                  {offline
                    ? "离线版使用浏览器本地存储，导入新图纸需启动 FastAPI 版。"
                    : "修改保存于本地 FastAPI 服务的项目目录中。"}
                </p>
              </>
            )}
          </article>
        </div>
      )}
      {busy && (
        <div className="veil">
          <div className="loading">
            <LoaderCircle className="spin" />
            正在处理图纸…
          </div>
        </div>
      )}
      {(toast || error) && (
        <button
          className="toast"
          onClick={() => {
            setToast("");
            setError("");
          }}
        >
          {error || toast}
          <X />
        </button>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
