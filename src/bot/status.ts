import type { Reply, ReplyOptions } from "./intake.js";

export const STAGES = {
  read: "Reading the job post…",
  request: "Reading your request…",
  match: "Matching your experience…",
  write: "Writing in your style…",
  check: "Checking quality…",
} as const;

export type Stage = keyof typeof STAGES;

// One message that changes as the work moves on, so a job does not fill the chat with updates.
export class Status {
  private id: number | null = null;

  constructor(private readonly reply: Reply) {}

  async stage(stage: Stage): Promise<void> {
    await this.show(STAGES[stage]);
  }

  async show(text: string, options?: ReplyOptions): Promise<number | undefined> {
    if (this.id !== null && this.reply.edit) {
      try {
        await this.reply.edit(this.id, text, options);
        return this.id;
      } catch {
        // An edit can fail, for example when the message is too old. A new message still works.
      }
    }
    const sent = await this.reply(text, options);
    if (typeof sent === "number") this.id = sent;
    return typeof sent === "number" ? sent : undefined;
  }

  // Shows the final text in place of the status. Later messages are sent as new ones.
  async finish(text: string, options?: ReplyOptions): Promise<number | undefined> {
    const id = await this.show(text, options);
    this.id = null;
    return id;
  }
}
