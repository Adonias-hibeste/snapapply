"use client";

import { useState } from "react";
import { ACCENTS, FONT_PAIRS } from "@/lib/onboarding/options";

const FONT_NAMES: Record<(typeof FONT_PAIRS)[number], string> = {
  inter: "Clean",
  editorial: "Editorial",
  grotesk: "Bold",
  humanist: "Friendly",
  mono: "Technical",
};

/** Colour, font style and logo, for onboarding and Settings. Posts accent, font and logo. */
export function BrandFields({ accent, font }: { accent: string; font: string }) {
  const [colour, setColour] = useState(accent.toUpperCase());
  return (
    <div className="flex flex-col gap-5">
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1.5 text-small font-medium">Colour</legend>
        <input type="hidden" name="accent" value={colour} />
        <div className="flex flex-wrap items-center gap-2">
          {ACCENTS.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={c}
              aria-pressed={colour === c}
              className={`size-9 rounded-full border-2 ${colour === c ? "border-text" : "border-transparent"}`}
              style={{ background: c }}
              onClick={() => {
                setColour(c);
              }}
            />
          ))}
          <input
            type="color"
            aria-label="Another colour"
            value={colour}
            className="size-9 cursor-pointer rounded-full border border-border bg-transparent"
            onChange={(e) => {
              setColour(e.target.value.toUpperCase());
            }}
          />
        </div>
      </fieldset>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1.5 text-small font-medium">Font style</legend>
        <div className="flex flex-wrap gap-2">
          {FONT_PAIRS.map((f) => (
            <label
              key={f}
              className="cursor-pointer rounded-card border border-border px-3 py-1.5 text-small has-[:checked]:border-accent has-[:checked]:font-medium"
            >
              <input
                type="radio"
                name="font"
                value={f}
                defaultChecked={f === font}
                className="sr-only"
              />
              {FONT_NAMES[f]}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="flex flex-col gap-1.5">
        <span className="text-small font-medium">Logo</span>
        <input
          name="logo"
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="text-small"
        />
        <span className="text-caption text-muted">Optional. PNG, JPEG or WebP.</span>
      </label>
    </div>
  );
}
