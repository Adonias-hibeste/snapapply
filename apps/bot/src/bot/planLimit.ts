import { resetDay } from "@applyvue/core/plans";

/** The bot's answer when a monthly plan limit is used up (M6). */
export const USED_UP = (what: string, now = new Date()): string =>
  `You've used this month's ${what}. They start again on ${resetDay(now)}. Your plan is in Settings on the web app.`;
