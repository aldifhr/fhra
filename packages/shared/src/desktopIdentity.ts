// FILE: desktopIdentity.ts
// Purpose: Defines the canonical desktop application identity across packaging and runtime.

export const FHRA_DESKTOP_SCHEME = "fhra";
export const FHRA_DESKTOP_ORIGIN = `${FHRA_DESKTOP_SCHEME}://app`;
export const FHRA_DESKTOP_ENTRY_URL = `${FHRA_DESKTOP_ORIGIN}/index.html`;
export const FHRA_DESKTOP_UPDATE_CHANNEL = "fhra";
export const FHRA_PRODUCTION_BUNDLE_ID = "com.fhra.app";
export const FHRA_DEVELOPMENT_BUNDLE_ID = `${FHRA_PRODUCTION_BUNDLE_ID}.dev`;
export const FHRA_CANARY_BUNDLE_ID = `${FHRA_PRODUCTION_BUNDLE_ID}.canary`;
/** Display/setup identity of the GUI host; this value does not confer native authority. */
export const FHRA_DESKTOP_BUNDLE_ID_ENV = "FHRA_DESKTOP_BUNDLE_ID";
export const FHRA_CANARY_DESKTOP_SCHEME = "fhra-canary";
export const FHRA_CANARY_DESKTOP_ORIGIN = `${FHRA_CANARY_DESKTOP_SCHEME}://app`;
export const FHRA_CANARY_DESKTOP_ENTRY_URL = `${FHRA_CANARY_DESKTOP_ORIGIN}/index.html`;
export const FHRA_CUA_BUNDLE_ID = `${FHRA_PRODUCTION_BUNDLE_ID}.cua`;
export const FHRA_CUA_DESKTOP_SCHEME = "fhra-cua";
export const FHRA_CUA_DESKTOP_ORIGIN = `${FHRA_CUA_DESKTOP_SCHEME}://app`;
export const FHRA_CUA_DESKTOP_ENTRY_URL = `${FHRA_CUA_DESKTOP_ORIGIN}/index.html`;
export const FHRA_BETA_BUNDLE_ID = `${FHRA_PRODUCTION_BUNDLE_ID}.beta`;
export const FHRA_BETA_DESKTOP_SCHEME = "fhra-beta";
export const FHRA_BETA_DESKTOP_ORIGIN = `${FHRA_BETA_DESKTOP_SCHEME}://app`;
export const FHRA_BETA_DESKTOP_ENTRY_URL = `${FHRA_BETA_DESKTOP_ORIGIN}/index.html`;
export const FHRA_REMOTE_BUNDLE_ID = `${FHRA_PRODUCTION_BUNDLE_ID}.remote`;
export const FHRA_REMOTE_DESKTOP_SCHEME = "fhra-remote";
export const FHRA_REMOTE_DESKTOP_ORIGIN = `${FHRA_REMOTE_DESKTOP_SCHEME}://app`;
export const FHRA_REMOTE_DESKTOP_ENTRY_URL = `${FHRA_REMOTE_DESKTOP_ORIGIN}/index.html`;
export const FHRA_SOURCE_DESKTOP_BUILD_MARKER = "fhra-source-desktop-build-v2";
export const FHRA_DESKTOP_SMOKE_USER_DATA_ENV = "FHRA_DESKTOP_SMOKE_USER_DATA";

export type FhraDesktopFlavor = "production" | "development" | "canary" | "cua" | "beta" | "remote";
export const FHRA_PACKAGED_DESKTOP_FLAVORS = [
  "production",
  "canary",
  "cua",
  "beta",
  "remote",
] as const;
export type FhraPackagedDesktopFlavor = (typeof FHRA_PACKAGED_DESKTOP_FLAVORS)[number];

/**
 * electron-updater matches the update channel against the release tag's
 * prerelease identifier. Beta and Remote each follow their own lane;
 * neither may fall through to the Stable payload.
 *
 * The channel stays architecture-independent: electron-updater derives
 * `<channel>-linux[-arch]` (`fhra-linux.yml` for x64, `fhra-linux-arm64.yml`
 * for arm64), and the release pipeline publishes those names beside
 * electron-builder's `latest-linux[-arm64].yml`.
 */
export function desktopUpdateChannel(flavor: FhraDesktopFlavor): string {
  return flavor === "beta" || flavor === "remote" ? flavor : FHRA_DESKTOP_UPDATE_CHANNEL;
}

export interface FhraDesktopIdentity {
  readonly flavor: FhraDesktopFlavor;
  readonly displayName: string;
  readonly bundleId: string;
  readonly scheme: string;
  readonly origin: string;
  readonly entryUrl: string;
  readonly userDataDirectoryName: string;
  readonly defaultHomeDirectoryName: string;
  /** Hosted account service for this flavor, unless the operator explicitly overrides it. */
  readonly defaultAccountUrl?: string;
  readonly usesScriptedUpdates: boolean;
}

export function resolveFhraDesktopFlavor(input: {
  readonly isDevelopment: boolean;
  readonly requestedFlavor?: string | undefined;
  readonly allowDevelopmentOverride?: boolean | undefined;
}): FhraDesktopFlavor {
  const requestedFlavor = input.requestedFlavor?.trim().toLowerCase();
  if (requestedFlavor === "cua") {
    return "cua";
  }
  if (requestedFlavor === "canary") {
    return "canary";
  }
  if (requestedFlavor === "beta" || requestedFlavor === "remote") {
    return requestedFlavor;
  }
  if (
    requestedFlavor === "development" &&
    (input.isDevelopment || input.allowDevelopmentOverride === true)
  ) {
    return "development";
  }
  return input.isDevelopment ? "development" : "production";
}

