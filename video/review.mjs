// Renders review stills at given frames: node review.mjs 100 200 ...
import { bundle } from "@remotion/bundler";
import { renderStill, selectComposition } from "@remotion/renderer";
import path from "node:path";
const frames = process.argv.slice(2).map(Number);
const serveUrl = await bundle({ entryPoint: path.resolve("src/index.ts") });
const composition = await selectComposition({ serveUrl, id: "ApplyvueDemo" });
for (const frame of frames) {
  await renderStill({ composition, serveUrl, frame, output: `${process.env.REVIEW_DIR ?? "out/review"}/f${String(frame).padStart(4, "0")}.jpg`, imageFormat: "jpeg", scale: Number(process.env.REVIEW_SCALE ?? 0.5) });
}
console.log("done", frames.length);
