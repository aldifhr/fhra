// FILE: FhraLoadingWordmark.tsx
// Purpose: Draw the Fhra wordmark with a pen, stroke by stroke, and write it again slowly:
//          the app's loading face, at the route splash and above the empty-landing question.
// Layer: Shared app loading presentation
// Depends on: React and the shared class helper. The boot face in index.html draws the same
//             wordmark before this module can load.

import type { CSSProperties } from "react";
import { useEffect, useState } from "react";

import { cn } from "~/lib/utils";

// A handwritten "fhra." in the app's own hand: single-storey a, an f with a descender, and a
// slanted body. One path per pen stroke, on a 180x80 box with the baseline at y=64.
export const FHRA_LOADING_WORDMARK_PATHS = [
  // f: descender, stem, and the hook over the top.
  "M24 72 C28.5 69 30 65.5 30 60 C30 42 28 22 34 15 C38 11 43 15 41 20",
  // f: crossbar.
  "M25 37 H39",
  // h: stem.
  "M58 14 C57.6 30 56.4 48 56 64",
  // h: shoulder and leg.
  "M56.5 44 C56 33 69 33 72 44 C74 50 74 57 74.5 64",
  // r: stem.
  "M90 36 C89.8 45 89.4 55 89.5 64",
  // r: arm.
  "M89.5 47 C91 39.5 97 36.5 103 40",
  // a: bowl.
  "M139.3 42.5 C135.5 34 125.5 34 121.5 43.5 C117.5 54 124 64 131.5 63.5 C135 63 137.5 61 139.5 58",
  // a: stem.
  "M140 36 C139.7 46 139.4 55 139.5 64",
] as const;

/** The full stop: the one filled mark, so it is drawn separately from the strokes. */
export const FHRA_LOADING_FULL_STOP =
  "M151.5 59.2 C152.8 59.2 153.9 60.3 153.9 61.6 C153.9 62.9 152.8 64 151.5 64 C150.2 64 149.1 62.9 149.1 61.6 C149.1 60.3 150.2 59.2 151.5 59.2 Z";

// Keep the strokes in step with `.app-boot-splash__wordmark` in index.html: the boot face
// draws the same wordmark once, before this module can load.
const STROKE_MS = 620;
const STROKE_STAGGER_MS = 40;
const FULL_STOP_MS = 320;
const FULL_STOP_DELAY_MS = 820;
const STROKE_WIDTH = 3.2;

/**
 * One write plus the rest before it writes again. The mark is a resting signature, not a
 * spinner: the ink sits still for ~5.5s of every cycle.
 */
const WRITE_AGAIN_MS = 6_500;

function prefersReducedMotion(): boolean {
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
}

const STROKE_TRANSITION = (index: number) =>
  `stroke-dashoffset ${STROKE_MS}ms ease-in-out ${index * STROKE_STAGGER_MS}ms`;

// Animates through transitions rather than keyframes, so the wordmark draws itself on any
// surface that mounts it — including tests, which never load index.html's boot styles.
export function FhraLoadingWordmark({ className }: { className?: string }) {
  const [drawn, setDrawn] = useState(false);
  const [cycle, setCycle] = useState(0);
  const [still] = useState(prefersReducedMotion);

  useEffect(() => {
    if (still) {
      setDrawn(true);
      return;
    }
    // Snap the strokes back to their start without a transition, then draw them again on
    // the next frame: an erasing animation would read as a spinner winding backwards.
    setDrawn(false);
    const frame = window.requestAnimationFrame(() => setDrawn(true));
    return () => window.cancelAnimationFrame(frame);
  }, [still, cycle]);

  useEffect(() => {
    if (still) return;
    const loop = window.setInterval(() => setCycle((value) => value + 1), WRITE_AGAIN_MS);
    return () => window.clearInterval(loop);
  }, [still]);

  return (
    <svg
      viewBox="0 0 180 80"
      fill="none"
      role="img"
      aria-label="Fhra"
      overflow="visible"
      className={cn("h-14 w-auto", className)}
    >
      {FHRA_LOADING_WORDMARK_PATHS.map((path, index) => (
        <path
          key={path}
          d={path}
          pathLength={1}
          stroke="currentColor"
          strokeWidth={STROKE_WIDTH}
          strokeLinecap="round"
          strokeLinejoin="round"
          style={
            {
              strokeDasharray: 1,
              strokeDashoffset: drawn ? 0 : 1,
              transition: drawn ? STROKE_TRANSITION(index) : "none",
            } satisfies CSSProperties
          }
        />
      ))}
      <path
        d={FHRA_LOADING_FULL_STOP}
        fill="currentColor"
        style={
          {
            opacity: drawn ? 1 : 0,
            transition: drawn
              ? `opacity ${FULL_STOP_MS}ms ease-out ${FULL_STOP_DELAY_MS}ms`
              : "none",
          } satisfies CSSProperties
        }
      />
    </svg>
  );
}
