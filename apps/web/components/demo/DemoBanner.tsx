import { leaveDemo } from "@/lib/demo/leave";

/** Shown on every app page in the demo account (D88). */
export function DemoBanner() {
  return (
    <div
      role="note"
      className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-card border border-accent/40 bg-accent/10 px-4 py-3 text-small"
    >
      <p>
        <strong>You are in the demo.</strong> Everything here is made up and shared with other
        visitors. It resets every hour; AI uses a free stand-in and nothing is emailed.
      </p>
      <form action={leaveDemo}>
        <button
          type="submit"
          className="inline-flex h-8 items-center rounded-card bg-accent px-3 font-medium text-accent-fg hover:brightness-110"
        >
          Start free with your own account
        </button>
      </form>
    </div>
  );
}

/** The line on a proof or deal page from the demo, so nobody takes it for a real offer. */
export function DemoLinkNote() {
  return (
    <div role="note" className="bg-accent/10 px-4 py-2 text-center text-small">
      Demo page from Applyvue. The people, prices and documents are made up.{" "}
      <a href="/" className="underline underline-offset-2 hover:decoration-2">
        What is Applyvue?
      </a>
    </div>
  );
}
