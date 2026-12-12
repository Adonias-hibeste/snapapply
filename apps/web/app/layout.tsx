import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { cookies } from "next/headers";
import "./globals.css";
import { MotionPreference } from "@/components/MotionPreference";

export const metadata: Metadata = {
  title: { default: "Applyvue", template: "%s · Applyvue" },
  description: "Sounds like you. Backed by your proof.",
  icons: { icon: "/favicon.svg" },
};

export const viewport: Viewport = { themeColor: "#0e0f11", colorScheme: "dark light" };

export default async function RootLayout({ children }: { children: ReactNode }) {
  // The theme choice lives in a cookie so the first paint already has the right colours.
  const theme = (await cookies()).get("theme")?.value;
  return (
    <html lang="en" {...(theme === "light" || theme === "dark" ? { "data-theme": theme } : {})}>
      <body>
        <MotionPreference>{children}</MotionPreference>
      </body>
    </html>
  );
}
