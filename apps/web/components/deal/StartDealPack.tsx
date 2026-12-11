"use client";

import { Handshake } from "lucide-react";
import { useState, useTransition } from "react";
import { Button } from "@applyvue/ui/Button";
import { startDealPack } from "@/lib/deal/actions";

/** Starts the deal pack; the action opens it when done. */
export function StartDealPack({
  applicationId,
  label = "Start deal pack",
}: {
  applicationId: string;
  label?: string;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex flex-col gap-2">
      <Button
        variant="primary"
        icon={Handshake}
        disabled={pending}
        onClick={() => {
          start(async () => {
            const r = await startDealPack(applicationId);
            setError(r.error);
          });
        }}
      >
        {pending ? "Starting…" : label}
      </Button>
      {error && (
        <p role="alert" className="text-small text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
