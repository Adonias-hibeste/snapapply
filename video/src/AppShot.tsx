import type { ReactNode } from "react";
import { Img, interpolate, staticFile } from "remotion";
import { easeInOut } from "./motion";
import { BrowserFrame } from "./parts";
import shotMeta from "../public/shots/meta.json";

export type Rect = { x: number; y: number; width: number; height: number };
export const meta = shotMeta as Record<string, Record<string, Rect>>;

// The app was captured at 1440 css px wide.
export const PAGE_W = 1440;
export const VIEW_H = 900;

export type CamKey = { f: number; cx: number; cy: number; z: number };

// Camera position at a frame: page point (cx, cy) sits in the middle of the window, at zoom z.
export function camera(frame: number, keys: CamKey[]): Omit<CamKey, "f"> {
  const opts = { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: easeInOut } as const;
  // Interpolating per segment keeps each move eased on its own.
  const at = (pick: (k: CamKey) => number) => {
    for (let i = 0; i < keys.length - 1; i++) {
      const a = keys[i];
      const b = keys[i + 1];
      if (a && b && frame <= b.f) return interpolate(frame, [a.f, b.f], [pick(a), pick(b)], opts);
    }
    const last = keys[keys.length - 1];
    return last ? pick(last) : 0;
  };
  return { cx: at((k) => k.cx), cy: at((k) => k.cy), z: at((k) => k.z) };
}

export const center = (r: Rect) => ({ cx: r.x + r.width / 2, cy: r.y + r.height / 2 });

// Keeps the camera inside the page, so a zoom never shows empty space past an edge.
export function clampCam(
  cam: Omit<CamKey, "f">,
  width: number,
  centerY: number,
  pageHeight: number,
): Omit<CamKey, "f"> {
  const k = (width / PAGE_W) * cam.z;
  const half = width / 2 / k;
  const cx = half >= PAGE_W / 2 ? PAGE_W / 2 : Math.min(PAGE_W - half, Math.max(half, cam.cx));
  const top = centerY / k;
  const cy = Math.min(Math.max(top, cam.cy), Math.max(top, pageHeight - top));
  return { cx, cy, z: cam.z };
}

// Maps a page point to a point in the window, for overlays drawn outside the camera.
export function toWindow(
  p: { x: number; y: number },
  cam: Omit<CamKey, "f">,
  width: number,
  centerY: number,
) {
  const k = (width / PAGE_W) * cam.z;
  return { x: width / 2 + (p.x - cam.cx) * k, y: centerY + (p.y - cam.cy) * k };
}

// A screenshot inside a browser window, seen through the camera.
// `layer` draws in page coordinates and moves with the camera. `hud` draws in window coordinates.
export function AppShot({
  src,
  pageHeight = VIEW_H,
  cam,
  width,
  height,
  layer,
  hud,
  url = "applyvue.com/app",
  centerY,
}: {
  src: string;
  pageHeight?: number;
  cam: Omit<CamKey, "f">;
  width: number;
  height: number;
  layer?: ReactNode;
  hud?: ReactNode;
  url?: string;
  // Where the camera's centre lands in the window. Defaults to the middle.
  centerY?: number;
}) {
  const k = (width / PAGE_W) * cam.z;
  const cy0 = centerY ?? height / 2;
  return (
    <BrowserFrame width={width} height={height} url={url}>
      <div
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          width: PAGE_W,
          height: pageHeight,
          transformOrigin: "0 0",
          transform: `translate(${String(width / 2 - cam.cx * k)}px, ${String(cy0 - cam.cy * k)}px) scale(${String(k)})`,
          background: "#0E0F11",
        }}
      >
        <Img src={staticFile(`shots/${src}.png`)} style={{ width: PAGE_W, height: pageHeight, display: "block" }} />
        {layer}
      </div>
      {hud}
    </BrowserFrame>
  );
}

// A piece of a screenshot, used to lift a card off the board.
export function Crop({ src, rect, pageHeight = VIEW_H }: { src: string; rect: Rect; pageHeight?: number }) {
  return (
    <div style={{ width: rect.width, height: rect.height, overflow: "hidden", position: "relative", borderRadius: 10 }}>
      <Img
        src={staticFile(`shots/${src}.png`)}
        style={{ position: "absolute", left: -rect.x, top: -rect.y, width: PAGE_W, height: pageHeight, maxWidth: "none" }}
      />
    </div>
  );
}
