# 图屿 · 数据中心配电拓扑工作台

从 DWG / DXF 追到列头柜，检修前看清**谁会停电、谁失去冗余、判断依据在哪张图**。

**[下载离线演示](https://github.com/yueyingluo/DCIM/raw/refs/heads/dev/demo/DrawingDesk.html)**　·　[三页 PRD](docs/DCIM-PRD.pdf)　·　[在线阅读](docs/DCIM-PRD.md)　·　[架构与复现](docs/architecture.md)

3 套真实图纸拆出 **114 张候选**。项目 C 的 1A 支路用 **5 张图**串起市电、柴发、UPS 和列头柜。按影响面（Blast Radius）优先审阅，疑点可调用局部视觉模型（VLM）辅助核对，单次修正可提炼为项目规则，预览后批量应用。

| ① 图纸整理 · C 项目 63 张候选 | ② 供电追踪 · 4 条路径共用一路市电 |
|:---|:---|
| ![拆分清单、第 16 张原图与 44 项目录差异](docs/screenshots/01-sheets-overview.png) | ![RPPA-01A 的四条路径和首条路径的 15 个节点](docs/screenshots/02-topology-trace.png) |
| **③ 单台 UPS 停运 · 0 柜停电，6 柜失去冗余** | **④ 优先审阅 · 前 3 项覆盖 75% 的末端** |
| ![停运设备、失去冗余的供电支路和受影响柜清单](docs/screenshots/03-fault-simulation.png) | ![46 项待核事项按下游影响范围排序](docs/screenshots/04-review-rules.png) |

## 免安装体验

1. 打开 [DrawingDesk.html](demo/DrawingDesk.html)，在 GitHub 点击 **Download raw file**。已解压仓库可直接用 `demo` 目录中的文件。
2. 用新版 Chrome 打开下载的 HTML。三套样例已内置，离线运行，外部 API 费用为零。
3. 默认进入项目 C 第 16 张，可直接点 **查看供电拓扑**。修改保存在当前浏览器，换设备前可导出 JSON。

## 五分钟验收

| 场景 | 按顺序操作 | 核对结果 |
|---|---|---|
| 1 · 新项目导入 | 完整版点「导入图纸」选择 [project-c.dwg](samples/project-c.dwg)，离线版直接打开项目 C。筛选「配电系统图」，点「查看报告」。 | 63 张中筛出 51 张系统图，44 项目录差异待查。 |
| 2 · 单点溯源 | 关闭报告，进入 **供电拓扑**，选 RPPA-01A，展开第一条路径，再点「查看原图」。 | 4 条市电路径，每条 15 个节点。[核对 #22 出线与柜号](docs/screenshots/02-source-evidence.png)。 |
| 3 · 停电检修 | 关闭原图，在 **故障模拟** 点「UPS 01 故障」，再逐台选中其余三台 UPS 并模拟停运。 | 单台退出时 6 柜失去冗余，四台退出时 6 柜完全停电。另 2 柜单列待核。 |
| 4 · 自检纠错 | 重置模拟，在 **校对管理 → 连接与拼接** 对照双图，试拒绝一项，查看悬空提示，刷新后到「人工修正」撤销。 | 修正随刷新保留，撤销后恢复两处待核。再到「优先审阅」查看影响排序。 |

## 完整版启动

macOS / Linux 准备 Python 3.12、Node.js 24 和 npm，在仓库根目录运行以下命令。

```sh
bash start.sh
```

首次联网安装依赖并解析样例。浏览器打开 <http://127.0.0.1:8000>，FastAPI 同端口托管 React / Vite。默认本地计算。

[三套 CAD 交叉验证](reports/validation.md) · [九组工况与判定口径](docs/core-validation.md) · [项目规则、GLM 配置与测试](docs/architecture.md)
