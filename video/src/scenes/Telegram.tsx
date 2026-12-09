import type { ReactNode } from "react";
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { clampMap, easeInOut, life, pop } from "../motion";
import { Backdrop, Caption, LogoMark, PhoneFrame } from "../parts";
import { C, FONT, MONO } from "../theme";

// Frame marks for this scene (30 fps).
const T = {
  photo: 18,
  status: 66,
  match: 150,
  write: 222,
  check: 300,
  result: 384,
  notes: 444,
  scroll1: 470,
  tap: 560,
  editStatus: 572,
  edited: 640,
  end: 780,
};

const DRAFT = `BLUEFIN

Hi Amina,

Your booking app needs offline sync that doesn't lose changes. At Tidewater Apps I built the Flutter booking screens and the Node.js API behind them, so I know where sync usually breaks.

I'd start with a short review of your current data flow, then build sync with clear conflict rules and tests around it.

Which part of the app do your users open most when they're offline?

Portfolio: https://sam-okello.example.com

Sam`;

const SHORTER = `BLUEFIN

Hi Amina,

Offline sync that never loses a change is exactly what I've built before: the Flutter booking screens and Node.js API at Tidewater Apps.

I'd map your data flow first, then add sync with clear conflict rules and tests.

Which screens do your users need most offline?

Portfolio: https://sam-okello.example.com

Sam`;

export function TelegramScene() {
  const frame = useCurrentFrame();
  const enter = pop(frame, 0, 22, 1);
  const leave = clampMap(frame, [T.end - 24, T.end], [0, 1], easeInOut);
  // Push in on the phone once there is a draft to read, then ease back out.
  const push = clampMap(frame, [T.result - 6, T.result + 30], [0, 1], easeInOut) * (1 - clampMap(frame, [T.end - 70, T.end - 30], [0, 1], easeInOut));

  return (
    <AbsoluteFill>
      <Backdrop glowX={0.28} glowY={0.45} />
      <div
        style={{
          position: "absolute",
          left: 250,
          top: 70,
          transformOrigin: "50% 58%",
          transform: `translateY(${String((1 - enter) * 160 - leave * 40)}px) scale(${String(0.94 + enter * 0.06 - leave * 0.05 + push * 0.22)}) rotate(${String((1 - enter) * -3)}deg)`,
          opacity: Math.min(enter * 1.4, 1) * (1 - leave),
          filter: `blur(${String(leave * 8)}px)`,
        }}
      >
        <PhoneFrame width={436}>
          <Chat frame={frame} />
        </PhoneFrame>
      </div>

      <div style={{ opacity: 1 - leave }}>
        <Caption
          kicker="01 · Send"
          title="Drop in a *screenshot* of any job post."
          sub="Or paste the text, or ask for any message in your own words."
          start={T.photo + 6}
          end={T.status + 40}
          style={{ left: 860, top: 300, width: 900 }}
          size={66}
        />
        <Caption
          kicker="02 · Read"
          title="It reads the post. Codes and *hidden asks* included."
          start={T.status + 46}
          end={T.write + 6}
          style={{ left: 860, top: 170, width: 900 }}
          size={58}
        />
        <Extracted frame={frame} />
        <Caption
          kicker="03 · Write"
          title="Written from your *real* experience. In your voice."
          sub="Only facts from your profile. Never invented skills, clients or numbers."
          start={T.write + 8}
          end={T.check + 4}
          style={{ left: 860, top: 330, width: 900 }}
          size={60}
        />
        <Caption
          kicker="04 · Check"
          title="Six checks before *you* see it."
          start={T.check + 6}
          end={T.result + 60}
          style={{ left: 860, top: 170, width: 900 }}
          size={60}
        />
        <Checks frame={frame} />
        <Caption
          kicker="05 · Ready"
          title="A ready draft, with a *fit score* and private notes."
          sub="Gaps go only to you, never into the message."
          start={T.result + 66}
          end={T.tap - 4}
          style={{ left: 860, top: 330, width: 900 }}
          size={58}
        />
        <Caption
          kicker="06 · Adjust"
          title="One tap to adjust. It *never* sends anything."
          sub="Shorter, warmer, more formal, email or LinkedIn. You stay in control."
          start={T.tap}
          end={T.end - 6}
          style={{ left: 860, top: 330, width: 900 }}
          size={58}
        />
      </div>
    </AbsoluteFill>
  );
}

