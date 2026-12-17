# 图屿 · DCIM 图纸工作台

本地单用户原型，支持 DWG / DXF 导入、模型空间拆分、分类、目录对账、缩放、补图、改框和人工放行。原始图纸在 samples 中。从 GitHub 克隆后，请运行启动脚本生成 data 和 frontend/dist。单独提供的演示压缩包已包含这两个目录。

## 免安装离线体验

**[下载 DrawingDesk.html（约 6 MB）](https://github.com/yueyingluo/DCIM/raw/refs/heads/dev/demo/DrawingDesk.html)** · [在仓库中查看文件](demo/DrawingDesk.html)

1. 下载并保留 `.html` 后缀。如果浏览器显示源代码，请在仓库文件页点击 **Download raw file**。
2. 用新版 Chrome 打开本地文件即可离线使用，无需安装 Python、Node.js 或启动服务器。
3. 点击顶部文件名，切换 A、B、C 三套样例，共 114 张候选子图。可在单张预览和整套概览之间切换，搜索筛选、调整图框、编辑信息、确认放行并导出结果。

修改保存在当前浏览器本地，不会同步到 GitHub 或 FastAPI。更换浏览器或移动文件前请先导出 JSON。导入新 DWG / DXF 请使用下方完整版。

## 模块二 · 配电拓扑与跨图拼接

从图纸整理点击 **查看此图拓扑**，或选择 project-c.dwg 后直接进入顶部 **拓扑解析**。

1. **项目拓扑** 默认显示一条系统级路径。用全项目分支查看电源范围，点击柜体级或回路级展开。搜索 01AN-12A-1 可以复现下游 16 个机柜位的例子。
2. **原图解析** 支持选择子图、点击识别框、滚轮缩放、拖动和显示隐藏。蓝色虚线表示软件关联，橙框是定位位置。模板重叠位置可重复点击。
3. **跨图拼接** 对照原图与对应表格，支持确认、拒绝、更换两端和撤销。导出 JSON 的 edges 为当前采用的设计关系，withheld 为隔离项，validation 包含疑点。未放行数据仅供预览。
4. **供电分析** 沿用选中的设备。分闸阻断，未知默认按可能导通处理，可切换严格模式。模拟退出对比已建模末端可达性。未模拟自动切换、互锁、容量和实际电池时长。
5. **校对管理** 汇总待核连接、未匹配电池柜、未溯源末端、多路接入、开关状态及未建图清单。设备旁的铅笔可改名、类型和常态。连接可增删，保存后立即重算。修正按对象 ID 保留，缺失的对象暂不套用。离线版保留初始拓扑快照，改框和修改类别等操作后需服务版重算。

三套样本分别有 18/19、10/32、51/51 张系统图参与建图。详见[五项要求、样例疑点与复测步骤](docs/topology-acceptance.md)。[早期硅基流动对照](docs/vision-comparison.md)采用扩展前的样本范围，当前工作台无需密钥。

GET /api/topology/{key} 返回原始 nodes、edges、schedule、roster、modes、rules 和人工修正 changes。PUT 同一路径提交 revision、version、devices、connections、actions。POST 保留单边复核接口。前端 topologyModel.ts 统一应用修正、隔离待核连接和计算可达性。直接使用结果建议导出工作台 JSON。refs 含子图、坐标与根句柄。端子为逻辑入口和出口。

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

## 五分钟验收

1. 默认打开 C 的第 08 张。拖拽、滚轮缩放，查看图签、母线和出线。单张预览的下载按钮导出长边约 4400 像素的 PNG。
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
python -m tools.offline DrawingDesk.html
```

可选工具 tools.verify 单独调用 GPL-3.0 的 LibreDWG Web，不打入 React 产物。对照结果见 reports/verification.json 和 reports/validation.md。生产路线为本地几何与文字规则，无大模型调用或按张 API 费用。转换器、字体和浏览器版本可能影响显示。由于依赖图签格式，陌生图纸应先人工验收。

可选浏览器回归使用单独的 Playwright 环境。安装 playwright 与 Chromium 后运行 `python -m tools.check_workspace`，可以用 CHROMIUM_PATH 指定本机 Chromium。测试使用全新的离线浏览器上下文。