/** Packaged identity is fixed when the artifact is staged, before it is signed. */
export function resolveFhraDesktopRuntimeFlavor(input: {
  readonly isPackaged: boolean;
  readonly isDevelopment: boolean;
  readonly packagedFlavor?: unknown;
  readonly requestedFlavor?: string | undefined;
  readonly allowDevelopmentOverride?: boolean | undefined;
}): FhraDesktopFlavor {
  if (input.isPackaged && input.packagedFlavor !== undefined) {
    const flavor = input.packagedFlavor;
    if (
      flavor === "production" ||
      flavor === "canary" ||
      flavor === "cua" ||
      flavor === "beta" ||
      flavor === "remote"
    ) {
      return flavor;
    }
    throw new Error("The packaged Fhra desktop flavor is invalid. Rebuild the application.");
  }
  // Source launchers also use an app bundle on macOS. Their build marker keeps
  // the existing environment-based routing, while legacy packaged apps remain
  // Stable even when a developer shell happens to export a different flavor.
  if (input.isPackaged && input.allowDevelopmentOverride !== true) {
    return "production";
  }
  return resolveFhraDesktopFlavor(input);
}

export function canOverrideDesktopSmokeUserData(input: {
  readonly packagedFlavor?: unknown;
  readonly sourceBuildMarker?: string | undefined;
}): boolean {
  return (
    input.packagedFlavor === "cua" ||
    input.packagedFlavor === "beta" ||
    input.packagedFlavor === "remote" ||
    (input.packagedFlavor === undefined &&
      input.sourceBuildMarker === FHRA_SOURCE_DESKTOP_BUILD_MARKER)
  );
}

export function fhraDesktopIdentity(flavor: FhraDesktopFlavor): FhraDesktopIdentity {
  if (flavor === "cua") {
    return {
      flavor,
      displayName: "Fhra Cua",
      bundleId: FHRA_CUA_BUNDLE_ID,
      scheme: FHRA_CUA_DESKTOP_SCHEME,
      origin: FHRA_CUA_DESKTOP_ORIGIN,
      entryUrl: FHRA_CUA_DESKTOP_ENTRY_URL,
      userDataDirectoryName: "fhra-cua",
      defaultHomeDirectoryName: ".fhra-cua",
      usesScriptedUpdates: true,
    };
  }
  if (flavor === "canary") {
    return {
      flavor,
      displayName: "Fhra Canary",
      bundleId: FHRA_CANARY_BUNDLE_ID,
      scheme: FHRA_CANARY_DESKTOP_SCHEME,
      origin: FHRA_CANARY_DESKTOP_ORIGIN,
      entryUrl: FHRA_CANARY_DESKTOP_ENTRY_URL,
      userDataDirectoryName: "fhra-canary",
      defaultHomeDirectoryName: ".fhra-canary",
      usesScriptedUpdates: true,
    };
  }
  if (flavor === "beta") {
    return {
      flavor,
      displayName: "Fhra Beta",
      bundleId: FHRA_BETA_BUNDLE_ID,
      scheme: FHRA_BETA_DESKTOP_SCHEME,
      origin: FHRA_BETA_DESKTOP_ORIGIN,
      entryUrl: FHRA_BETA_DESKTOP_ENTRY_URL,
      userDataDirectoryName: "fhra-beta",
      defaultHomeDirectoryName: ".fhra-beta",
      usesScriptedUpdates: false,
    };
  }
  if (flavor === "remote") {
    return {
      flavor,
      displayName: "Fhra Remote",
      bundleId: FHRA_REMOTE_BUNDLE_ID,
      scheme: FHRA_REMOTE_DESKTOP_SCHEME,
      origin: FHRA_REMOTE_DESKTOP_ORIGIN,
      entryUrl: FHRA_REMOTE_DESKTOP_ENTRY_URL,
      userDataDirectoryName: "fhra-remote",
      defaultHomeDirectoryName: ".fhra-remote",
      defaultAccountUrl: "https://fhra-account-api-trial.fhra-orgs.workers.dev",
      usesScriptedUpdates: false,
    };
  }
  if (flavor === "development") {
    return {
      flavor,
      displayName: "Fhra (Dev)",
      bundleId: FHRA_DEVELOPMENT_BUNDLE_ID,
      scheme: FHRA_DESKTOP_SCHEME,
      origin: FHRA_DESKTOP_ORIGIN,
      entryUrl: FHRA_DESKTOP_ENTRY_URL,
      userDataDirectoryName: "fhra-dev",
      defaultHomeDirectoryName: ".fhra-dev",
      usesScriptedUpdates: false,
    };
  }
  return {
    flavor,
    displayName: "Fhra",
    bundleId: FHRA_PRODUCTION_BUNDLE_ID,
    scheme: FHRA_DESKTOP_SCHEME,
    origin: FHRA_DESKTOP_ORIGIN,
    entryUrl: FHRA_DESKTOP_ENTRY_URL,
    userDataDirectoryName: "fhra",
    defaultHomeDirectoryName: ".fhra",
    usesScriptedUpdates: false,
  };
}

/**
 * Source launches run an ad-hoc signed Electron copy. Sharing an installed
 * release's identifier makes macOS check that release's privacy grants against
 * the wrong signature, and the launcher's re-sign reset clears them, so source
 * copies of the separately installed Beta and Remote apps get their own.
 */
export function fhraSourceDesktopIdentity(identity: FhraDesktopIdentity): FhraDesktopIdentity {
  if (identity.flavor !== "beta" && identity.flavor !== "remote") return identity;
  return {
    ...identity,
    displayName: `${identity.displayName} (Source)`,
    bundleId: `${identity.bundleId}.source`,
  };
}
