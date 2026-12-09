import { AbsoluteFill, Img, interpolate, staticFile, useCurrentFrame } from "remotion";
import { clampMap, easeInOut, pop } from "../motion";
import { Backdrop, Caption, LogoMark, PhoneFrame } from "../parts";
import { C, FONT, MONO } from "../theme";

const fadeOut = (frame: number, length: number) =>
  interpolate(frame, [length - 14, length], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

// ---------- Intro: the mark draws itself, the name follows ----------

export const INTRO_LEN = 150;

export function Intro() {
  const frame = useCurrentFrame();
  const tile = pop(frame, 4, 14, 0.8);
  const draw = clampMap(frame, [14, 58], [0, 1], easeInOut);
  const slide = clampMap(frame, [52, 80], [0, 1]);
  const tag = clampMap(frame, [78, 100], [0, 1]);
  const shine = clampMap(frame, [60, 96], [-0.3, 1.3]);
  return (
    <AbsoluteFill style={{ opacity: fadeOut(frame, INTRO_LEN) }}>
      <Backdrop glowX={0.5} glowY={0.5} />
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 34 * slide, transform: `translateX(${String(-slide * 6)}px)` }}>
          <div
            style={{
              transform: `scale(${String(0.6 + tile * 0.4)}) rotate(${String((1 - tile) * -12)}deg)`,
              opacity: Math.min(1, tile * 1.6),
              filter: "drop-shadow(0 30px 60px rgba(245,165,36,0.35))",
              position: "relative",
            }}
          >
            <LogoMark size={176} draw={draw} />
            {/* A light sweep across the tile once it is drawn. */}
            <div
              style={{
                position: "absolute",
                inset: 0,
                borderRadius: 44,
                overflow: "hidden",
                pointerEvents: "none",
              }}
            >
              <div
                style={{
                  position: "absolute",
                  top: -40,
                  bottom: -40,
                  width: 60,
                  left: `${String(shine * 100)}%`,
                  background: "linear-gradient(90deg, transparent, rgba(255,255,255,0.45), transparent)",
                  transform: "rotate(20deg)",
                }}
              />
            </div>
          </div>
          <div style={{ overflow: "hidden", width: 640 * slide, paddingRight: 8 }}>
            <div
              style={{
                fontFamily: FONT,
                fontSize: 132,
                fontWeight: 650,
                letterSpacing: "-0.045em",
                color: C.text,
                whiteSpace: "nowrap",
                transform: `translateX(${String((1 - slide) * -80)}px)`,
                opacity: slide,
              }}
            >
              Applyvue
            </div>
          </div>
        </div>
        <div
          style={{
            marginTop: 40,
            fontFamily: FONT,
            fontSize: 34,
            color: C.muted,
            letterSpacing: "-0.01em",
            opacity: tag,
            transform: `translateY(${String((1 - tag) * 14)}px)`,
          }}
        >
          Job posts in. <span style={{ color: C.text }}>Checked, human drafts out.</span>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
}

// ---------- Hook: the problem in three beats ----------

export const HOOK_LEN = 170;

export function Hook() {
  const frame = useCurrentFrame();
  const formats = ["Upwork proposal", "LinkedIn note", "Cold email", "Recruiter reply", "Application form"];
  return (
    <AbsoluteFill style={{ opacity: fadeOut(frame, HOOK_LEN) * clampMap(frame, [0, 10], [0, 1]) }}>
      <Backdrop glowX={0.5} glowY={0.3} />
      <Caption
        title="Every application wants a *different* message."
        start={4}
        end={78}
        align="center"
        size={84}
        style={{ left: 160, right: 160, top: 330 }}
      />
      <div style={{ position: "absolute", left: 0, right: 0, top: 560, display: "flex", justifyContent: "center", gap: 16 }}>
        {formats.map((f, i) => {
          const t = pop(frame, 18 + i * 5, 16);
          const out = clampMap(frame, [70, 80], [0, 1]);
          return (
            <span
              key={f}
              style={{
                fontFamily: MONO,
                fontSize: 22,
                color: C.text,
                border: `1px solid ${C.border}`,
                background: C.surface,
                padding: "10px 18px",
                borderRadius: 999,
                opacity: t * (1 - out),
                transform: `translateY(${String((1 - t) * 20)}px)`,
              }}
            >
              {f}
            </span>
          );
        })}
      </div>
      <Caption
        title="Right facts. Your voice. *No mistakes.*"
        sub="Doing that by hand, every time, takes the whole evening."
        start={86}
        end={HOOK_LEN - 4}
        align="center"
        size={84}
        style={{ left: 160, right: 160, top: 360 }}
      />
    </AbsoluteFill>
  );
}

