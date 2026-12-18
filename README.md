# 图屿｜数据中心配电拓扑工作台

**停一台 UPS，哪些柜还在供电？** 图屿把 CAD 图纸连成可追溯的供电路径，让工程师看清检修影响，直达原图核对依据。

[![图屿产品短片 · 从 CAD 拆图到检修推演与优先审阅](video/preview.webp)](video/Tuyu.mp4)

**[▶ 30 秒有声短片](video/Tuyu.mp4)**　·　**[下载离线演示](https://github.com/yueyingluo/DCIM/raw/refs/heads/dev/demo/DrawingDesk.html)**　·　[三页产品设计](docs/DCIM-PRD.pdf)　·　[在线阅读](docs/DCIM-PRD.md)　·　[架构与复现](docs/architecture.md)

三套真实图纸拆出 **114 张候选**。项目 C 的 1A 支路用 5 张图建立确定性图谱，85 个节点和 88 条候选连接均可回查原图句柄，**证据覆盖率 100%**。两处跨页冲突标黄隔离，44 个开关常态列为待核。

按影响面排序（Blast Radius），**优先审阅 3 项即可覆盖 6 / 8 个末端**。一次修正可复用于同类设备，确认前先看供电变化。服务版按需调用局部视觉模型，**默认外部 API 费 0 元**。

## 离线体验

1. 打开 [DrawingDesk.html](demo/DrawingDesk.html)，在 GitHub 点击 **Download raw file**。已解压仓库可直接用 `demo` 目录中的文件。
2. 用新版 Chrome 打开下载的 HTML。三套样例已内置，离线运行，外部 API 费用为零。
3. 默认进入项目 C 第 16 张，可直接点 **查看供电拓扑**。修改保存在当前浏览器，换设备前可导出 JSON。

## 五分钟验收

| 场景 | 按顺序操作 | 核对结果 |
|---|---|---|
| 1 · 新项目导入 | 完整版点「导入图纸」选择 [project-c.dwg](samples/project-c.dwg)，离线版直接打开项目 C。筛选「配电系统图」，点「查看报告」。 | 63 张中筛出 51 张系统图，44 项目录差异待查。 |
| 2 · 单点溯源 | 关闭报告，进入 **供电拓扑**，选 RPPA-01A，展开第一条路径，再点「查看原图」。 | 4 条市电路径，每条 15 个节点。[核对 #22 出线与柜号](docs/screenshots/02-source-evidence.png)。 |
| 3 · 停电检修 | 关闭原图，在 **故障模拟** 点「UPS 01 故障」，再逐台选中其余三台 UPS 并模拟停运。 | 单台退出时 6 柜失去冗余，四台退出时 6 柜完全停电。另 2 柜单列待核。 |
| 4 · 自检纠错 | 重置模拟，在 **校对管理 → 连接与拼接** 对照双图，调整一项配对，查看悬空提示，刷新后到「人工修正」撤销。 | 修正随刷新保留，撤销后恢复两处待核。再到「优先审阅」查看影响排序。 |

## 完整版启动

macOS / Linux 准备 Python 3.12、Node.js 24 和 npm，在仓库根目录运行以下命令。

```sh
bash start.sh
```

首次联网安装依赖并解析样例。浏览器打开 <http://127.0.0.1:8000>，FastAPI 同端口托管 React / Vite。默认本地计算。

[三套 CAD 交叉验证](reports/validation.md) · [九组工况与判定口径](docs/core-validation.md) · [项目规则、GLM 配置与测试](docs/architecture.md)
