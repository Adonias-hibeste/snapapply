import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Applyvue", template: "%s · Applyvue" },
  description: "Sounds like you. Backed by your proof.",
  icons: { icon: "/favicon.svg" },
};

export const viewport: Viewport = { themeColor: "#0e0f11", colorScheme: "dark light" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
