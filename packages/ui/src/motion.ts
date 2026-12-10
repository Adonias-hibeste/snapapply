import type { Variants } from "motion/react";

// Fades and lifts content in when a screen loads, one item after another.
export const rise: Variants = {
  hidden: { opacity: 0, y: 8 },
  show: (i: number = 0) => ({
    opacity: 1,
    y: 0,
    transition: {
      delay: Math.min(i, 10) * 0.035,
      duration: 0.35,
      ease: [0.22, 1, 0.36, 1] as const,
    },
  }),
};
