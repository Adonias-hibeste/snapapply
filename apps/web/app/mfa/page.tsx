import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LogoMark } from "@applyvue/ui/Logo";
import { supabaseServer } from "@/lib/supabase/server";
import { CodeForm } from "./CodeForm";

export const metadata: Metadata = { title: "Two-factor code" };

export default async function MfaPage() {
  const supabase = await supabaseServer();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/sign-in");
  return (
    <main className="grid min-h-dvh place-items-center px-4">
      <div className="w-full max-w-sm text-center">
        <LogoMark size={44} className="mx-auto" />
        <h1 className="mt-5 text-title font-semibold tracking-[-0.02em]">Enter your code</h1>
        <p className="mt-1 text-small text-muted">
          Open your authenticator app and type the 6-digit code for Applyvue.
        </p>
        <CodeForm />
      </div>
    </main>
  );
}
