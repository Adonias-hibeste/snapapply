"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Banknote, CheckCircle2 } from "lucide-react";
import { Button } from "@applyvue/ui/Button";
import type { DealSendInfo } from "@/lib/deal/data";
import { markDepositReceived } from "@/lib/deal/share";
import { longDate } from "@/lib/format";

/** The deposit of the agreed version: mark it received when it arrives, undo a mistake. */
export function DealDeposit({
  applicationId,
  send,
}: {
  applicationId: string;
  send: DealSendInfo;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!send.depositDue && !send.depositReceivedAt) return null;

  const mark = (received: boolean) => {
    setError(null);
    start(async () => {
      const r = await markDepositReceived(applicationId, send.id, received);
      if (r.ok) router.refresh();
      else setError(r.error);
    });
  };

  return (
    <div className="flex flex-col gap-2 border-t border-border pt-3">
      {send.depositReceivedAt ? (
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <CheckCircle2 size={14} className="text-success" aria-hidden />
          <span>
            Deposit{send.depositDue ? ` of ${send.depositDue}` : ""} received on{" "}
            {longDate(send.depositReceivedAt)}. The client sees this on their page.
          </span>
          <button
            type="button"
            className="text-caption text-muted hover:text-text"
            disabled={pending}
            onClick={() => {
              mark(false);
            }}
          >
            Undo
          </button>
        </p>
      ) : (
        <>
          <p className="text-muted">
            Version {String(send.n)} is agreed. The client sees {send.depositDue} due now, with how
            to pay from Prices and payments.
          </p>
          <Button
            icon={Banknote}
            className="self-start"
            disabled={pending}
            onClick={() => {
              mark(true);
            }}
          >
            {pending ? "Saving…" : "Mark deposit received"}
          </Button>
        </>
      )}
      {error && (
        <p role="alert" className="text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
