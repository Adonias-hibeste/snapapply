import "server-only";
import { storedExtraction } from "@applyvue/core/capture";
import { docSchema, docToText } from "@applyvue/core/documents";
import { insights, type InsightRow, type Insights } from "@applyvue/core/insights";
import { DraftContent, parseRecord } from "@applyvue/core/records";
import type { supabaseServer } from "../supabase/server";
import { channelLabel } from "../stages";

type Db = Awaited<ReturnType<typeof supabaseServer>>;

const REPLIED = new Set(["replied", "interview", "won"]);
const words = (text: string) => text.split(/\s+/).filter(Boolean).length;

/** Every sent application, as the rows insights are counted from (at most 2000, newest first). */
export async function getInsights(db: Db): Promise<Insights> {
  const { data, error } = await db
    .from("applications")
    .select(
      `stage, sent_at,
       job:jobs!inner(title, extraction, budget_type, budget_min_minor, budget_max_minor, budget_currency),
       stage_events(to_stage, at),
       drafts(version, kind, channel, content),
       documents(content)`,
    )
    .not("sent_at", "is", null)
    .eq("documents.kind", "proposal")
    .order("sent_at", { ascending: false })
    .limit(2000);
  if (error) throw new Error(`insights: ${error.code}`);

  const rows: InsightRow[] = data.map((a) => {
    const drafts = [...a.drafts].sort((x, y) => y.version - x.version);
    const message = drafts.find((d) => d.kind !== "followup");
    // Only the proposal is read; there is one per application.
    const doc = a.documents[0];
    const edited = doc ? docSchema.safeParse(doc.content) : null;
    // The text as sent: the edited proposal, else the newest AI draft.
    const text = edited?.success
      ? docToText(edited.data)
      : message
        ? parseRecord(DraftContent, message.content).body
        : "";
    const events = [...a.stage_events].sort((x, y) => x.at.localeCompare(y.at));
    const minor = (v: number | null) => (v === null ? null : v / 100);
    return {
      sentAt: a.sent_at,
      reached: [...new Set([...events.map((e) => e.to_stage as string), a.stage])],
      repliedAt: events.find((e) => REPLIED.has(e.to_stage))?.at ?? null,
      title: a.job.title,
      channel:
        message?.channel ??
        drafts[0]?.channel ??
        storedExtraction(a.job.extraction)?.channel ??
        "general",
      budget: {
        type: a.job.budget_type,
        min: minor(a.job.budget_min_minor),
        max: minor(a.job.budget_max_minor),
        currency: a.job.budget_currency,
      },
      words: text ? words(text) : null,
    };
  });
  return insights(rows, channelLabel);
}