// What the bot pulled from the post, shown like an x-ray beside the phone.
function Extracted({ frame }: { frame: number }) {
  const show = life(frame, T.status + 56, T.write + 4, 12);
  if (show <= 0) return null;
  const rows: [string, string, boolean?][] = [
    ["Role", "Senior Flutter Developer"],
    ["Company", "Northwind Apps"],
    ["Contact", "Amina Yusuf"],
    ["Channel", "Upwork proposal"],
    ["Must start with", "BLUEFIN", true],
    ["Asks for", "Portfolio link"],
  ];
  return (
    <Glass style={{ left: 860, top: 420, width: 760, opacity: show }}>
      {rows.map(([k, v, code], i) => {
        const t = pop(frame, T.status + 66 + i * 7, 20);
        return (
          <div
            key={k}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 18,
              padding: "13px 4px",
              borderTop: i ? `1px solid ${C.border}` : undefined,
              opacity: t,
              transform: `translateX(${String((1 - t) * 24)}px)`,
            }}
          >
            <span style={{ width: 190, color: C.muted, fontSize: 21 }}>{k}</span>
            {code ? (
              <span
                style={{
                  fontFamily: MONO,
                  fontSize: 21,
                  color: C.accent,
                  background: "rgba(245,165,36,0.14)",
                  borderRadius: 6,
                  padding: "2px 10px",
                }}
              >
                {v}
              </span>
            ) : (
              <span style={{ fontSize: 23, fontWeight: 550 }}>{v}</span>
            )}
            <Tick t={pop(frame, T.status + 80 + i * 7, 16)} />
          </div>
        );
      })}
    </Glass>
  );
}

function Checks({ frame }: { frame: number }) {
  const show = life(frame, T.check + 10, T.result + 60, 12);
  if (show <= 0) return null;
  const checks = [
    ["Truth check", "Every claim is in your profile"],
    ["Required items", "BLUEFIN first, portfolio link in"],
    ["Length", "Fits an Upwork proposal"],
    ["Banned phrases", "No clichés"],
    ["Style", "Your punctuation and tone"],
    ["Details", "Names copied exactly"],
  ];
  return (
    <Glass style={{ left: 860, top: 330, width: 760, opacity: show }}>
      {checks.map(([name, note], i) => {
        const t = pop(frame, T.check + 16 + i * 8, 18);
        return (
          <div
            key={name}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 16,
              padding: "12px 4px",
              borderTop: i ? `1px solid ${C.border}` : undefined,
              opacity: 0.35 + t * 0.65,
            }}
          >
            <Tick t={t} end={false} />
            <span style={{ fontSize: 23, fontWeight: 550, width: 220 }}>{name}</span>
            <span style={{ fontSize: 20, color: C.muted }}>{note}</span>
          </div>
        );
      })}
    </Glass>
  );
}

function Glass({ children, style }: { children: ReactNode; style: React.CSSProperties }) {
  return (
    <div
      style={{
        position: "absolute",
        fontFamily: FONT,
        color: C.text,
        background: "rgba(22,24,27,0.72)",
        border: `1px solid ${C.border}`,
        borderRadius: 20,
        padding: "14px 28px",
        backdropFilter: "blur(20px)",
        boxShadow: "0 40px 80px -30px rgba(0,0,0,0.6)",
        ...style,
      }}
    >
      {children}
    </div>
  );
}

function Tick({ t, end = true }: { t: number; end?: boolean }) {
  return (
    <svg width="26" height="26" viewBox="0 0 26 26" style={{ marginLeft: end ? "auto" : 0, flexShrink: 0, transform: `scale(${String(0.6 + t * 0.4)})`, opacity: t }}>
      <circle cx="13" cy="13" r="12" fill="rgba(63,178,127,0.16)" stroke={C.success} strokeWidth="1.5" />
      <path d="M8 13.4l3.2 3.1L18 9.6" fill="none" stroke={C.success} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - t} />
    </svg>
  );
}

// ---- The chat inside the phone ----

