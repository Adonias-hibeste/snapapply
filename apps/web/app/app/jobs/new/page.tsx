import type { Metadata } from "next";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { NewJob } from "./NewJob";

export const metadata: Metadata = { title: "New job" };

export default function NewJobPage() {
  return (
    <div className="flex max-w-2xl flex-col gap-5">
      <Link
        href="/app"
        className="inline-flex w-fit items-center gap-1.5 text-small text-muted hover:text-text"
      >
        <ArrowLeft size={16} strokeWidth={1.75} aria-hidden />
        Tracker
      </Link>
      <div>
        <h1 className="text-title font-semibold lg:text-display">New job</h1>
        <p className="text-small text-muted">
          Paste the post, give its link or add screenshots. You check what was read before it goes
          in the tracker.
        </p>
      </div>
      <NewJob />
    </div>
  );
}
