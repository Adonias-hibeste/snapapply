import Link from "next/link";

/** Shown after a plan limit stops something: leads to the plan card in Settings. */
export function PlansLink() {
  return (
    <Link href="/app/settings#plan" className="font-medium text-accent hover:underline">
      See plans
    </Link>
  );
}
