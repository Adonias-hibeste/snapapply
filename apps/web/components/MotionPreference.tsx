"use client";

import { MotionConfig } from "motion/react";
import type { ReactNode } from "react";

/** Every animation follows the visitor's "reduce motion" setting (M7 step 2). */
export function MotionPreference({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
