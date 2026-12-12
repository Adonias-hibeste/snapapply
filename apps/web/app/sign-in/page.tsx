import type { Metadata } from "next";
import { LogoMark } from "@applyvue/ui/Logo";
import { googleEnabled } from "@/lib/auth/providers";
import { SignInForm } from "./SignInForm";

export const metadata: Metadata = { title: "Sign in" };

const ERRORS: Record<string, string> = {
  link: "That sign-in link has expired or was already used. Ask for a new one.",
  google: "Google sign-in didn't start. Try again, or use your email.",
};

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string; deleted?: string }>;
}) {
  const [{ error, next, deleted }, google] = await Promise.all([searchParams, googleEnabled()]);
  return (
    <main className="grid min-h-dvh place-items-center px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="text-center">
          <LogoMark size={44} className="mx-auto" />
          <h1 className="mt-5 text-title font-semibold tracking-[-0.02em]">Sign in to Applyvue</h1>
          <p className="mt-1 text-small text-muted">Sounds like you. Backed by your proof.</p>
        </div>
        {deleted === "1" && (
          <p role="status" className="mt-6 rounded-card border border-border p-3 text-small">
            Your account and everything in it were deleted. Thank you for trying Applyvue.
          </p>
        )}
        <SignInForm
          next={next ?? "/app"}
          google={google}
          error={error ? (ERRORS[error] ?? null) : null}
        />
        <p className="mt-6 text-center text-caption text-muted">
          New here? The same link creates your account, and you agree to the{" "}
          <a href="/terms" className="underline hover:text-text">
            terms
          </a>
          . See how we handle your data in our{" "}
          <a href="/privacy" className="underline hover:text-text">
            privacy policy
          </a>
          .
        </p>
      </div>
    </main>
  );
}
