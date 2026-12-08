// FILE: motion.tsx
// Purpose: Shared framer-motion setup for the web app: one MotionConfig that honors the
//          user's reduced-motion preference and reuses the CSS disclosure timing.
// Layer: Web UI motion primitive
// Exports: MotionProvider, MOTION_TRANSITION

import { MotionConfig, type Transition } from "framer-motion";
import type { ReactNode } from "react";

/**
 * Same 220ms ease-out curve as the CSS disclosures in disclosureMotion.ts, so
 * JS-driven motion (shared layout transitions) matches the rest of the app.
 */
export const MOTION_TRANSITION = {
  duration: 0.22,
  ease: [0, 0, 0.58, 1],
} satisfies Transition;

/** App-wide motion configuration; wrap the root once. */
export function MotionProvider({ children }: { children: ReactNode }) {
  return (
    <MotionConfig reducedMotion="user" transition={MOTION_TRANSITION}>
      {children}
    </MotionConfig>
  );
}
