"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { setDealLinkExpiry } from "@/lib/deal/share";
import { longDate } from "@/lib/format";

const day = (d: Date) =>
  `${String(d.getFullYear())}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/**
 * The deal link's end date: after it the client page stops working and, if the client hadn't
 * agreed, you get a notice (M5 step 12). A new date in the future opens it again.
 */
export function DealLinkExpiry({
  applicationId,
  expiresAt,
}: {
  applicationId: string;
  expiresAt: string | null;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [date, setDate] = useState(expiresAt ? day(new Date(expiresAt)) : "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const expired = expiresAt !== null && new Date(expiresAt).getTime() <= Date.now();
  const today = new Date();
  const max = new Date(today.getTime() + 364 * 86_400_000);

  const save = (value: string | null) => {
    setError(null);
    start(async () => {
      const r = await setDealLinkExpiry(applicationId, value, new Date().getTimezoneOffset());
      if (!r.ok) {
        setError(r.error);
        return;
      }
      setEditing(false);
      router.refresh();
    });
  };

  if (!editing) {
    return (
      <p className={expired ? "text-danger" : "text-muted"}>
        {expiresAt === null
          ? "The link has no end date."
          : expired
            ? `The link expired on ${longDate(expiresAt)}; the client can't open it.`
            : `The link works until ${longDate(expiresAt)}.`}{" "}
        <button
          type="button"
          className="text-accent hover:underline"
          onClick={() => {
            setEditing(true);
          }}
        >
          {expiresAt === null ? "Set an end date" : "Change"}
        </button>
      </p>
    );
  }
  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (date) save(date);
      }}
    >
      <label className="flex items-center gap-2">
        Works until
        <input
          type="date"
          value={date}
          min={day(today)}
          max={day(max)}
          disabled={pending}
          onChange={(e) => {
            setDate(e.target.value);
          }}
          className="h-8 rounded-input border border-border bg-surface px-1.5"
        />
      </label>
      <button
        type="submit"
        className="font-medium text-accent hover:underline"
        disabled={pending || !date}
      >
        Save
      </button>
      {expiresAt !== null && (
        <button
          type="button"
          className="text-muted hover:text-text"
          disabled={pending}
          onClick={() => {
            save(null);
          }}
        >
          No end date
        </button>
      )}
      <button
        type="button"
        className="text-muted hover:text-text"
        disabled={pending}
        onClick={() => {
          setEditing(false);
        }}
      >
        Cancel
      </button>
      {error && (
        <p role="alert" className="w-full text-danger">
          {error}
        </p>
      )}
    </form>
  );
}