// ---------- Inside Telegram: the same app on a phone ----------

export const PHONE_LEN = 200;

export function PhoneApp() {
  const frame = useCurrentFrame();
  const shots = ["phone-detail", "phone-list", "phone-stats"];
  return (
    <AbsoluteFill style={{ opacity: fadeOut(frame, PHONE_LEN) * clampMap(frame, [0, 12], [0, 1]) }}>
      <Backdrop glowX={0.5} glowY={0.85} />
      <Caption
        kicker="Mobile"
        title="Opens right *inside Telegram*."
        sub="The whole workspace in the chat you already use."
        start={6}
        end={PHONE_LEN - 6}
        align="center"
        size={64}
        style={{ left: 160, right: 160, top: 60 }}
      />
      <div style={{ position: "absolute", left: 0, right: 0, top: 330, display: "flex", justifyContent: "center", gap: 56 }}>
        {shots.map((s, i) => {
          const t = pop(frame, 10 + i * 8, 20, 1);
          // The middle phone sits higher, for depth.
          const lift = i === 1 ? -40 : 30;
          const drift = Math.sin((frame + i * 20) / 50) * 6;
          return (
            <div
              key={s}
              style={{
                transform: `translateY(${String((1 - t) * 260 + lift + drift)}px) rotate(${String((i - 1) * 3 * (1 - t * 0.6))}deg)`,
                opacity: Math.min(1, t * 1.5),
              }}
            >
              <PhoneFrame width={340}>
                <Img src={staticFile(`shots/${s}.png`)} style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "top" }} />
              </PhoneFrame>
            </div>
          );
        })}
      </div>
      <AbsoluteFill style={{ background: "linear-gradient(to bottom, transparent 80%, #0B0C0E 100%)" }} />
    </AbsoluteFill>
  );
}

// ---------- Outro ----------

export const OUTRO_LEN = 220;

export function Outro() {
  const frame = useCurrentFrame();
  const logo = pop(frame, 6, 16, 0.8);
  const line = clampMap(frame, [26, 50], [0, 1]);
  const stack = clampMap(frame, [56, 80], [0, 1]);
  const end = clampMap(frame, [OUTRO_LEN - 30, OUTRO_LEN], [1, 0]);
  const points = ["Reads any post", "Writes from real facts", "Checks every claim", "Never sends anything"];
  return (
    <AbsoluteFill style={{ opacity: end * clampMap(frame, [0, 12], [0, 1]) }}>
      <Backdrop glowX={0.5} glowY={0.42} />
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", fontFamily: FONT, color: C.text }}>
        <div style={{ display: "flex", alignItems: "center", gap: 28, transform: `scale(${String(0.85 + logo * 0.15)})`, opacity: logo }}>
          <LogoMark size={112} />
          <span style={{ fontSize: 96, fontWeight: 650, letterSpacing: "-0.045em" }}>Applyvue</span>
        </div>
        <div style={{ marginTop: 34, display: "flex", gap: 14, opacity: line, transform: `translateY(${String((1 - line) * 12)}px)` }}>
          {points.map((p, i) => (
            <span key={p} style={{ display: "flex", alignItems: "center", gap: 14, fontSize: 26, color: i === 3 ? C.accent : C.muted }}>
              {i > 0 && <span style={{ width: 5, height: 5, borderRadius: 9, background: C.border }} />}
              {p}
            </span>
          ))}
        </div>
        <div style={{ marginTop: 70, fontFamily: MONO, fontSize: 19, color: C.muted, letterSpacing: "0.06em", opacity: stack }}>
          TypeScript · React · Node.js · Postgres · Telegram · OpenRouter
        </div>
        <div style={{ marginTop: 18, fontSize: 24, color: C.text, opacity: stack }}>Designed and built by Adonias Hibeste</div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
}
