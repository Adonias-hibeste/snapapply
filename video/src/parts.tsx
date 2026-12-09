import type { CSSProperties, ReactNode } from "react";
import { AbsoluteFill, interpolate, random, useCurrentFrame } from "remotion";
import { clampMap, ease, pop } from "./motion";
import { C, FONT, MONO } from "./theme";

// Dark stage with a slow amber glow and fine film grain, behind every scene.
export function Backdrop({ glowX = 0.7, glowY = 0.35 }: { glowX?: number; glowY?: number }) {
  const frame = useCurrentFrame();
  const drift = Math.sin(frame / 90) * 4;
  return (
    <AbsoluteFill style={{ background: C.bg, overflow: "hidden" }}>
      <AbsoluteFill
        style={{
          background: `radial-gradient(900px 620px at ${String(glowX * 100 + drift)}% ${String(glowY * 100)}%, rgba(245,165,36,0.16), transparent 70%), radial-gradient(800px 700px at 10% 100%, rgba(91,155,240,0.07), transparent 70%)`,
        }}
      />
      <AbsoluteFill
        style={{
          backgroundImage:
            "linear-gradient(rgba(255,255,255,0.025) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.025) 1px, transparent 1px)",
          backgroundSize: "64px 64px",
          maskImage: "radial-gradient(ellipse at center, black 30%, transparent 75%)",
        }}
      />
      <Grain />
    </AbsoluteFill>
  );
}

function Grain() {
  const frame = useCurrentFrame();
  // A new noise offset every two frames reads as film grain without flicker.
  const seed = Math.floor(frame / 2);
  const x = Math.floor(random(`gx${String(seed)}`) * 200);
  const y = Math.floor(random(`gy${String(seed)}`) * 200);
  return (
    <AbsoluteFill
      style={{
        opacity: 0.06,
        mixBlendMode: "overlay",
        backgroundImage:
          "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='240' height='240'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>\")",
        backgroundPosition: `${String(x)}px ${String(y)}px`,
      }}
    />
  );
}

// A caption: small numbered label, then a headline whose words rise in one after another.
export function Caption({
  kicker,
  title,
  sub,
  start,
  end,
  align = "left",
  size = 64,
  style,
}: {
  kicker?: string;
  title: string;
  sub?: string;
  start: number;
  end: number;
  align?: "left" | "center";
  size?: number;
  style?: CSSProperties;
}) {
  const frame = useCurrentFrame();
  if (frame < start - 2 || frame > end + 2) return null;
  const out = clampMap(frame, [end - 12, end], [0, 1]);
  const words = title.split(" ");
  return (
    <div
      style={{
        position: "absolute",
        fontFamily: FONT,
        color: C.text,
        textAlign: align,
        opacity: 1 - out,
        transform: `translateY(${String(-out * 16)}px)`,
        filter: `blur(${String(out * 6)}px)`,
        ...style,
      }}
    >
      {kicker && (
        <div
          style={{
            fontFamily: MONO,
            fontSize: 20,
            letterSpacing: "0.14em",
            textTransform: "uppercase",
            color: C.accent,
            marginBottom: 18,
            opacity: clampMap(frame, [start, start + 10], [0, 1]),
            transform: `translateX(${String(clampMap(frame, [start, start + 14], [-12, 0]))}px)`,
          }}
        >
          {kicker}
        </div>
      )}
      <div
        style={{
          fontSize: size,
          lineHeight: 1.08,
          fontWeight: 650,
          letterSpacing: "-0.035em",
        }}
      >
        {words.map((word, i) => {
          const t = clampMap(frame, [start + 3 + i * 2.5, start + 19 + i * 2.5], [0, 1]);
          // Words wrapped in *stars* are set in the accent colour.
          const accent = word.startsWith("*");
          return (
            <span key={`${word}-${String(i)}`} style={{ display: "inline-block", overflow: "hidden", verticalAlign: "top", paddingBottom: "0.08em" }}>
              <span
                style={{
                  display: "inline-block",
                  transform: `translateY(${String((1 - t) * 105)}%)`,
                  opacity: t,
                  color: accent ? C.accent : undefined,
                }}
              >
                {word.replaceAll("*", "")}
                {i < words.length - 1 ? " " : ""}
              </span>
            </span>
          );
        })}
      </div>
      {sub && (
        <div
          style={{
            marginTop: 22,
            fontSize: Math.round(size * 0.42),
            lineHeight: 1.4,
            color: C.muted,
            fontWeight: 450,
            letterSpacing: "-0.01em",
            maxWidth: 720,
            marginLeft: align === "center" ? "auto" : undefined,
            marginRight: align === "center" ? "auto" : undefined,
            opacity: clampMap(frame, [start + 14, start + 30], [0, 1]),
            transform: `translateY(${String(clampMap(frame, [start + 14, start + 30], [10, 0]))}px)`,
          }}
        >
          {sub}
        </div>
      )}
    </div>
  );
}

