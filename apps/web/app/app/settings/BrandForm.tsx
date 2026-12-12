"use client";

import { BrandFields } from "@/components/brand/BrandFields";
import { saveBrandSettings } from "@/lib/settings/actions";
import { shrinkImage } from "@/lib/shrinkImage";
import { SettingsForm } from "./SettingsForm";

/** The look of proof pages and deal documents (M6 step 3; first set in onboarding). */
export function BrandForm({ accent, font }: { accent: string; font: string }) {
  return (
    <SettingsForm
      action={saveBrandSettings}
      prepare={async (form) => {
        // Big photos are scaled down in the browser first, to stay under the upload limit.
        const logo = form.get("logo");
        if (logo instanceof File && logo.size > 0) form.set("logo", await shrinkImage(logo));
        return form;
      }}
    >
      <BrandFields accent={accent} font={font} />
    </SettingsForm>
  );
}