function Chat({ frame }: { frame: number }) {
  // Scroll keyframes, tuned by eye against rendered stills.
  const scroll = interpolate(
    frame,
    [T.result, T.result + 26, T.scroll1, T.scroll1 + 40, T.edited, T.edited + 36],
    [0, 296, 296, 640, 640, 1000],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: easeInOut },
  );
  return (
    <div style={{ position: "absolute", inset: 0, background: C.chatBg, fontFamily: FONT, color: C.text }}>
      <ChatPattern />
      <div style={{ position: "absolute", left: 0, right: 0, top: 108, bottom: 62, overflow: "hidden" }}>
        <div style={{ padding: "12px 10px", display: "flex", flexDirection: "column", gap: 8, transform: `translateY(${String(-scroll)}px)` }}>
          <DayChip />
          <PhotoMessage frame={frame} />
          <StatusOrResult frame={frame} />
          {frame >= T.notes && <NotesMessage frame={frame} />}
          {frame >= T.editStatus && <EditMessages frame={frame} />}
        </div>
      </div>
      <Header frame={frame} />
      <InputBar />
    </div>
  );
}

function ChatPattern() {
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        opacity: 0.5,
        background:
          "radial-gradient(circle at 20% 30%, rgba(91,155,240,0.08), transparent 40%), radial-gradient(circle at 80% 70%, rgba(245,165,36,0.06), transparent 45%)",
      }}
    />
  );
}

function Header({ frame }: { frame: number }) {
  const typing = frame > T.status && frame < T.result;
  return (
    <div
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        right: 0,
        height: 108,
        paddingTop: 50,
        background: "rgba(23,33,43,0.94)",
        backdropFilter: "blur(16px)",
        display: "flex",
        alignItems: "center",
        gap: 12,
        paddingLeft: 12,
        borderBottom: "1px solid rgba(255,255,255,0.05)",
        zIndex: 5,
      }}
    >
      <svg width="12" height="20" viewBox="0 0 12 20" aria-hidden>
        <path d="M10 2L2 10l8 8" stroke={C.link} strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <div style={{ borderRadius: 99, overflow: "hidden", width: 40, height: 40 }}>
        <LogoMark size={40} dark />
      </div>
      <div>
        <div style={{ fontSize: 16.5, fontWeight: 600 }}>Applyvue</div>
        <div style={{ fontSize: 13.5, color: typing ? C.link : C.muted }}>{typing ? "typing…" : "bot"}</div>
      </div>
    </div>
  );
}

function InputBar() {
  return (
    <div
      style={{
        position: "absolute",
        bottom: 0,
        left: 0,
        right: 0,
        height: 62,
        background: "rgba(23,33,43,0.96)",
        display: "flex",
        alignItems: "center",
        gap: 10,
        padding: "0 12px 10px",
      }}
    >
      <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden>
        <path d="M16.5 6.5l-8.2 8.2a2.2 2.2 0 0 0 3.1 3.1l8.4-8.4a4 4 0 0 0-5.7-5.7l-8.6 8.6a5.8 5.8 0 0 0 8.2 8.2l7-7" stroke={C.muted} strokeWidth="1.7" fill="none" strokeLinecap="round" />
      </svg>
      <div style={{ flex: 1, height: 36, borderRadius: 18, background: "#0F1419", color: "#6c7883", fontSize: 15, display: "flex", alignItems: "center", paddingLeft: 14 }}>
        Message
      </div>
    </div>
  );
}

function DayChip() {
  return (
    <div style={{ alignSelf: "center", fontSize: 12.5, color: "#fff", background: "rgba(0,0,0,0.28)", borderRadius: 99, padding: "3px 10px", marginBottom: 4 }}>
      Today
    </div>
  );
}

function Appear({ frame, at, children, from = "left" }: { frame: number; at: number; children: ReactNode; from?: "left" | "right" }) {
  const t = pop(frame, at, 16, 0.6);
  if (frame < at) return null;
  return (
    <div
      style={{
        alignSelf: from === "right" ? "flex-end" : "flex-start",
        transformOrigin: from === "right" ? "bottom right" : "bottom left",
        transform: `scale(${String(0.85 + t * 0.15)}) translateY(${String((1 - t) * 14)}px)`,
        opacity: Math.min(1, t * 1.5),
      }}
    >
      {children}
    </div>
  );
}

const Time = ({ text, out = false }: { text: string; out?: boolean }) => (
  <span style={{ float: "right", fontSize: 11.5, color: out ? "#8fb3d6" : "#6d7f8f", marginLeft: 10, marginTop: 6, display: "inline-flex", gap: 3, alignItems: "center" }}>
    {text}
    {out && (
      <svg width="16" height="10" viewBox="0 0 16 10" aria-hidden>
        <path d="M1 5.5l3 3L10 2M6 8.5L12.5 2" stroke="#8fd0ff" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    )}
  </span>
);

