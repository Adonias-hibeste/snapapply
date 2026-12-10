import type { Metadata } from "next";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { CHECK_BELOW, editsFrom, storedExtraction } from "@applyvue/core/capture";
import { requireUser } from "@/lib/auth/session";
import { Review, type ReviewJob } from "./Review";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const metadata: Metadata = { title: "Check the job" };

export default async function CapturePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const { supabase } = await requireUser();
  // Another workspace's job looks exactly like a missing one.
  const { data: job } = await supabase
    .from("jobs")
    .select("id, capture_status, capture_error, extraction, applications(id)")
    .eq("id", id)
    .maybeSingle();
  if (!job?.capture_status) notFound();
  const saved = job.applications[0]?.id;
  if (saved) redirect(`/app/applications/${saved}`);

  const extraction = storedExtraction(job.extraction);
  const low = (c: number) => c < CHECK_BELOW;
  const review: ReviewJob = {
    id: job.id,
    status: job.capture_status,
    error: job.capture_error,
    edits: extraction ? editsFrom(extraction) : null,
    // Fields the model was unsure of, so the form asks the user to look at them.
    unsure: extraction
      ? [
          ...(low(extraction.role.confidence) ? ["role"] : []),
          ...(low(extraction.company.confidence) ? ["company"] : []),
          ...(low(extraction.contact_name.confidence) && extraction.contact_name.value
            ? ["contact"]
            : []),
          ...(low(extraction.contact_email.confidence) && extraction.contact_email.value
            ? ["email"]
            : []),
          ...(low(extraction.deadline.confidence) && extraction.deadline.value ? ["deadline"] : []),
          ...(low(extraction.channel_confidence) ? ["channel"] : []),
        ]
      : [],
    unreadable: extraction?.unreadable ?? [],
    notAJob: extraction?.input_kind === "other",
  };

  return (
    <div className="flex max-w-2xl flex-col gap-5">
      <Link
        href="/app"
        className="inline-flex w-fit items-center gap-1.5 text-small text-muted hover:text-text"
      >
        <ArrowLeft size={16} strokeWidth={1.75} aria-hidden />
        Tracker
      </Link>
      <h1 className="text-title font-semibold lg:text-display">Check the job</h1>
      <Review job={review} />
    </div>
  );
}
