# 图屿｜数据中心配电检修，先核对哪条路径？

**从 CAD 原图追到停电影响，图屿把 46 项疑点按影响面排序，前 3 项覆盖项目 C 核心支路 75% 的末端。**

**[下载离线演示](https://github.com/yueyingluo/DCIM/raw/refs/heads/dev/demo/DrawingDesk.html)**　·　[三页产品设计](docs/DCIM-PRD.pdf)　·　[在线阅读](docs/DCIM-PRD.md)　·　[架构与复现](docs/architecture.md)

假设 1% 的连接发生静默错连，工程师可能要复查 100% 的连接。图屿用可回查的原图证据建立工程信任，把人工时间优先留给影响最多末端的判断。

| ① 选图｜63 张候选，筛出 51 张系统图 | ② 溯源｜4 条路径，共用一路市电 |
|:---|:---|
| ![拆分清单、第 16 张原图与 44 项目录差异](docs/screenshots/01-sheets-overview.png) | ![RPPA-01A 的四条路径和首条路径的 15 个节点](docs/screenshots/02-topology-trace.png) |
| **③ 停一台 UPS｜0 柜停电，6 柜失去冗余** | **④ 复核｜46 项待核，先看影响最大的 3 项** |
| ![停运设备、失去冗余的供电支路和受影响柜清单](docs/screenshots/03-fault-simulation.png) | ![46 项待核事项按下游影响范围排序](docs/screenshots/04-review-rules.png) |

三套真实图纸拆出 **114 张候选**。项目 C 的 1A 支路用 5 张图建立确定性图谱，85 个节点和 88 条候选连接均可回查原图句柄，**证据覆盖率 100%**。两处跨页冲突标黄隔离，44 个开关常态列为待核。

影响面排序（Blast Radius）和项目规则预览均在本地完成。一次修正可复用于同类设备，确认前先看供电变化。服务版按需调用局部视觉模型，**默认外部 API 费 0 元**。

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
