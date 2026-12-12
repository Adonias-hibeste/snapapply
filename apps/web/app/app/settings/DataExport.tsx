"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@applyvue/ui/Button";
import { requestExport } from "@/lib/data/actions";

export interface ExportInfo {
  id: string;
  status: "pending" | "making" | "ready" | "failed" | "expired";
  sizeBytes: number | null;
  expiresAt: string | null;
  error: string | null;
}

const mb = (n: number) => (n < 1024 * 1024 ? "under 1 MB" : `${(n / 1024 / 1024).toFixed(1)} MB`);
const day = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long" });

/** Export my data: ask, wait (the page refreshes itself), download (M6 step 4). */
export function DataExport({ latest }: { latest: ExportInfo | null }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const working = latest?.status === "pending" || latest?.status === "making";

  // While the worker builds it, look again every few seconds.
  useEffect(() => {
    if (!working) return;
    const t = window.setInterval(() => {
      router.refresh();
    }, 4000);
    return () => {
      window.clearInterval(t);
    };
  }, [working, router]);

  const ready =
    latest?.status === "ready" &&
    latest.expiresAt !== null &&
    new Date(latest.expiresAt) > new Date();

  return (
    <div className="flex flex-col gap-3 text-small">
      <p className="text-muted">
        A zip of everything in your workspace: applications, drafts, deals, your library, uploaded
        files and signed PDFs, as JSON and the original files.
      </p>
      {working && <p role="status">Making your export. This page updates when it's ready.</p>}
      {ready && latest.expiresAt && (
        <p>
          Your export is ready ({mb(latest.sizeBytes ?? 0)}).{" "}
          <a
            href={`/app/settings/export/${latest.id}`}
            className="font-medium text-accent underline underline-offset-2 hover:decoration-2"
          >
            Download
          </a>{" "}
          <span className="text-muted">until {day(latest.expiresAt)}.</span>
        </p>
      )}
      {latest?.status === "failed" && (
        <p role="alert" className="text-danger">
          {latest.error ?? "The export could not be made. Try again."}
        </p>
      )}
      <div>
        <Button
          disabled={pending || working}
          onClick={() => {
            setError(null);
            start(async () => {
              const r = await requestExport();
              if (!r.ok) setError(r.error);
              else router.refresh();
            });
          }}
        >
          {ready ? "Make a new export" : "Export my data"}
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
