import { AbsoluteFill, Sequence } from "remotion";
import { BOARD_LEN, BoardScene, DETAIL_LEN, DetailScene, EVALS_LEN, EvalsScene, FOLLOW_LEN, FollowUpsScene, STATS_LEN, StatsScene } from "./scenes/App";
import { HOOK_LEN, Hook, INTRO_LEN, Intro, OUTRO_LEN, Outro, PHONE_LEN, PhoneApp } from "./scenes/Bookends";
import { TelegramScene } from "./scenes/Telegram";
import { C } from "./theme";

// Scenes overlap by OVERLAP frames, so each one dissolves into the next.
const OVERLAP = 12;
const SCENES = [
  { C: Intro, len: INTRO_LEN },
  { C: Hook, len: HOOK_LEN },
  { C: TelegramScene, len: 780 },
  { C: BoardScene, len: BOARD_LEN },
  { C: DetailScene, len: DETAIL_LEN },
  { C: FollowUpsScene, len: FOLLOW_LEN },
  { C: StatsScene, len: STATS_LEN },
  { C: EvalsScene, len: EVALS_LEN },
  { C: PhoneApp, len: PHONE_LEN },
  { C: Outro, len: OUTRO_LEN },
];

export const STARTS = SCENES.reduce<number[]>((acc, s, i) => {
  const prev = SCENES[i - 1];
  acc.push(i === 0 || !prev ? 0 : (acc[i - 1] ?? 0) + prev.len - OVERLAP);
  return acc;
}, []);
const last = SCENES.length - 1;
export const TOTAL = (STARTS[last] ?? 0) + (SCENES[last]?.len ?? 0);

export function Video() {
  return (
    <AbsoluteFill style={{ background: C.bg }}>
      {SCENES.map((s, i) => (
        <Sequence key={i} from={STARTS[i]} durationInFrames={s.len}>
          <s.C />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
}