// macOS-style pointer. `press` (0 to 1) squeezes it, as a click does.
export function Cursor({ x, y, press = 0, opacity = 1 }: { x: number; y: number; press?: number; opacity?: number }) {
  return (
    <div
      style={{
        position: "absolute",
        left: x,
        top: y,
        opacity,
        transform: `scale(${String(1 - press * 0.14)})`,
        transformOrigin: "4px 4px",
        filter: "drop-shadow(0 6px 10px rgba(0,0,0,0.45))",
        zIndex: 50,
      }}
    >
      <svg width="34" height="40" viewBox="0 0 17 20">
        <path
          d="M1.5 1.2 L1.5 15.6 L5.1 12.3 L7.6 18.2 L10.2 17.1 L7.7 11.3 L12.6 11.1 Z"
          fill="#fff"
          stroke="#111"
          strokeWidth="1.1"
          strokeLinejoin="round"
        />
      </svg>
      {press > 0.05 && (
        <div
          style={{
            position: "absolute",
            left: -22,
            top: -22,
            width: 52,
            height: 52,
            borderRadius: 999,
            border: `2px solid ${C.accent}`,
            opacity: 1 - press,
            transform: `scale(${String(0.4 + press * 0.9)})`,
          }}
        />
      )}
    </div>
  );
}

// A clean browser window around app screenshots.
export function BrowserFrame({
  width,
  height,
  url,
  children,
}: {
  width: number;
  height: number;
  url: string;
  children: ReactNode;
}) {
  const bar = 44;
  return (
    <div
      style={{
        width,
        height: height + bar,
        borderRadius: 16,
        overflow: "hidden",
        background: C.app,
        border: `1px solid ${C.border}`,
        boxShadow: "0 60px 120px -20px rgba(0,0,0,0.75), 0 0 0 1px rgba(255,255,255,0.03) inset",
      }}
    >
      <div
        style={{
          height: bar,
          display: "flex",
          alignItems: "center",
          gap: 8,
          padding: "0 18px",
          background: "#141619",
          borderBottom: `1px solid ${C.border}`,
        }}
      >
        {["#FF5F57", "#FEBC2E", "#28C840"].map((c) => (
          <span key={c} style={{ width: 12, height: 12, borderRadius: 99, background: c, opacity: 0.9 }} />
        ))}
        <div
          style={{
            margin: "0 auto",
            height: 28,
            minWidth: 360,
            borderRadius: 8,
            background: C.surface2,
            color: C.muted,
            fontFamily: FONT,
            fontSize: 14,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
          }}
        >
          <svg width="11" height="13" viewBox="0 0 11 13" aria-hidden>
            <rect x="1" y="5.5" width="9" height="7" rx="1.6" fill={C.muted} />
            <path d="M3 5.5V4a2.5 2.5 0 0 1 5 0v1.5" stroke={C.muted} strokeWidth="1.4" fill="none" />
          </svg>
          {url}
        </div>
        <span style={{ width: 52 }} />
      </div>
      <div style={{ position: "relative", width, height, overflow: "hidden" }}>{children}</div>
    </div>
  );
}

