"use client";

import { saveProfile } from "@/lib/settings/actions";
import { CURRENCIES } from "@/lib/onboarding/options";
import { SettingsForm } from "./SettingsForm";

const input =
  "h-10 w-full rounded-card border border-border bg-surface px-3 text-body outline-none transition-colors placeholder:text-muted focus:border-accent";

/** Name, what you do, rate and time zone (M6 step 3; first set in onboarding). */
export function ProfileForm(props: {
  name: string;
  headline: string;
  rate: string;
  currency: string;
  timezone: string;
  /** Built on the server, so the list matches between server and browser. */
  zones: string[];
}) {
  const { zones } = props;
  return (
    <SettingsForm action={saveProfile}>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5">
          <span className="text-small font-medium">Name</span>
          <input name="name" defaultValue={props.name} maxLength={80} className={input} />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-small font-medium">What you do</span>
          <input
            name="headline"
            defaultValue={props.headline}
            maxLength={160}
            placeholder="Flutter developer"
            className={input}
          />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-small font-medium">Hourly rate</span>
          <span className="flex gap-2">
            <input
              name="rate"
              type="number"
              min={0}
              step="0.01"
              defaultValue={props.rate}
              placeholder="Optional"
              className={input}
            />
            <select
              name="currency"
              defaultValue={props.currency}
              aria-label="Currency"
              className={`${input} w-28`}
            >
              {CURRENCIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </span>
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-small font-medium">Time zone</span>
          <select name="timezone" defaultValue={props.timezone} className={input}>
            {zones.map((z) => (
              <option key={z} value={z}>
                {z.replaceAll("_", " ")}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="text-caption text-muted">
        Your name and what you do are facts drafts can use; skills and the rest are in the Library.
      </p>
    </SettingsForm>
  );
}