function PhotoMessage({ frame }: { frame: number }) {
  return (
    <Appear frame={frame} at={T.photo} from="right">
      <div style={{ width: 268, borderRadius: 16, borderBottomRightRadius: 6, background: C.bubbleOut, padding: 3 }}>
        <div style={{ position: "relative" }}>
          <JobPost />
          <span style={{ position: "absolute", right: 8, bottom: 7, background: "rgba(0,0,0,0.45)", borderRadius: 99, padding: "1px 7px 2px" }}>
            <Time text="10:24" out />
          </span>
        </div>
      </div>
    </Appear>
  );
}

// The "screenshot": an invented job post, drawn like a freelance listing.
function JobPost() {
  const line = (w: string, o = 1) => (
    <div style={{ height: 5, width: w, borderRadius: 3, background: "#C9CED6", opacity: o, marginTop: 5 }} />
  );
  return (
    <div style={{ borderRadius: 13, overflow: "hidden", background: "#FFFFFF", color: "#1B1D21", padding: "12px 12px 13px", fontFamily: FONT }}>
      <div style={{ fontSize: 9, color: "#5E6670", marginBottom: 4 }}>Posted 2 hours ago · Remote</div>
      <div style={{ fontSize: 14, fontWeight: 700, lineHeight: 1.2, color: "#14A800" }}>Senior Flutter Developer for offline-first booking app</div>
      <div style={{ fontSize: 9.5, color: "#5E6670", marginTop: 4 }}>Northwind Apps · Fixed price · Expert</div>
      <div style={{ fontSize: 9.5, lineHeight: 1.45, marginTop: 8 }}>
        We need a Flutter developer to add offline sync to our booking app without losing changes.
      </div>
      {line("96%", 0.7)}
      {line("88%", 0.7)}
      {line("70%", 0.7)}
      <div style={{ fontSize: 9.5, lineHeight: 1.45, marginTop: 8, fontWeight: 600 }}>
        To show you read this, start your proposal with BLUEFIN.
      </div>
      <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginTop: 8 }}>
        {["Flutter", "REST APIs", "Offline sync", "App Store"].map((s) => (
          <span key={s} style={{ fontSize: 8.5, background: "#EEF1F4", borderRadius: 99, padding: "2px 7px" }}>
            {s}
          </span>
        ))}
      </div>
      <div style={{ fontSize: 8.5, color: "#5E6670", marginTop: 8 }}>Client: Amina Yusuf</div>
    </div>
  );
}

const STAGES: [number, string][] = [
  [T.status, "Reading the job post…"],
  [T.match, "Matching your experience…"],
  [T.write, "Writing in your style…"],
  [T.check, "Checking quality…"],
];

function StatusOrResult({ frame }: { frame: number }) {
  if (frame < T.status) return null;
  if (frame < T.result) {
    const current = [...STAGES].reverse().find(([at]) => frame >= at) ?? STAGES[0];
    return (
      <Appear frame={frame} at={T.status}>
        <Bubble>
          <StatusLine frame={frame} at={current[0]} text={current[1]} />
        </Bubble>
      </Appear>
    );
  }
  // The status message is edited into the result, as the bot does.
  const t = pop(frame, T.result, 20);
  return (
    <div style={{ alignSelf: "flex-start", opacity: Math.min(1, t * 1.6), transform: `translateY(${String((1 - t) * 10)}px)` }}>
      <Bubble width={352}>
        <Result />
      </Bubble>
      <Keyboard frame={frame} />
    </div>
  );
}

function StatusLine({ frame, at, text }: { frame: number; at: number; text: string }) {
  const t = clampMap(frame, [at, at + 10], [0, 1]);
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 9, fontSize: 15, opacity: t, transform: `translateY(${String((1 - t) * 6)}px)` }}>
      <Spinner frame={frame} />
      {text}
    </div>
  );
}

function Spinner({ frame }: { frame: number }) {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" style={{ transform: `rotate(${String(frame * 12)}deg)` }} aria-hidden>
      <circle cx="8" cy="8" r="6.2" stroke="rgba(255,255,255,0.15)" strokeWidth="2" fill="none" />
      <path d="M8 1.8a6.2 6.2 0 0 1 6.2 6.2" stroke={C.link} strokeWidth="2" fill="none" strokeLinecap="round" />
    </svg>
  );
}

function Bubble({ children, width }: { children: ReactNode; width?: number }) {
  return (
    <div style={{ background: C.bubbleIn, borderRadius: 16, borderBottomLeftRadius: 6, padding: "8px 11px 7px", maxWidth: 352, width, fontSize: 14.5, lineHeight: 1.42 }}>
      {children}
    </div>
  );
}

