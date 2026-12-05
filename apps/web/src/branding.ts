// Renderer branding follows the packaged protocol defined by desktopIdentity.
import { FHRA_REMOTE_DESKTOP_SCHEME } from "@fhra/shared/desktopIdentity";

export const APP_BASE_NAME = "Fhra";
const isCanaryDesktop =
  typeof window !== "undefined" && window.location?.protocol === "fhra-canary:";
const isBetaDesktop = typeof window !== "undefined" && window.location?.protocol === "fhra-beta:";
const isRemoteDesktop =
  typeof window !== "undefined" && window.location?.protocol === `${FHRA_REMOTE_DESKTOP_SCHEME}:`;
/** Fhra Remote shares usage and diagnostics by default. */
export const IS_REMOTE_DESKTOP = isRemoteDesktop;
/** Fhra Beta also runs always-on crash and release diagnostics. */
export const IS_BETA_DESKTOP = isBetaDesktop;
export const APP_DISPLAY_NAME = isRemoteDesktop
  ? "Fhra Remote"
  : isCanaryDesktop
    ? "Fhra Canary"
    : isBetaDesktop
      ? "Fhra Beta"
      : import.meta.env.DEV
        ? `${APP_BASE_NAME} (Dev)`
        : APP_BASE_NAME;
export const APP_VERSION = import.meta.env.APP_VERSION || "0.0.0";
