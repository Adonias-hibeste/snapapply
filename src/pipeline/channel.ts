import type { Channel } from "./schema.js";

const PATTERNS: [Channel, RegExp][] = [
  ["linkedin_note", /\b(connection( request)?( note)?|connect note|linkedin note)\b/i],
  ["email", /\be-?mail\b/i],
  ["upwork", /\bupwork\b/i],
  ["form", /\b(application )?form\b/i],
  ["chat", /\b(telegram|whatsapp|chat)\b/i],
  ["linkedin_message", /\b(linkedin|inmail|dm)\b/i],
];

const SHORT_NOTE = 30;

export function channelFromNote(note: string | undefined): Channel | null {
  if (!note) return null;
  const text = note.trim();
  // A long note like "they're an email marketing company" is context, not an override.
  const explicit = /\b(as|via|use|send|make it|channel:?)\b/i.test(text);
  if (text.length > SHORT_NOTE && !explicit) return null;
  return PATTERNS.find(([, pattern]) => pattern.test(text))?.[0] ?? null;
}