function Pre({ text, size = 12.3 }: { text: string; size?: number }) {
  return (
    <div style={{ fontFamily: MONO, fontSize: size, lineHeight: 1.5, whiteSpace: "pre-wrap", background: "rgba(0,0,0,0.22)", borderRadius: 8, padding: "8px 10px", marginTop: 8, color: "#d6e3ef" }}>
      {text}
    </div>
  );
}

function Result() {
  return (
    <>
      <div style={{ fontWeight: 700 }}>Senior Flutter Developer · Northwind Apps</div>
      <div>Upwork proposal · Fit 86/100</div>
      <div style={{ color: "#b8c7d6" }}>+ Flutter booking app at Tidewater Apps</div>
      <div style={{ color: "#b8c7d6" }}>+ Node.js API behind it</div>
      <div style={{ color: "#b8c7d6" }}>- No App Store release in profile</div>
      <Pre text={DRAFT} />
      <Time text="10:24" />
    </>
  );
}

const KEYS = [["Shorter", "Warmer"], ["More formal", "More confident"], ["Email version", "LinkedIn version"], ["Regenerate", "Copy"], ["Mark as sent"]];

function Keyboard({ frame }: { frame: number }) {
  const press = interpolate(frame, [T.tap - 4, T.tap, T.tap + 10], [0, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <div style={{ width: 352, display: "flex", flexDirection: "column", gap: 4, marginTop: 4 }}>
      {KEYS.map((row) => (
        <div key={row.join()} style={{ display: "flex", gap: 4 }}>
          {row.map((k) => {
            const pressed = k === "Shorter" ? press : 0;
            return (
              <div
                key={k}
                style={{
                  flex: 1,
                  height: 34,
                  borderRadius: 9,
                  background: pressed ? `rgba(106,178,242,${String(0.25 + pressed * 0.3)})` : "rgba(28,35,43,0.85)",
                  backdropFilter: "blur(6px)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: 13.5,
                  fontWeight: 500,
                  transform: `scale(${String(1 - pressed * 0.04)})`,
                  position: "relative",
                }}
              >
                {k}
                {k === "Shorter" && frame >= T.tap - 14 && frame < T.tap + 18 && (
                  <TouchDot frame={frame} />
                )}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

// A soft finger tap, since phones have no cursor.
function TouchDot({ frame }: { frame: number }) {
  const t = clampMap(frame, [T.tap - 14, T.tap], [0, 1]);
  const out = clampMap(frame, [T.tap, T.tap + 18], [0, 1]);
  return (
    <div
      style={{
        position: "absolute",
        width: 46,
        height: 46,
        borderRadius: 99,
        background: "rgba(255,255,255,0.35)",
        border: "2px solid rgba(255,255,255,0.7)",
        opacity: t * (1 - out),
        transform: `scale(${String(1.3 - t * 0.3 + out * 0.6)})`,
      }}
    />
  );
}

function NotesMessage({ frame }: { frame: number }) {
  return (
    <Appear frame={frame} at={T.notes}>
      <Bubble width={352}>
        <div style={{ fontWeight: 700 }}>Quality</div>
        {["Truth check", "Required items", "Length, fixed", "Banned phrases", "Style", "Details"].map((q) => (
          <div key={q}>✓ {q}</div>
        ))}
        <div style={{ fontWeight: 700, marginTop: 10 }}>Gaps, only for you</div>
        <div>• They ask about App Store releases. Your profile doesn't mention one.</div>
        <Time text="10:24" />
      </Bubble>
    </Appear>
  );
}

function EditMessages({ frame }: { frame: number }) {
  if (frame < T.edited) {
    return (
      <Appear frame={frame} at={T.editStatus}>
        <Bubble>
          <StatusLine frame={frame} at={T.editStatus} text="Writing in your style…" />
        </Bubble>
      </Appear>
    );
  }
  const t = pop(frame, T.edited, 20);
  return (
    <div style={{ alignSelf: "flex-start", opacity: Math.min(1, t * 1.6), transform: `translateY(${String((1 - t) * 10)}px)` }}>
      <Bubble width={352}>
        <div style={{ fontWeight: 700 }}>Senior Flutter Developer · Northwind Apps</div>
        <div>Upwork proposal · Version 2 · Shorter</div>
        <Pre text={SHORTER} />
        <Time text="10:25" />
      </Bubble>
    </div>
  );
}