// A modern phone with a slim bezel and dynamic island.
export function PhoneFrame({ width = 400, children }: { width?: number; children: ReactNode }) {
  const height = Math.round(width * 2.165);
  const bezel = Math.round(width * 0.035);
  return (
    <div
      style={{
        width,
        height,
        borderRadius: width * 0.16,
        padding: bezel,
        background: "linear-gradient(145deg, #3a3d42, #1a1b1e 40%, #2b2d31)",
        boxShadow:
          "0 80px 140px -30px rgba(0,0,0,0.8), 0 0 0 1.5px #4a4d53 inset, 0 0 0 1px #000",
        position: "relative",
      }}
    >
      <div
        style={{
          position: "relative",
          width: "100%",
          height: "100%",
          borderRadius: width * 0.13,
          overflow: "hidden",
          background: "#000",
        }}
      >
        {children}
        <div
          style={{
            position: "absolute",
            top: width * 0.03,
            left: "50%",
            width: width * 0.3,
            height: width * 0.085,
            marginLeft: -width * 0.15,
            borderRadius: 99,
            background: "#000",
            zIndex: 20,
          }}
        />
      </div>
    </div>
  );
}

const MARK_PATH = "M36 25V40Q36 44 39.5 44Q41.5 44 42.8 41.8L52 21";

// The Applyvue mark. `draw` (0 to 1) traces the "a" and the check.
export function LogoMark({ size, draw = 1, dark = false }: { size: number; draw?: number; dark?: boolean }) {
  const circle = 2 * Math.PI * 10;
  const pathLength = 48;
  const a = Math.min(1, draw * 1.6);
  const b = Math.max(0, Math.min(1, (draw - 0.35) / 0.65));
  return (
    <svg width={size} height={size} viewBox="0 0 64 64">
      <defs>
        <linearGradient id="mark" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#FFC14D" />
          <stop offset="1" stopColor="#E8891A" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill={dark ? C.surface : "url(#mark)"} />
      {dark && <rect x="1" y="1" width="62" height="62" rx="15" fill="none" stroke={C.border} strokeWidth="2" />}
      <g transform="translate(-3 1)" fill="none" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round">
        <circle
          cx="26"
          cy="34"
          r="10"
          stroke={dark ? C.text : C.accentFg}
          strokeDasharray={circle}
          strokeDashoffset={circle * (1 - a)}
          transform="rotate(-90 26 34)"
        />
        <path
          d={MARK_PATH}
          stroke={dark ? C.accent : C.accentFg}
          pathLength={pathLength}
          strokeDasharray={pathLength}
          strokeDashoffset={pathLength * (1 - b)}
        />
      </g>
    </svg>
  );
}

// Moves a cursor along a smooth arc between points, keyed by frame.
export function cursorPath(
  frame: number,
  keys: { f: number; x: number; y: number }[],
): { x: number; y: number } {
  const first = keys[0];
  const last = keys[keys.length - 1];
  if (!first || !last) return { x: 0, y: 0 };
  if (frame <= first.f) return { x: first.x, y: first.y };
  if (frame >= last.f) return { x: last.x, y: last.y };
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i];
    const b = keys[i + 1];
    if (a && b && frame >= a.f && frame <= b.f) {
      const t = ease((frame - a.f) / (b.f - a.f));
      // A slight sideways bow makes the move feel like a hand, not a robot.
      const bow = Math.sin(t * Math.PI) * Math.min(60, Math.hypot(b.x - a.x, b.y - a.y) * 0.12);
      const nx = -(b.y - a.y) / (Math.hypot(b.x - a.x, b.y - a.y) || 1);
      const ny = (b.x - a.x) / (Math.hypot(b.x - a.x, b.y - a.y) || 1);
      return {
        x: interpolate(t, [0, 1], [a.x, b.x]) + nx * bow,
        y: interpolate(t, [0, 1], [a.y, b.y]) + ny * bow,
      };
    }
  }
  return { x: last.x, y: last.y };
}

// A click: 0 before, quick squeeze to 1, then release.
export const clickAt = (frame: number, at: number) =>
  interpolate(frame, [at - 3, at, at + 8], [0, 1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

export { pop };
