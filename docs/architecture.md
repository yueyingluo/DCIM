# 运行、建模与复现

[返回首页](../README.md) · [产品设计](DCIM-PRD.md) · [工况记录](core-validation.md) · [三套 CAD 对照](../reports/validation.md)

## 选择运行方式

| 任务 | 入口 | 保存位置 |
|---|---|---|
| 浏览三套样例、追踪、模拟、复核 | 下载 [DrawingDesk.html](../demo/DrawingDesk.html)，用支持 DecompressionStream 的新版 Chrome 打开 | 当前浏览器本地存储，移动文件或更换设备前导出 JSON |
| 导入 DWG / DXF、重新解析核心图 | 在仓库根目录执行 `bash start.sh` | 默认在 `data/<key>/`，可用 `DCIM_DATA` 指定独立目录 |
| 局部视觉复核 | 服务版执行 `bash start.sh --glm`，按下文配置 | 建议只在当前窗口展示，人工保存后进入修正层 |

开发与复现推荐 Python 3.12、Node.js 24 和 npm。启动脚本在 macOS / Linux 创建虚拟环境、安装依赖、构建 React / Vite、导入样例，再由 FastAPI 在 <http://127.0.0.1:8000> 单端口提供页面与接口。首次运行需要联网。Windows 或分步排查时，在激活的 Python 虚拟环境中依次执行以下命令。

