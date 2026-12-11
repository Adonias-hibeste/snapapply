"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { SaveResult } from "@/lib/deal/actions";

export type SaveStatus = "saved" | "unsaved" | "saving" | "retrying" | "failed" | "conflict";

const SAVE_AFTER_MS = 800;
const RETRY_MS = 4000;
const MAX_RETRY_MS = 60_000;

/**
 * Saves a while after the last change, one save at a time, naming the version it started from
 * so another tab's newer save is never overwritten. The same rules as the proposal editor.
 */
export function useAutosave(
  initialVersion: number,
  save: (baseVersion: number) => Promise<SaveResult>,
  onSaved?: () => void,
) {
  const [status, setStatus] = useState<SaveStatus>("saved");
  const version = useRef(initialVersion);
  const dirty = useRef(false);
  const isDirty = () => dirty.current;
  const busy = useRef(false);
  const conflict = useRef(false);
  const failures = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const saveRef = useRef(save);
  saveRef.current = save;
  const savedRef = useRef(onSaved);
  savedRef.current = onSaved;

  const run = useCallback(async (): Promise<void> => {
    clearTimeout(timer.current);
    if (busy.current || conflict.current || !dirty.current) return;
    busy.current = true;
    dirty.current = false;
    setStatus("saving");
    const result = await saveRef.current(version.current);
    busy.current = false;
    if (result.ok) {
      failures.current = 0;
      version.current = result.version;
      savedRef.current?.();
      // Typing during the save: save again. (A function, so TypeScript doesn't assume the
      // value stayed what it was before the await.)
      if (isDirty()) return run();
      setStatus("saved");
      return;
    }
    if (result.conflict) {
      conflict.current = true;
      setStatus("conflict");
      return;
    }
    dirty.current = true;
    if (result.retry) {
      setStatus("retrying");
      const wait = Math.min(RETRY_MS * 2 ** failures.current, MAX_RETRY_MS);
      failures.current += 1;
      timer.current = setTimeout(() => void run(), wait);
    } else {
      setStatus("failed");
    }
  }, []);

  const changed = useCallback(() => {
    if (conflict.current) return;
    dirty.current = true;
    setStatus((s) => (s === "saving" ? s : "unsaved"));
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void run(), SAVE_AFTER_MS);
  }, [run]);

  /** After a restore elsewhere: start again from this version. */
  const reset = useCallback((next: number) => {
    clearTimeout(timer.current);
    version.current = next;
    dirty.current = false;
    setStatus("saved");
  }, []);

  useEffect(() => {
    const hidden = () => {
      if (document.visibilityState === "hidden") void run();
    };
    const leaving = (e: BeforeUnloadEvent) => {
      if (dirty.current || busy.current) e.preventDefault();
    };
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("beforeunload", leaving);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("beforeunload", leaving);
      void run();
    };
  }, [run]);

  return { status, changed, flush: run, reset, version };
}

export function statusText(s: SaveStatus): string {
  return {
    saved: "Saved",
    unsaved: "Not saved yet",
    saving: "Saving…",
    retrying: "Couldn't save. Retrying",
    failed: "Couldn't save",
    conflict: "Changed elsewhere. Reload",
  }[s];
}
