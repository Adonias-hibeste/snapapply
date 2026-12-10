"use client";

import { useOptimistic, useTransition } from "react";
import { useToast } from "@applyvue/ui/toast";
import { setStage } from "@/lib/app/actions";
import { STAGE_LABELS, type LostReason, type Stage } from "@/lib/stages";

interface Staged {
  id: string;
  stage: Stage;
  lostReason: string | null;
}

// Moves a card at once, saves in the background, and puts it back if saving fails.
export function useStageChange<T extends Staged>(items: T[]) {
  const toast = useToast();
  const [pending, start] = useTransition();
  const [optimistic, apply] = useOptimistic(items, (list: T[], change: Staged) =>
    list.map((item) =>
      item.id === change.id
        ? { ...item, stage: change.stage, lostReason: change.lostReason }
        : item,
    ),
  );
  const change = (id: string, stage: Stage, lostReason?: LostReason) => {
    start(async () => {
      apply({ id, stage, lostReason: lostReason ?? null });
      const result = await setStage(id, stage, lostReason);
      toast(result.ok ? `Moved to ${STAGE_LABELS[stage]}` : result.error);
    });
  };
  return { items: optimistic, change, pending };
}
