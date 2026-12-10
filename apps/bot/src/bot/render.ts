import type { Channel, JobExtraction } from "@applyvue/core/pipeline/schema";

export const CHANNEL_LABELS: Record<Channel, string> = {
  linkedin_note: "LinkedIn connection note",
  linkedin_message: "LinkedIn message",
  email: "Email application",
  upwork: "Upwork proposal",
  chat: "Telegram / WhatsApp chat",
  form: "Application form",
};

const MAX_ITEMS = 10;
const MAX_ITEM_LENGTH = 200;
const MAX_MESSAGE = 4000;

export function escapeHtml(text: string): string {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

const clip = (text: string): string =>
  text.length > MAX_ITEM_LENGTH ? `${text.slice(0, MAX_ITEM_LENGTH - 1)}…` : text;

const value = (text: string | null): string => (text ? escapeHtml(clip(text)) : "<i>not shown</i>");

function list(title: string, items: string[], numbered = false): string[] {
  if (items.length === 0) return [];
  const shown = items
    .slice(0, MAX_ITEMS)
    .map((item, i) => `${numbered ? `${i + 1}.` : "•"} ${escapeHtml(clip(item))}`);
  if (items.length > MAX_ITEMS) shown.push(`…and ${items.length - MAX_ITEMS} more`);
  return ["", `<b>${title}</b>`, ...shown];
}

export function renderUnderstood(job: JobExtraction): string {
  const email = job.contact_email.value;
  const lines = [
    "<b>Understood</b>",
    `Role: ${value(job.role.value)}`,
    `Company: ${value(job.company.value)}`,
    `Contact: ${value(job.contact_name.value)}`,
    `Email: ${email ? `<code>${escapeHtml(email)}</code>` : "<i>not shown</i>"}`,
    ...(job.contact_phone.value
      ? [`Phone: <code>${escapeHtml(job.contact_phone.value)}</code>`]
      : []),
    `Apply via: ${CHANNEL_LABELS[job.channel]}`,
    `Deadline: ${value(job.deadline.value)}`,
  ];
  if (job.source_url.value) lines.push(`Link: ${value(job.source_url.value)}`);
  if (job.codes.length > 0) {
    lines.push("", "<b>Codes</b>");
    for (const code of job.codes) {
      lines.push(`<code>${escapeHtml(code.value)}</code> ${escapeHtml(clip(code.instruction))}`);
    }
  }
  if (job.first_line_instruction) {
    lines.push("", "<b>First line rule</b>", escapeHtml(clip(job.first_line_instruction)));
  }
  lines.push(
    ...list("They ask you to include", job.asks),
    ...list("Requirements", job.requirements),
    ...list("Screening questions", job.screening_questions, true),
    ...list("Form fields", job.form_fields),
    ...list("Hard to read", job.unreadable),
  );

  let message = "";
  for (const line of lines) {
    if (message.length + line.length + 1 > MAX_MESSAGE) return `${message}\n…`;
    message += message ? `\n${line}` : line;
  }
  return message;
}

export function renderGeneral(job: JobExtraction): string {
  const about = [job.role.value, job.company.value].filter(Boolean).join(" at ");
  const lines = [
    "<b>Understood</b>",
    `Message for: ${value(job.contact_name.value)}`,
    ...(about ? [`About them: ${escapeHtml(clip(about))}`] : []),
    `Where: ${CHANNEL_LABELS[job.channel]}`,
    ...(job.context ? ["", "<b>What I see</b>", escapeHtml(clip(job.context))] : []),
    ...list("Hard to read", job.unreadable),
  ];
  return lines.join("\n").slice(0, MAX_MESSAGE);
}
