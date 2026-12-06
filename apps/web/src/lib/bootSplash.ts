// FILE: bootSplash.ts
// Purpose: Hands the startup wordmark that index.html paints before the bundle parses over
//          to the app: it survives React's first commit, a route splash adopts it, and it
//          fades out once that route — or the first route — has something to show.
// Layer: Web boot presentation
// Exports: claimBootSplash, scheduleBootSplashRelease, releaseBootSplash,
//          releaseBootSplashIfUnclaimed, resetBootSplashForTests
//
// React's first commit only paints the shell: the route splash of the landing route loads a
// chunk later, so a wordmark painted inside the app root would blink out and reappear in the
// route inset. Keeping the painted face instead means one wordmark, one position, from the
// first frame to the first chat.

const BOOT_SPLASH_ELEMENT_ID = "app-boot-splash";
const BOOT_SPLASH_LEAVING_CLASS = "app-boot-splash--leaving";
/** Drops the boot face's fill once the app is painted (and themed) under it. */
const BOOT_SPLASH_ADOPTED_CLASS = "app-boot-splash--adopted";

/** The fade index.html applies to `.app-boot-splash--leaving`. */
const BOOT_SPLASH_FADE_MS = 200;

/** Removal outlasts the fade, so a stalled transition cannot strand the wordmark on top. */
const BOOT_SPLASH_REMOVE_DELAY_MS = BOOT_SPLASH_FADE_MS + 60;

// `pending`: still painted, waiting for the app to claim it. `adopted`: a route splash owns
// it and fades it out itself. `leaving`/`gone`: retired for good.
let phase: "pending" | "adopted" | "leaving" | "gone" = "pending";

/** A release deferred one task, so a remounting splash can still cancel it. */
let scheduledReleaseTimer: number | null = null;

function readBootSplashElement(): HTMLElement | null {
  return document.getElementById(BOOT_SPLASH_ELEMENT_ID);
}

function cancelScheduledRelease(): void {
  if (scheduledReleaseTimer === null) return;
  window.clearTimeout(scheduledReleaseTimer);
  scheduledReleaseTimer = null;
}

/**
 * Takes the painted startup face over for a route splash on screen. Renders drawn under
 * StrictMode's remount call this again after a scheduled release: it cancels that release,
 * so the wordmark never blinks between the two mounts.
 */
export function claimBootSplash(): boolean {
  cancelScheduledRelease();
  if (phase === "adopted") return true;
  if (phase !== "pending") return false;
  const element = readBootSplashElement();
  if (!element) {
    phase = "gone";
    return false;
  }
  // The route splash proves the app has painted under this face, so let the app's surface
  // through for the rest of the hold.
  element.classList.add(BOOT_SPLASH_ADOPTED_CLASS);
  phase = "adopted";
  return true;
}

/** Fades the startup face out once the route splash that held it has unmounted. */
export function scheduleBootSplashRelease(): void {
  if (phase !== "adopted" || scheduledReleaseTimer !== null) return;
  scheduledReleaseTimer = window.setTimeout(() => {
    scheduledReleaseTimer = null;
    releaseBootSplash();
  }, 0);
}

/** Fades the startup face out now: the route has content, or a failure, to show instead. */
export function releaseBootSplash(): void {
  cancelScheduledRelease();
  if (phase === "leaving" || phase === "gone") return;
  const element = readBootSplashElement();
  if (!element) {
    phase = "gone";
    return;
  }
  phase = "leaving";
  element.classList.add(BOOT_SPLASH_LEAVING_CLASS);
  window.setTimeout(() => {
    element.remove();
    if (phase === "leaving") phase = "gone";
  }, BOOT_SPLASH_REMOVE_DELAY_MS);
}

/**
 * Retires a startup face no route splash adopted: the first route resolved straight into
 * content (a deep link, a workspace frame, a recovery redirect), so nothing will fade it.
 */
export function releaseBootSplashIfUnclaimed(): void {
  if (phase !== "pending") return;
  releaseBootSplash();
}

export function resetBootSplashForTests(): void {
  cancelScheduledRelease();
  phase = "pending";
  readBootSplashElement()?.remove();
}