```sh
python -m pip install -r requirements.txt
cd frontend
npm ci
npm run build
cd ..
python -m backend.store
python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

当前运行环境面向本机单用户、单进程和受信任的 CAD 文件。建议为每次独立回归设置新的数据目录，保留日常工作的原始样例与人工修正。服务版初次解析从 [samples](../samples/) 读取三份原件，重复导入相同内容时按指纹复用结果。

## 从文件到供电路径

| 环节 | 代码入口 | 数据约定 |
|---|---|---|
| 读取 | [store.py](../backend/store.py) · [geometry.py](../backend/geometry.py) | 文件字节 SHA-256 的前 20 位十六进制字符作为 key。DXF 直接读，DWG 用 acadrust / dwgdxf 转临时 DXF，经 ezdxf 读取并展开图块，随后清理中间文件。 |
| 拆分 | [sheets.py](../backend/sheets.py) · [main.py](../backend/main.py) | 用几何、图签、序号和目录列交叉定位。图号和序号分存。边界为 [左, 上, 右, 下]，横坐标为 CAD X，纵坐标为负 CAD Y，单位沿用原图。陌生版式可回到整图手动补框。 |
| 建图 | [topology.py](../backend/topology.py) · [topo_api.py](../backend/topo_api.py) | 设备、母线和开关为节点。边记录起止端、方向、跨页标记、配对状态和原图引用。回路表与柜号共同定位下游，冲突边保留双侧证据，待人工确认后参与计算。 |
| 计算 | [topologyModel.ts](../frontend/src/topologyModel.ts) · [power.ts](../frontend/src/power.ts) | 合并人工修正后建立设计基准。沿允许方向遍历，按开关状态和选路条件筛选有效路径。校验端点、环路与多路同源，比较故障前后的供电组合。 |
| 校对 | [reviewModel.ts](../frontend/src/reviewModel.ts) · [ReviewTools.tsx](../frontend/src/ReviewTools.tsx) | 沿当前设计工况计算影响面。项目规则预览对修正副本重算，确认时重新匹配。撤销按批次标识执行，保留后续单独编辑。 |

**图元协议。** `items.json.gz` 保存图元，`handles.json.gz` 保存句柄索引。图元数组为 `[根句柄, 线宽或字高, 扁平坐标, 可选文字, 旋转弧度, 字宽因子]`，负线宽表示实填。块内几何可能共享根句柄，回看时联合子图、句柄、坐标与标注定位。连接判断还要结合设备类型、端子、回路号和接线规则。

**版本边界。** 原图和 `meta.json` 作为只读对照。图框、分类和放行状态写入 `review.json`；拓扑修正、规则与批次写入 `corrections.json`。服务端以临时文件原子替换，校验图纸 revision 和修正 version，旧版本提交返回 409，刷新后重新核对。同一项目重算时沿用同标识修正；文件字节变化产生新 key，跨文件迁移属于后续版本治理。模拟仅保存在当前界面。离线版调整核心图范围、分类、图号或排除状态后，使用服务版重新解析。手改图框后保留初次目录对账供比较。

## HTTP 接口

服务启动后访问 [Swagger](http://127.0.0.1:8000/docs)。表中 `{key}` 为文件指纹。

| 方法与路径 | 用途 |
|---|---|
| `GET /api/projects` · `POST /api/projects` | 项目清单；上传 multipart 字段 file，DWG / DXF 上限 128 MiB |
| `GET /api/projects/{key}/items` · `GET /api/projects/{key}/handles` | 图元与句柄索引 |
| `PUT /api/projects/{key}` | 按 revision 保存 sheets |
| `GET /api/topology/{key}/core` | 项目 C 的 1A 五张核心图、修正和模型可用状态 |
| `GET /api/topology/{key}` · `POST /api/topology/{key}` | 全图实验结果；按 edge、action、revision 处理单条决定 |
| `PUT /api/topology/{key}` | 按 revision 和 version 保存设备、连接、决定、项目规则与批次 |
| `POST /api/topology/{key}/inspect` | 对 C 核心范围的原始设备或自动连接提供临时视觉建议 |

## 项目规则与优先审阅

在原始样例的「校对管理 → 优先审阅」中，44 个常态假设与两条争议连接组成 46 项队列。校验产生的新问题也会进入队列。先按末端数、再按其他设备数排序。遇其他断开的开关停止，争议连接从接收端起算。前三项涉及 28 台其他设备与 6/8 个末端，分母含两个待核柜，分子按对象去重。

1. 在测试副本中搜索 `01AN-04A-1`，点「核对常态」，试改为分闸，保存后点「提炼规则」。
2. 选择全部核心图，核对另外三个 UPS 输入开关，逐项勾选查看影响。全部选中时六柜均转为仅靠电池维持。可选择仅保存规则或确认应用。
3. 在「项目规则」重新预览或撤销批次，再到「人工修正」恢复首次修正。规则支持设备类型、未知常态和保留 `{编号}` 的名称模板，范围限本项目或原图，优先保留已有修正。连接由用户逐条确认。

## 按需局部 VLM

执行 `bash start.sh --glm` 后在终端隐藏输入硅基流动 API Key，直接回车保留本地模式。脚本在安装和构建阶段清除密钥变量。直接启动服务时，在服务端同时设置 `DCIM_GLM_ENABLED=1` 和 `SILICONFLOW_API_KEY`，密钥仅放在服务进程环境。关闭时结束进程、清除启用变量并用默认命令重启。

- **发送时机**　进入项目 C 的供电拓扑，选择设备 → 查看原图 → 缩放平移 → 预览选区 → 发送并识别。连接复核从「校对管理 → 连接与拼接 → 核对连接」进入，分别调整两侧原图后预览。每次发送由用户发起。
- **数据范围**　发送 1～2 张冻结的原图 PNG 和选中对象编号，连接核对另含关联 CAD 标注，可能涉及视窗外文字。整图视图覆盖整张子图，截图使用原始图层。调整后重新取图，核对外发授权与选区后发送。
- **请求与成本**　[glm.py](../backend/glm.py) 固定调用硅基流动 `zai-org/GLM-5.3-Flash`，每张 PNG 长宽上限 1800 像素，温度 0，最多输出 700 token，超时参数 100 秒，每次提交一次请求。按提供方实际用量结算，已提交请求计入试验预算。预算由操作者核对账单管理。
- **结果与回退**　请求前后校验版本，仅接受完整的结构化响应。设备建议可填入修正表单；拼接由工程师确认、拒绝或改配。超时、格式异常、版本变化或预算用尽时沿用原基准，继续本地核对。

## 回归与复现

先执行上面的构建与样例导入，再于仓库根目录运行。完整测试使用 Node.js 24；浏览器回归另装 Playwright 和 Chromium，或用 `CHROMIUM_PATH` 指向本机 Chromium。

```sh
python -m unittest discover -s tests
node tests/power.mjs
python -m tools.check_workspace
```

交叉解码可运行 `python -m tools.verify`，独立使用 GPL-3.0 的 LibreDWG Web，结果见 [核验数据](../reports/verification.json)。[早期视觉实验](vision-comparison.md) 使用 Qwen 与扩展图范围，当前 C 项目 1A 验收以[核心记录](core-validation.md)为准。更新前端或内置样例后用 `python -m tools.offline demo/DrawingDesk.html` 重新打包，再执行离线浏览器回归。
