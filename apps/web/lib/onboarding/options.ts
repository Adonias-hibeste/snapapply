export const CURRENCIES = ["USD", "EUR", "GBP", "ETB", "INR", "CAD", "AUD", "AED", "KES", "NGN"];
export const FONT_PAIRS = ["inter", "editorial", "grotesk", "humanist", "mono"] as const;
export const ACCENTS = ["#F5A524", "#2A9D8F", "#3B82F6", "#8B5CF6", "#E5484D", "#111827"];

/** True for a time zone name the runtime knows, like "Africa/Addis_Ababa". */
export const validTimezone = (tz: string): boolean => {
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};
