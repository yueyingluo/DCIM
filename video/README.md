# 图屿 · 30 秒产品短片

[有声成片](Tuyu.mp4) · [动态预览](preview.webp)

## 复现

独立使用 Node.js 24、npm、Bash、FFmpeg（libx264、libwebp_anim）与 Noto Sans CJK SC。首次渲染由 Remotion 准备 Chrome Headless Shell，也可将 `CHROME` 设为本机 Chromium 的可执行文件路径。

在仓库根目录运行

```sh
cd video
npm ci
npm run check
npm run render
npm run export
```

`npm run studio` 打开逐帧预览。运行 `npm run render -- 225 368 561` 将指定帧导出到 `out/`。完整渲染生成 `out/master.mp4`，导出脚本生成带立体声的 H.264 成片和适合 README 的完整 30 秒循环动画。

## 镜头与声音

| 时间 | 画面 | 依据 |
|---|---|---|
| 00–06 s | 图屿标志展开，CAD 图纸扇形铺开 | [三套样例与 114 张候选](../reports/validation.md) |
| 06–14 s | 依次点亮四路 UPS，推进到 RPPA-01A，再切回原图表格 | [拓扑与原图](../docs/screenshots/) |
| 14–20 s | 模拟停运 UPS 01，母线转橙，六柜仍有供电 | [项目 C 基准可达的六柜](../docs/core-validation.md) |
| 20–27 s | 按影响面聚焦前三项，再演示同类开关的规则复用 | [审阅与批量预览](../docs/architecture.md) |
| 27–30 s | 标志收束，尾和弦渐隐 | 120 BPM，每拍 15 帧 |

`src/index.tsx` 以帧号驱动 React 组件与 SVG。追踪、原图镜头取自仓库截图，故障与复核镜头按样例结果重绘。更新项目数据时同步核对画面数字与截图。

`score.mjs` 从仓库复制三个截图素材，并按 48 kHz 采样时间合成节拍、低音、琶音和玻璃质感提示音。第 480 帧对应第 16 秒，点击声、设备停运与母线变色同步开始。
