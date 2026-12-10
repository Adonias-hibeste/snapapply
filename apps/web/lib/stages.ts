import type { Database } from "@applyvue/db/v1/database.types";

export type Stage = Database["public"]["Enums"]["application_stage"];

export const STAGES: readonly Stage[] = [
  "drafted",
  "sent",
  "viewed",
  "replied",
  "interview",
  "won",
  "lost",
];

export const STAGE_LABELS: Record<Stage, string> = {
  drafted: "Drafted",
  sent: "Sent",
  viewed: "Viewed",
  replied: "Replied",
  interview: "Interview",
  won: "Won",
  lost: "Lost",
};

// Colour only reinforces the label, never replaces it.
export const STAGE_TONES: Record<Stage, string> = {
  drafted: "text-muted",
  sent: "text-info",
  viewed: "text-info",
  replied: "text-info",
  interview: "text-accent",
  won: "text-success",
  lost: "text-danger",
};

export const LOST_REASONS = {
  no_reply: "No reply",
  rejected: "Rejected",
  withdrew: "I withdrew",
  other: "Other",
} as const;
export type LostReason = keyof typeof LOST_REASONS;

export const lostReasonLabel = (reason: string | null) =>
  reason && reason in LOST_REASONS ? LOST_REASONS[reason as LostReason] : (reason ?? "Lost");

export const CHANNELS: Record<string, string> = {
  linkedin_note: "LinkedIn note",
  linkedin_message: "LinkedIn",
  email: "Email",
  upwork: "Upwork",
  chat: "Chat",
  form: "Form",
  general: "Message",
};

export const channelLabel = (channel: string) => CHANNELS[channel] ?? channel;
