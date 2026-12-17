# 图屿 · DCIM 图纸工作台

本地单用户原型，支持 DWG / DXF 导入、模型空间拆分、分类、目录对账、缩放、补图、改框和人工放行。原始图纸在 samples 中。从 GitHub 克隆后，请运行启动脚本生成 data 和 frontend/dist。单独提供的演示压缩包已包含这两个目录。

## 免安装离线体验

**[下载 DrawingDesk.html（约 6 MB）](https://github.com/yueyingluo/DCIM/raw/refs/heads/dev/demo/DrawingDesk.html)** · [在仓库中查看文件](demo/DrawingDesk.html)

1. 下载并保留 `.html` 后缀。如果浏览器显示源代码，请在仓库文件页点击 **Download raw file**。
2. 用新版 Chrome 打开本地文件即可离线使用，无需安装 Python、Node.js 或启动服务器。
3. 点击顶部文件名，切换 A、B、C 三套样例，共 114 张候选子图。可在单张预览和整套概览之间切换，搜索筛选、调整图框、编辑信息、确认放行并导出结果。

修改保存在当前浏览器本地，不会同步到 GitHub 或 FastAPI。更换浏览器或移动文件前请先导出 JSON。导入新 DWG / DXF 请使用下方完整版。

## 从图纸到供电分析

1. **图纸整理** 默认打开项目 C 第 16 张。点击 **查看供电拓扑** 或从顶栏进入 **供电拓扑**。追踪与模拟聚焦 #16、#21、#22、#87、#98 的 1A 支路。未放行时用预览模式。
2. **供电拓扑 → 供电追踪** 在同一张分支图上查看市电、柴发、四台并联 UPS 和八个列头柜。点 RPPA-01A 查看来源，展开开关或选择具体路径，点击 **查看原图** 定位证据。右栏可修正设备、添加连接，展开 **连接与参数** 可移除连接。
3. **供电拓扑 → 故障模拟** 在右栏切换，保留选中设备和画布位置。先试单台 UPS 退出，再加入另外三台，比较失去冗余和完全停电。重置后试市电中断，勾选按 #16 切换柴发。切回供电追踪可对照设计工况，返回故障模拟可继续上次场景。重置模拟清空故障，模拟不写入设计。下载按钮导出场景、路径、问题及依据。
4. **校对管理** 汇总当前文件的图纸与目录，项目 C 还可核对拼接、供电逻辑、未知常态和人工修正。点击待核项可对照原图，确认、拒绝、重新配对或撤销，保存后立即重算。

[验收记录、场景结果与使用边界](docs/core-validation.md) · 默认 6 个柜可追溯，另 2 个因 #22 与 #98 的回路冲突隔离。44 个开关常态依赖假设，可在图下切换严格阻断。结果为设计可达性推演，不含 B 路、容量校核或电池续航。离线版修改核心图的范围、分类、图号或排除状态后，需使用服务版重新解析。

GET /api/topology/{key}/core 提供 C 项目核心图。GET /api/topology/{key} 保留原全图解析接口。PUT /api/topology/{key} 用 revision 与 version 保存人工修正。前端 topologyModel.ts 合并修正，power.ts 负责通路、场景比较和校验。历史全图实验见 [解析记录](docs/topology-acceptance.md)。

## 启动完整版

推荐 Python 3.12、Node.js 22.12+ 或 24、npm。macOS 或 Linux 解压后进入本目录执行以下命令。

```sh
bash start.sh
```

首次启动需要联网下载依赖。打开 http://127.0.0.1:8000 即可。仅 FastAPI 监听 8000，Vite 构建的资源由它托管。预生成包只查看三份样本时可跳过 Node 安装和构建，直接用 Python 安装 requirements.txt 并执行最后一行。导入新 DWG 需要 npm ci 安装的转换包。

分步执行也适用于 Windows。请在已激活的 Python 虚拟环境中运行。

```sh
python -m pip install -r requirements.txt
cd frontend
npm ci
npm run build
cd ..
python -m backend.store
python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

## 可选的 GLM 辅助识别

默认运行 `bash start.sh` 使用本地规则。离线 HTML 不提供外部模型入口。服务版如需对照原图，可在终端使用下列命令，按提示输入硅基流动 API Key，输入时不回显。直接回车保留本地模式。

```sh
bash start.sh --glm
```

只启动服务不会调用模型。进入项目 C 的供电拓扑后可按需操作。

- **设备**　选择设备 → 查看原图 → 调整缩放和平移 → 预览选区 → 发送并识别。可将建议填入修正表单，核对后保存才会重算追踪和校验。
- **连接**　校对管理 → 连接与拼接 → 核对连接。分别调整两侧原图并预览后再发送。对照建议自行确认、拒绝或重新配对。模型不能放行待核连接。
- **范围**　只发送预览时冻结的 PNG 和选中对象编号。连接核对另含关联 CAD 标注，可能包含当前视窗外的文字。选择整张图视图时截图覆盖整张子图。截图不含识别框和关联虚线。调整后点重新取图。每次发送使用硅基流动 `zai-org/GLM-5.3-Flash`，可能计费。关闭窗口不保证已提交的请求停止计费。
- **关闭**　结束进程，使用默认命令重启。直接部署 FastAPI 时需同时设置服务端环境变量 `DCIM_GLM_ENABLED=1` 和 `SILICONFLOW_API_KEY`。取消前者即可关闭。仅限本机单用户使用，请勿公开服务或将密钥写入前端和仓库。

辅助识别仅覆盖 C 项目 1A 范围的原始设备与自动识别的连接。模型结果只作临时参考，不会改动原始图纸。超时、响应格式异常、图纸或修正版本过期均不写入数据。服务不自动重试。

## 五分钟验收

1. 默认打开 C 的第 16 张。拖拽、滚轮缩放，查看图签、母线和出线。单张预览的下载按钮导出长边约 4400 像素的 PNG。
2. 左侧选择配电系统图，应得到 51 张。清空筛选，查看报告并展开 44 条未匹配目录项。检查第 94 张的页码来源。
3. 点击页顶文件名切到 A，查看 19 张同名图如何使用柜号、页码区分。切到 B 的第 09 张，检查横跨三个矩形的整张直流架构图。
4. 调整范围时拖动角点或重新框选，手型按钮切换平移。保存范围后复核，点击确认放行，再刷新。整套概览允许手动补图，新增后用铅笔补全信息。误拆可排除并恢复。
5. 导出完整 JSON、筛选结果或已放行的配电系统图。建议仅将已放行的内容交付后续业务。批注、图名与分类的初次识别结果可在原始 meta.json 中追溯。
6. 上传同一份文件会按内容指纹复用已有数据。DCIM_DATA 可指定新的空目录，用于独立重跑。不要删除现有目录中的人工修正。

## 架构与接口

- backend/geometry.py 负责读取和图块展开。原始文件以字节 SHA-256 的前 20 个十六进制字符标识。DWG 通过 acadrust / dwgdxf 转临时 DXF，解析后清理。仅导入受信任文件，未提供多用户鉴权或解析进程资源隔离。
- backend/sheets.py 将几何候选与图签、序号及目录列对账。候选边界采用 [左, 上, 右, 下]，横坐标为 CAD X，纵坐标为负 CAD Y，单位沿用源图。序号与图号分别存储。超出当前模板的文件可整图回退后补图。
- backend/store.py 把原始结果、手工版本、图元及句柄索引分开。backend/main.py 使用原子替换和修订号校验，适用于单进程。人工版本保留原始风险提示供审计，手改后不会自动重新对账整套目录。
- GET /api/projects 返回图纸清单。POST /api/projects 使用 multipart 的 file 字段导入，限 128 MB。GET /api/projects/{key}/items 和 /handles 获取图元及句柄索引。PUT /api/projects/{key} 接收 revision 和 sheets。Swagger 位于 /docs。
- 图元数组为 [根句柄, 线宽或字高, 扁平坐标, 可选文字, 旋转弧度, 字宽因子]，负线宽表示实填。根句柄指向原始模型对象，块内多条几何共享根句柄。后续回路级分析还需保留子块路径、端子、线型及完整属性，不能直接用预览线段判定连通性。
- frontend/src 分离传输类型、绘制、画布交互和工作台。离线 HTML 使用同一份界面和压缩图元，依赖浏览器 DecompressionStream，建议近期 Chrome。离线修改存于浏览器本地，换文件位置或浏览器前请导出 JSON。

## 验证与复现

```sh
python -m tools.verify
python -m unittest discover -s tests
python -m tools.offline demo/DrawingDesk.html
node tests/power.mjs  # Node 24
```

可选工具 tools.verify 单独调用 GPL-3.0 的 LibreDWG Web，不打入 React 产物。对照结果见 reports/verification.json 和 reports/validation.md。生产路线为本地几何与文字规则，无大模型调用或按张 API 费用。转换器、字体和浏览器版本可能影响显示。由于依赖图签格式，陌生图纸应先人工验收。

可选浏览器回归使用单独的 Playwright 环境。安装 playwright 与 Chromium 后运行 `python -m tools.check_workspace`，可以用 CHROMIUM_PATH 指定本机 Chromium。测试使用全新的离线浏览器上下文。
