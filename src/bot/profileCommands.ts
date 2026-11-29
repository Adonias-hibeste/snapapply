import type { Logger } from "pino";
import type { AiProvider } from "../ai/provider.js";
import type { LoadedProfile, ProfileStore } from "../profile/store.js";
import { isSampleChannel, SAMPLE_CHANNELS, type SampleChannel } from "../profile/style.js";
import { buildStyleGuide, MIN_SAMPLES } from "../profile/styleGuide.js";
import type { Reply } from "./intake.js";
import { escapeHtml } from "./render.js";

const MAX_MESSAGE = 4000;
const MIN_SAMPLE_LENGTH = 10;

export interface ProfileCommandDeps {
  store: ProfileStore;
  provider: AiProvider;
  model: string;
  logger: Logger;
}

function clipLines(lines: string[]): string {
  let message = "";
  for (const line of lines) {
    if (message.length + line.length + 1 > MAX_MESSAGE) return `${message}\n…`;
    message += message ? `\n${line}` : line;
  }
  return message;
}

export function renderProfile({ profile, proofs }: LoadedProfile): string {
  const lines = [`<b>Confirmed facts (${profile.facts.length})</b>`];
  let current = "";
  for (const fact of profile.facts) {
    if (fact.section !== current) {
      current = fact.section;
      lines.push("", `<i>${escapeHtml(current)}</i>`);
    }
    lines.push(`• ${escapeHtml(fact.text)}`);
  }
  if (profile.facts.length === 0) lines.push("None yet. I can't draft anything until there are.");
  lines.push(
    "",
    `<b>Usable proofs:</b> ${proofs.map((p) => escapeHtml(p.id)).join(", ") || "none"}`,
  );
  if (profile.unverified.length > 0) {
    lines.push(
      "",
      `<b>Not confirmed yet (${profile.unverified.length}), so I won't use them:</b>`,
      ...profile.unverified.map((f) => `• ${escapeHtml(f.text)}`),
      "",
      "Delete the [VERIFY] tag in profile/me.md for each line that is true.",
    );
  }
  return clipLines(lines);
}

export function renderStyle({ style, banned }: LoadedProfile): string {
  return clipLines([
    "<b>Your rules</b>",
    ...(style.rules.length ? style.rules.map((r) => `• ${escapeHtml(r)}`) : ["None"]),
    "",
    "<b>Learned style guide</b>",
    style.guide
      ? escapeHtml(style.guide)
      : `Not built yet. Add ${MIN_SAMPLES} samples, then send /style rebuild.`,
    "",
    `Samples: ${style.samples.length} · Banned phrases: ${banned.length}`,
  ]);
}

export class ProfileCommands {
  private awaitingSample: { channel: SampleChannel | null } | null = null;

  constructor(private readonly deps: ProfileCommandDeps) {}

  async profile(reply: Reply): Promise<void> {
    await reply(renderProfile(await this.deps.store.load()), { html: true });
  }

  async style(argument: string, reply: Reply): Promise<void> {
    const loaded = await this.deps.store.load();
    if (argument.trim().toLowerCase() !== "rebuild") {
      await reply(renderStyle(loaded), { html: true });
      return;
    }
    const { samples } = loaded.style;
    if (samples.length < MIN_SAMPLES) {
      await reply(`I need at least ${MIN_SAMPLES} samples, I have ${samples.length}.`);
      return;
    }
    try {
      const guide = await buildStyleGuide(this.deps.provider, this.deps.model, samples);
      await this.deps.store.saveGuide(guide);
    } catch (error) {
      this.deps.logger.error({ err: error }, "style guide build failed");
      await reply("I couldn't build the style guide just now. Try again in a moment.");
      return;
    }
    await reply(renderStyle(await this.deps.store.load()), { html: true });
  }

  async addSample(argument: string, reply: Reply): Promise<void> {
    const match = /^(\S*)\s*([\s\S]*)$/.exec(argument.trim());
    const first = match?.[1]?.toLowerCase() ?? "";
    const channel = isSampleChannel(first) ? first : null;
    const text = (channel ? (match?.[2] ?? "") : argument).trim();
    if (!text) {
      this.awaitingSample = { channel };
      await reply(
        `Send the message as you wrote it. Channels: ${SAMPLE_CHANNELS.join(", ")}.\nSend /cancel to stop.`,
      );
      return;
    }
    await this.save(text, channel, reply);
  }

  // The owner's edited version of a draft is the best example of how they write.
  async final(text: string, channel: SampleChannel | null, reply: Reply): Promise<void> {
    if (!text.trim()) {
      this.awaitingSample = { channel };
      await reply("Send the final version exactly as you sent it. /cancel to stop.");
      return;
    }
    await this.save(text.trim(), channel, reply);
  }

  async cancel(reply: Reply): Promise<void> {
    const had = this.awaitingSample !== null;
    this.awaitingSample = null;
    await reply(had ? "Cancelled." : "Nothing to cancel.");
  }

  async takeText(text: string, reply: Reply): Promise<boolean> {
    const awaiting = this.awaitingSample;
    if (!awaiting) return false;
    this.awaitingSample = null;
    await this.save(text.trim(), awaiting.channel, reply);
    return true;
  }

  private async save(text: string, channel: SampleChannel | null, reply: Reply): Promise<void> {
    if (text.length < MIN_SAMPLE_LENGTH) {
      await reply("That's too short to learn from.");
      return;
    }
    const count = await this.deps.store.addSample({ channel, text });
    await reply(`Saved${channel ? ` as ${channel}` : ""}. You now have ${count} sample(s).`);
  }
}
