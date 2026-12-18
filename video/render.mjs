import { bundle } from "@remotion/bundler";
import {
  renderMedia,
  renderStill,
  selectComposition,
  openBrowser,
} from "@remotion/renderer";
import { mkdirSync } from "node:fs";
mkdirSync("out", { recursive: true });
const serveUrl = await bundle({ entryPoint: "src/index.tsx" });
const browserExecutable = process.env.CHROME || null;
const puppeteerInstance = await openBrowser("chrome", { browserExecutable });
try {
  const options = { serveUrl, browserExecutable, puppeteerInstance };
  const composition = await selectComposition({ ...options, id: "Launch" });
  const frames = process.argv.slice(2).map(Number);
  if (frames.length) {
    for (const frame of frames)
      await renderStill({
        ...options,
        composition,
        frame,
        output: "out/" + frame + ".png",
      });
  } else {
    let last = -1;
    await renderMedia({
      ...options,
      composition,
      codec: "h264",
      audioBitrate: "192k",
      crf: 16,
      imageFormat: "png",
      concurrency: 4,
      outputLocation: "out/master.mp4",
      onProgress: ({ renderedFrames }) => {
        if (Math.floor(renderedFrames / 50) > last)
          console.log(++last * 50, "frames");
      },
    });
  }
} finally {
  await puppeteerInstance.close({ silent: true });
}
