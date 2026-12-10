"use client";

import { motion } from "motion/react";
import { cx } from "./cx";

// Fit score as a ring. The number carries the meaning, the ring only reinforces it.
export function FitRing({ score, size = 44 }: { score: number; size?: number }) {
  const stroke = size > 40 ? 4 : 3;
  const r = (size - stroke) / 2;
  const length = 2 * Math.PI * r;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--surface-2)"
          strokeWidth={stroke}
        />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--accent)"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={length}
          initial={{ strokeDashoffset: length }}
          animate={{ strokeDashoffset: length * (1 - score / 100) }}
          transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
        />
      </svg>
      <span
        className={cx(
          "num absolute inset-0 grid place-items-center font-semibold",
          size > 40 ? "text-small" : "text-caption",
        )}
        aria-label={`Fit ${String(score)} out of 100`}
      >
        {score}
      </span>
    </div>
  );
}
