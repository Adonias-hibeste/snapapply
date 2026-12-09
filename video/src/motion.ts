import { Easing, interpolate, spring } from "remotion";
import { FPS } from "./theme";

// Smooth "expo out", the ease used for every camera move.
export const ease = Easing.bezier(0.16, 1, 0.3, 1);
export const easeInOut = Easing.bezier(0.65, 0, 0.35, 1);

export const clampMap = (
  frame: number,
  input: number[],
  output: number[],
  easing: (t: number) => number = ease,
) =>
  interpolate(frame, input, output, {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing,
  });

// 0 to 1 with a soft spring, starting at `from`.
export const pop = (frame: number, from: number, damping = 18, mass = 0.7) =>
  spring({ frame: frame - from, fps: FPS, config: { damping, mass, stiffness: 140 } });

// Fades something in at `start` and out at `end`, over `fade` frames.
export const life = (frame: number, start: number, end: number, fade = 10) =>
  interpolate(frame, [start, start + fade, end - fade, end], [0, 1, 1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

export const sec = (s: number) => Math.round(s * FPS);
