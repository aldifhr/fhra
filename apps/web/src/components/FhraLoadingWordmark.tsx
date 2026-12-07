// FILE: FhraLoadingWordmark.tsx
// Purpose: Render the Fhra wordmark as a clean lowercase lockup that inks in on mount and
//          brightens again after a rest: the app's loading face, at the route splash and
//          above the empty-landing question.
// Layer: Shared app loading presentation
// Depends on: React and the shared class helper. The boot face in index.html paints the
//             same lockup before this module can load.

import type { CSSProperties } from "react";
import { useEffect, useState } from "react";

import { cn } from "~/lib/utils";

/** The wordmark copy, shared with the boot face in index.html (see bootstrap.test.ts). */
export const FHRA_WORDMARK_TEXT = "fhra.";

/**
 * A fixed face, not the UI font: the boot face paints before the app's typography loads,
 * so both surfaces have to resolve to the same stack or the handoff reflows. The lockup is
 * Geist, so it falls back to the system UI sans when the webfont has not arrived yet.
 */
export const FHRA_WORDMARK_FONT_FAMILY = '"Geist", system-ui, sans-serif';
export const FHRA_WORDMARK_FONT_SIZE_PX = 60;
export const FHRA_WORDMARK_FONT_WEIGHT = 400;
export const FHRA_WORDMARK_LETTER_SPACING_EM = -0.02;
export const FHRA_WORDMARK_LINE_HEIGHT = 1;

const INK_IN_MS = 640;
const DIM_MS = 240;
/** How far the mark drops while it is re-inking, so it never vanishes from the face. */
const DIM_OPACITY = 0.4;
/** The settle curve the boot face in index.html uses: a quick rise with a soft landing. */
const INK_EASING = "cubic-bezier(0.16, 1, 0.3, 1)";

/**
 * One ink plus the rest before it brightens again. The mark is a resting signature, not a
 * spinner: it sits still for ~6s of every cycle.
 */
const REWRITE_AGAIN_MS = 6_500;

/**
 * The empty-landing splash takes a longer pause than the route splash: it is the resting
 * face of a chat that may sit untouched, so the loop should feel like a slow re-ink rather
 * than a refresh.
 */
export const FHRA_LANDING_REWRITE_MS = 9_000;

function prefersReducedMotion(): boolean {
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
}

// Animates through transitions rather than keyframes, so the wordmark inks itself in on
// any surface that mounts it — including tests, which never load index.html's boot styles.
export function FhraLoadingWordmark({
  className,
  rewriteAfterMs = REWRITE_AGAIN_MS,
  sizePx = FHRA_WORDMARK_FONT_SIZE_PX,
}: {
  className?: string;
  /** How long the finished mark rests before it re-inks. */
  rewriteAfterMs?: number;
  /** Optically sizes the lockup; the face and its tracking stay fixed. */
  sizePx?: number;
}) {
  const [inked, setInked] = useState(false);
  const [cycle, setCycle] = useState(0);
  const [still] = useState(prefersReducedMotion);

  useEffect(() => {
    if (still) {
      setInked(true);
      return;
    }
    // Dim without a transition, then brighten on the next frame: an erasing animation
    // would read as a spinner winding backwards.
    setInked(false);
    const frame = window.requestAnimationFrame(() => setInked(true));
    return () => window.cancelAnimationFrame(frame);
  }, [still, cycle]);

  useEffect(() => {
    if (still) return;
    const loop = window.setInterval(() => setCycle((value) => value + 1), rewriteAfterMs);
    return () => window.clearInterval(loop);
  }, [rewriteAfterMs, still]);

  // The first cycle starts from nothing (the face is painting); later ones only dim, so a
  // loading face is never blank.
  const opacity = inked ? 1 : cycle === 0 ? 0 : DIM_OPACITY;
  // Ink settling, the same gesture as the boot face: the lockup rises and sharpens as it
  // fades in. Em units keep the travel and blur proportional at the landing's smaller size.
  const transitionMs = inked ? INK_IN_MS : DIM_MS;
  const transitionEasing = inked ? INK_EASING : "ease-in";

  return (
    <span
      role="img"
      aria-label="Fhra"
      className={cn("inline-block w-auto select-none whitespace-nowrap", className)}
      style={
        {
          fontFamily: FHRA_WORDMARK_FONT_FAMILY,
          fontSize: `${sizePx}px`,
          fontWeight: FHRA_WORDMARK_FONT_WEIGHT,
          letterSpacing: `${FHRA_WORDMARK_LETTER_SPACING_EM}em`,
          lineHeight: FHRA_WORDMARK_LINE_HEIGHT,
          // Padding keeps the tracking's negative side bearing inside the box.
          paddingInlineEnd: "0.02em",
          opacity,
          transform: inked ? "none" : "translateY(0.1em)",
          filter: inked ? "blur(0)" : "blur(0.1em)",
          transition: `opacity ${transitionMs}ms ${transitionEasing}, transform ${transitionMs}ms ${transitionEasing}, filter ${transitionMs}ms ${transitionEasing}`,
        } satisfies CSSProperties
      }
    >
      {FHRA_WORDMARK_TEXT}
    </span>
  );
}
