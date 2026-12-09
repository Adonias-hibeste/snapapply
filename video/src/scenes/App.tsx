import type { ReactNode } from "react";
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { AppShot, camera, center, clampCam, Crop, meta, toWindow, type CamKey, type Rect } from "../AppShot";
import { clampMap, ease, easeInOut, pop } from "../motion";
import { Backdrop, Caption, clickAt, Cursor, cursorPath } from "../parts";
import { C, FONT } from "../theme";

const WIN_W = 1560;
const WIN_H = 975;
const WIN_X = (1920 - WIN_W) / 2;
const WIN_Y = 250;
// The window runs off the bottom of the frame, so the camera centres on the part you can see.
const CY = 360;
const cam$ = (frame: number, keys: CamKey[], pageHeight = 900) => clampCam(camera(frame, keys), WIN_W, CY, pageHeight);

// Shared stage: backdrop, the window rising in, and a soft fade at both ends.
function Stage({ length, children, captions }: { length: number; children: ReactNode; captions: ReactNode }) {
  const frame = useCurrentFrame();
  const fade = interpolate(frame, [0, 14, length - 14, length], [0, 1, 1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const rise = pop(frame, 0, 24, 1);
  return (
    <AbsoluteFill style={{ opacity: fade }}>
      <Backdrop glowX={0.5} glowY={0.1} />
      <div
        style={{
          position: "absolute",
          left: WIN_X,
          top: WIN_Y,
          transform: `translateY(${String((1 - rise) * 90)}px) perspective(2400px) rotateX(${String((1 - rise) * 8)}deg)`,
          transformOrigin: "50% 0%",
        }}
      >
        {children}
      </div>
      {/* Fades the window into the bottom edge, like a stage floor. */}
      <AbsoluteFill style={{ background: "linear-gradient(to bottom, transparent 82%, #0B0C0E 100%)", pointerEvents: "none" }} />
      {captions}
    </AbsoluteFill>
  );
}

const captionAt = { left: WIN_X, top: 62, width: 1500 };

function Toast({ text, frame, at, until }: { text: string; frame: number; at: number; until: number }) {
  if (frame < at || frame > until + 12) return null;
  const t = pop(frame, at, 16, 0.6);
  const out = clampMap(frame, [until, until + 12], [0, 1]);
  return (
    <div
      style={{
        position: "absolute",
        left: "50%",
        top: CY * 2 - 110,
        transform: `translateX(-50%) translateY(${String((1 - t) * 20 + out * 8)}px) scale(${String(0.94 + t * 0.06)})`,
        opacity: t * (1 - out),
        display: "flex",
        alignItems: "center",
        gap: 10,
        padding: "12px 18px",
        borderRadius: 12,
        background: C.surface,
        border: `1px solid ${C.border}`,
        boxShadow: "0 20px 40px -10px rgba(0,0,0,0.6)",
        fontFamily: FONT,
        fontSize: 19,
        fontWeight: 550,
        color: C.text,
        whiteSpace: "nowrap",
        zIndex: 40,
      }}
    >
      <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden>
        <path d="M4 9.5l3.2 3L14 5.5" stroke={C.success} strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      {text}
    </div>
  );
}

// A soft amber ring around a part of the page, to point the eye.
function Spotlight({ rect, t }: { rect: Rect; t: number }) {
  if (t <= 0) return null;
  return (
    <div
      style={{
        position: "absolute",
        left: rect.x - 6,
        top: rect.y - 6,
        width: rect.width + 12,
        height: rect.height + 12,
        borderRadius: 14,
        border: `2px solid ${C.accent}`,
        boxShadow: `0 0 0 6px rgba(245,165,36,${String(0.12 * t)}), 0 0 40px rgba(245,165,36,${String(0.25 * t)})`,
        opacity: t,
        transform: `scale(${String(1.02 - t * 0.02)})`,
      }}
    />
  );
}

// ---------- Board: drag a card from Drafted to Sent ----------

export const BOARD_LEN = 360;

export function BoardScene() {
  const frame = useCurrentFrame();
  const before = meta.board;
  const after = meta["board-after"];
  if (!before || !after) return null;
  const card = before.northwind as Rect;
  const target = after.northwind as Rect;
  const sent = before.sentColumn as Rect;

  const cam = cam$(frame, [
    { f: 0, cx: 720, cy: 0, z: 1.0 },
    { f: 70, cx: 720, cy: 0, z: 1.0 },
    { f: 120, cx: 735, cy: 300, z: 1.45 },
    { f: 270, cx: 735, cy: 300, z: 1.45 },
    { f: 340, cx: 720, cy: 0, z: 1.0 },
  ]);

  const GRAB = 150;
  const DROP = 222;
  const cardC = { x: card.x + card.width / 2, y: card.y + card.height / 2 };
  const targetC = { x: target.x + target.width / 2, y: target.y + target.height / 2 };
  // Where the cursor holds the card, relative to the card's centre.
  const grip = { x: -30, y: -20 };

  const lift = clampMap(frame, [GRAB, GRAB + 10], [0, 1]) * (1 - clampMap(frame, [DROP, DROP + 10], [0, 1]));
  const travel = interpolate(frame, [GRAB + 6, DROP], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: easeInOut });
  const cardPos = {
    x: interpolate(travel, [0, 1], [cardC.x, targetC.x]),
    y: interpolate(travel, [0, 1], [cardC.y, targetC.y]) - Math.sin(travel * Math.PI) * 30,
  };
  const dragging = frame >= GRAB && frame < DROP + 12;
  const settled = frame >= DROP;
  const swap = clampMap(frame, [DROP + 2, DROP + 12], [0, 1]);
  const overSent = frame > GRAB + 30 && frame < DROP + 4 ? clampMap(frame, [GRAB + 30, GRAB + 44], [0, 1]) : 0;

  const pointer = dragging
    ? { x: cardPos.x + grip.x, y: cardPos.y + grip.y }
    : cursorPath(frame, [
        { f: 60, x: 1100, y: 760 },
        { f: 140, x: cardC.x + grip.x, y: cardC.y + grip.y },
        { f: DROP + 12, x: targetC.x + grip.x, y: targetC.y + grip.y },
        { f: 300, x: targetC.x + 120, y: targetC.y + 220 },
      ]);
  const screen = toWindow(pointer, cam, WIN_W, CY);
  const press = Math.max(clickAt(frame, GRAB), clickAt(frame, DROP));

  return (
    <Stage
      length={BOARD_LEN}
      captions={
        <>
          <Caption kicker="Your workspace" title="Every draft lands on *one board*." start={6} end={128} style={captionAt} size={60} />
          <Caption kicker="Track" title="Drag to update. *Follow-ups* schedule themselves." start={134} end={BOARD_LEN - 8} style={captionAt} size={60} />
        </>
      }
    >
      <AppShot
        src={settled && swap >= 1 ? "board-after" : "board"}
        cam={cam}
        width={WIN_W}
        height={WIN_H}
        centerY={CY}
        layer={
          <>
            {/* The board after the move fades in under the dropped card. */}
            {settled && swap < 1 && (
              <div style={{ position: "absolute", inset: 0, opacity: swap }}>
                <Crop src="board-after" rect={{ x: 0, y: 0, width: 1440, height: 900 }} />
              </div>
            )}
            {dragging && (
              <div
                style={{
                  position: "absolute",
                  left: card.x,
                  top: card.y,
                  width: card.width,
                  height: card.height,
                  borderRadius: 10,
                  background: "#131417",
                  border: `1.5px dashed ${C.border}`,
                  opacity: 1 - swap,
                }}
              />
            )}
            <Spotlight rect={{ ...sent, height: 380 }} t={overSent * (1 - swap)} />
            {dragging && (
              <div
                style={{
                  position: "absolute",
                  left: cardPos.x - card.width / 2,
                  top: cardPos.y - card.height / 2,
                  transform: `rotate(${String(lift * 2.5 * (1 - travel * 0.6))}deg) scale(${String(1 + lift * 0.05)})`,
                  boxShadow: `0 ${String(10 + lift * 24)}px ${String(20 + lift * 30)}px rgba(0,0,0,${String(0.3 + lift * 0.35)})`,
                  borderRadius: 10,
                  opacity: 1 - swap,
                  zIndex: 10,
                }}
              >
                <Crop src="board" rect={card} />
              </div>
            )}
          </>
        }
        hud={
          <>
            <Cursor x={screen.x} y={screen.y} press={press} opacity={clampMap(frame, [60, 72], [0, 1])} />
            <Toast text="Moved to Sent. Follow-up in 5 days." frame={frame} at={DROP + 8} until={DROP + 90} />
          </>
        }
      />
    </Stage>
  );
}

// ---------- Detail: a guided look at one application ----------

export const DETAIL_LEN = 420;

export function DetailScene() {
  const frame = useCurrentFrame();
  const m = meta.detail;
  if (!m) return null;
  const msg = m.message as Rect;
  const fit = m.fit as Rect;
  const quality = m.quality as Rect;
  const gaps = m.gaps as Rect;
  const copy = m.copy as Rect;

  const keys: CamKey[] = [
    { f: 0, cx: 720, cy: 0, z: 1.0 },
    { f: 40, cx: 720, cy: 0, z: 1.0 },
    { f: 80, ...center(msg), cy: center(msg).cy - 60, z: 1.4 },
    { f: 150, ...center(msg), cy: center(msg).cy - 20, z: 1.4 },
    { f: 190, ...center(fit), z: 1.9 },
    { f: 250, ...center(fit), z: 1.9 },
    { f: 290, ...center(quality), z: 1.75 },
    { f: 340, ...center(quality), z: 1.75 },
    { f: 378, ...center(gaps), z: 1.5 },
    { f: DETAIL_LEN, ...center(gaps), z: 1.55 },
  ];
  const cam = cam$(frame, keys, 1018);

  const copyC = { x: copy.x + copy.width / 2, y: copy.y + copy.height / 2 };
  const CLICK = 120;
  const pointer = cursorPath(frame, [
    { f: 70, x: copyC.x + 160, y: copyC.y + 260 },
    { f: CLICK - 4, x: copyC.x, y: copyC.y + 2 },
    { f: 170, x: copyC.x + 60, y: copyC.y + 140 },
  ]);
  const screen = toWindow(pointer, cam, WIN_W, CY);
  const cursorOn = clampMap(frame, [70, 80], [0, 1]) * (1 - clampMap(frame, [160, 172], [0, 1]));

  return (
    <Stage
      length={DETAIL_LEN}
      captions={
        <>
          <Caption kicker="Every application" title="The message, *ready to copy*." start={6} end={160} style={captionAt} size={60} />
          <Caption kicker="Fit" title="A *fit score* with honest reasons." start={166} end={262} style={captionAt} size={60} />
          <Caption kicker="Quality" title="Six checks on *every* draft." start={268} end={350} style={captionAt} size={60} />
          <Caption kicker="Private" title="Gaps stay with you. *Never* in the message." start={356} end={DETAIL_LEN - 6} style={captionAt} size={60} />
        </>
      }
    >
      <AppShot
        src="detail"
        pageHeight={1018}
        cam={cam}
        width={WIN_W}
        height={WIN_H}
        centerY={CY}
        layer={
          <>
            <Spotlight rect={fit} t={clampMap(frame, [192, 206], [0, 1]) * (1 - clampMap(frame, [252, 262], [0, 1]))} />
            <Spotlight rect={quality} t={clampMap(frame, [292, 306], [0, 1]) * (1 - clampMap(frame, [342, 352], [0, 1]))} />
            <Spotlight rect={gaps} t={clampMap(frame, [380, 394], [0, 1])} />
          </>
        }
        hud={
          <>
            <Cursor x={screen.x} y={screen.y} press={clickAt(frame, CLICK)} opacity={cursorOn} />
            <Toast text="Copied to clipboard" frame={frame} at={CLICK + 2} until={CLICK + 50} />
          </>
        }
      />
    </Stage>
  );
}

// ---------- Follow-ups ----------

export const FOLLOW_LEN = 180;

export function FollowUpsScene() {
  const frame = useCurrentFrame();
  const m = meta.followups;
  if (!m) return null;
  const due = m.due as Rect;
  const button = m.draftButton as Rect;
  const cam = cam$(frame, [
    { f: 0, cx: 720, cy: 0, z: 1.0 },
    { f: 50, ...center(due), z: 1.6 },
    { f: FOLLOW_LEN, ...center(due), cx: center(due).cx + 40, z: 1.68 },
  ]);
  const bc = { x: button.x + button.width / 2, y: button.y + button.height / 2 };
  const CLICK = 104;
  const pointer = cursorPath(frame, [
    { f: 40, x: bc.x + 200, y: bc.y + 220 },
    { f: CLICK - 4, x: bc.x, y: bc.y + 2 },
    { f: FOLLOW_LEN, x: bc.x + 40, y: bc.y + 120 },
  ]);
  const screen = toWindow(pointer, cam, WIN_W, CY);
  return (
    <Stage
      length={FOLLOW_LEN}
      captions={<Caption kicker="Follow-ups" title="Reminded on time, with the message *already written*." start={6} end={FOLLOW_LEN - 6} style={captionAt} size={58} />}
    >
      <AppShot
        src="followups"
        cam={cam}
        width={WIN_W}
        height={WIN_H}
        centerY={CY}
        hud={
          <>
            <Cursor x={screen.x} y={screen.y} press={clickAt(frame, CLICK)} opacity={clampMap(frame, [40, 52], [0, 1])} />
            <Toast text="Drafting the follow-up. It arrives in Telegram." frame={frame} at={CLICK + 2} until={FOLLOW_LEN - 4} />
          </>
        }
      />
    </Stage>
  );
}

// ---------- Stats ----------

export const STATS_LEN = 200;

export function StatsScene() {
  const frame = useCurrentFrame();
  const m = meta.stats;
  if (!m) return null;
  const cam = cam$(frame, [
    { f: 0, ...center(m.tiles as Rect), cx: 800, z: 1.35 },
    { f: 60, ...center(m.tiles as Rect), cx: 800, z: 1.35 },
    { f: 120, ...center(m.weeks as Rect), z: 1.45 },
    { f: STATS_LEN, ...center(m.funnel as Rect), z: 1.5 },
  ]);
  return (
    <Stage length={STATS_LEN} captions={<Caption kicker="Stats" title="See what's *working*, per platform." start={6} end={STATS_LEN - 6} style={captionAt} size={60} />}>
      <AppShot src="stats" cam={cam} width={WIN_W} height={WIN_H} centerY={CY} />
    </Stage>
  );
}

// ---------- Evals ----------

export const EVALS_LEN = 220;

export function EvalsScene() {
  const frame = useCurrentFrame();
  const m = meta.evals;
  if (!m) return null;
  const head = m.headline as Rect;
  const cam = cam$(frame, [
    { f: 0, ...center(head), cx: 770, z: 1.28 },
    { f: 80, ...center(head), cx: 775, z: 1.34 },
    { f: 140, ...center(m.perCheck as Rect), z: 1.5 },
    { f: EVALS_LEN, ...center(m.truth as Rect), z: 1.55 },
  ], 1022);
  return (
    <Stage
      length={EVALS_LEN}
      captions={
        <Caption
          kicker="Evals"
          title="Measured, *not* promised."
          sub="22 of 22 planted false claims caught. 97.4% of post details read correctly."
          start={6}
          end={EVALS_LEN - 6}
          style={{ ...captionAt, top: 40 }}
          size={58}
        />
      }
    >
      <AppShot src="evals" pageHeight={1022} cam={cam} width={WIN_W} height={WIN_H} centerY={CY} />
    </Stage>
  );
}

export { ease };
