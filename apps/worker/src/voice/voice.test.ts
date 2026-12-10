import pino from "pino";
import { describe, expect, it } from "vitest";
import { standInProvider } from "../capture/standIn.js";
import type { Db } from "../followups.js";
import { buildVoice, TOO_FEW_SAMPLES } from "./build.js";

function fakeDb(samples: object[]) {
  const calls: { sql: string; params: unknown[] }[] = [];
  const db: Db = {
    query: <T>(sql: string, params: unknown[] = []) => {
      calls.push({ sql, params });
      if (sql.includes("status = 'building'"))
        return Promise.resolve([{ workspace_id: "w1" }] as T[]);
      if (sql.includes("from public.voice_samples")) return Promise.resolve(samples as T[]);
      return Promise.resolve([] as T[]);
    },
    transaction: (run) => run(db),
  };
  return { db, calls };
}
const options = { provider: standInProvider, model: "stand-in", logger: pino({ level: "silent" }) };
const sample = (body: string) => ({ channel: "email", body });

describe("buildVoice", () => {
  it("builds a grounded profile from the samples", async () => {
    const { db, calls } = fakeDb([
      sample("Hi Sam, thanks for the note.\nBest,"),
      sample("Hi Lea, happy to help.\nBest,"),
      sample("Quick question about the brief.\nCheers"),
    ]);
    await buildVoice(db, "w1", options);
    const done = calls.find((c) => c.sql.includes("status = 'done'"));
    const voice = JSON.parse(done?.params[1] as string) as { signOffs: string[]; emoji: string };
    expect(voice.signOffs).toEqual(["Best,", "Cheers"]);
    expect(voice.emoji).toBe("never");
    expect(done?.params[2]).toBe(3);
  });

  it("asks for more samples first", async () => {
    const { db, calls } = fakeDb([sample("Hi")]);
    await buildVoice(db, "w1", options);
    expect(calls.find((c) => c.sql.includes("'failed'"))?.params[1]).toBe(TOO_FEW_SAMPLES);
  });
});
