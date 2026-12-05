// Protects packaged app identity, immutable flavor routing and separate storage contracts.
import { describe, expect, it } from "vitest";

import {
  desktopUpdateChannel,
  resolveFhraDesktopFlavor,
  resolveFhraDesktopRuntimeFlavor,
  canOverrideDesktopSmokeUserData,
  FHRA_SOURCE_DESKTOP_BUILD_MARKER,
  FHRA_BETA_BUNDLE_ID,
  FHRA_BETA_DESKTOP_ENTRY_URL,
  FHRA_BETA_DESKTOP_ORIGIN,
  FHRA_CANARY_BUNDLE_ID,
  FHRA_CANARY_DESKTOP_ENTRY_URL,
  FHRA_CANARY_DESKTOP_ORIGIN,
  FHRA_CUA_BUNDLE_ID,
  FHRA_CUA_DESKTOP_ENTRY_URL,
  FHRA_CUA_DESKTOP_ORIGIN,
  FHRA_DESKTOP_ENTRY_URL,
  FHRA_DESKTOP_ORIGIN,
  FHRA_DESKTOP_UPDATE_CHANNEL,
  FHRA_DEVELOPMENT_BUNDLE_ID,
  FHRA_PRODUCTION_BUNDLE_ID,
  FHRA_REMOTE_BUNDLE_ID,
  fhraDesktopIdentity,
  fhraSourceDesktopIdentity,
} from "./desktopIdentity";

describe("desktopIdentity", () => {
  it("uses the exact canonical production and development bundle IDs", () => {
    expect(FHRA_PRODUCTION_BUNDLE_ID).toBe("com.fhra.app");
    expect(FHRA_DEVELOPMENT_BUNDLE_ID).toBe("com.fhra.app.dev");
    expect(fhraDesktopIdentity("production").bundleId).toBe(FHRA_PRODUCTION_BUNDLE_ID);
    expect(fhraDesktopIdentity("development").bundleId).toBe(FHRA_DEVELOPMENT_BUNDLE_ID);
  });

  it("keeps source Beta and Remote launches off the installed apps' privacy identity", () => {
    const remote = fhraSourceDesktopIdentity(fhraDesktopIdentity("remote"));
    expect(remote).toEqual({
      ...fhraDesktopIdentity("remote"),
      displayName: "Fhra Remote (Source)",
      bundleId: `${FHRA_REMOTE_BUNDLE_ID}.source`,
    });
    expect(fhraSourceDesktopIdentity(fhraDesktopIdentity("beta")).bundleId).toBe(
      `${FHRA_BETA_BUNDLE_ID}.source`,
    );
    for (const flavor of ["development", "canary", "cua"] as const) {
      expect(fhraSourceDesktopIdentity(fhraDesktopIdentity(flavor))).toEqual(
        fhraDesktopIdentity(flavor),
      );
    }
  });

  it("uses the exact packaged renderer origin and entry URL", () => {
    expect(FHRA_DESKTOP_ORIGIN).toBe("fhra://app");
    expect(FHRA_DESKTOP_ENTRY_URL).toBe("fhra://app/index.html");
  });

  it("matches the beta update channel to prerelease tags and keeps fhra otherwise", () => {
    expect(desktopUpdateChannel("beta")).toBe("beta");
    expect(desktopUpdateChannel("remote")).toBe("remote");
    expect(desktopUpdateChannel("production")).toBe(FHRA_DESKTOP_UPDATE_CHANNEL);
    expect(desktopUpdateChannel("canary")).toBe(FHRA_DESKTOP_UPDATE_CHANNEL);
    expect(desktopUpdateChannel("development")).toBe(FHRA_DESKTOP_UPDATE_CHANNEL);
  });

  it("gives Canary a fully separate desktop identity and storage profile", () => {
    expect(FHRA_CANARY_BUNDLE_ID).toBe("com.fhra.app.canary");
    expect(FHRA_CANARY_DESKTOP_ORIGIN).toBe("fhra-canary://app");
    expect(FHRA_CANARY_DESKTOP_ENTRY_URL).toBe("fhra-canary://app/index.html");
    expect(fhraDesktopIdentity("canary")).toEqual({
      flavor: "canary",
      displayName: "Fhra Canary",
      bundleId: FHRA_CANARY_BUNDLE_ID,
      scheme: "fhra-canary",
      origin: FHRA_CANARY_DESKTOP_ORIGIN,
      entryUrl: FHRA_CANARY_DESKTOP_ENTRY_URL,
      userDataDirectoryName: "fhra-canary",
      defaultHomeDirectoryName: ".fhra-canary",
      usesScriptedUpdates: true,
    });
  });

  it("gives Cua a fully separate desktop identity and storage profile", () => {
    expect(FHRA_CUA_BUNDLE_ID).toBe("com.fhra.app.cua");
    expect(FHRA_CUA_DESKTOP_ORIGIN).toBe("fhra-cua://app");
    expect(FHRA_CUA_DESKTOP_ENTRY_URL).toBe("fhra-cua://app/index.html");
    expect(fhraDesktopIdentity("cua")).toEqual({
      flavor: "cua",
      displayName: "Fhra Cua",
      bundleId: FHRA_CUA_BUNDLE_ID,
      scheme: "fhra-cua",
      origin: FHRA_CUA_DESKTOP_ORIGIN,
      entryUrl: FHRA_CUA_DESKTOP_ENTRY_URL,
      userDataDirectoryName: "fhra-cua",
      defaultHomeDirectoryName: ".fhra-cua",
      usesScriptedUpdates: true,
    });
  });

  it("gives Beta a fully separate desktop identity and storage profile", () => {
    expect(FHRA_BETA_BUNDLE_ID).toBe("com.fhra.app.beta");
    expect(FHRA_BETA_DESKTOP_ORIGIN).toBe("fhra-beta://app");
    expect(FHRA_BETA_DESKTOP_ENTRY_URL).toBe("fhra-beta://app/index.html");
    expect(fhraDesktopIdentity("beta")).toEqual({
      flavor: "beta",
      displayName: "Fhra Beta",
      bundleId: FHRA_BETA_BUNDLE_ID,
      scheme: "fhra-beta",
      origin: FHRA_BETA_DESKTOP_ORIGIN,
      entryUrl: FHRA_BETA_DESKTOP_ENTRY_URL,
      userDataDirectoryName: "fhra-beta",
      defaultHomeDirectoryName: ".fhra-beta",
      usesScriptedUpdates: false,
    });
  });

  it("gives Remote its own app, account service, protocol, storage and updater identity", () => {
    expect(fhraDesktopIdentity("remote")).toEqual({
      flavor: "remote",
      displayName: "Fhra Remote",
      bundleId: "com.fhra.app.remote",
      scheme: "fhra-remote",
      origin: "fhra-remote://app",
      entryUrl: "fhra-remote://app/index.html",
      userDataDirectoryName: "fhra-remote",
      defaultHomeDirectoryName: ".fhra-remote",
      defaultAccountUrl: "https://fhra-account-api-trial.fhra-orgs.workers.dev",
      usesScriptedUpdates: false,
    });
    expect(FHRA_REMOTE_BUNDLE_ID).toBe("com.fhra.app.remote");
    expect(resolveFhraDesktopFlavor({ isDevelopment: false, requestedFlavor: "remote" })).toBe(
      "remote",
    );
  });

  it("selects explicit source flavors without changing packaged Stable", () => {
    expect(resolveFhraDesktopFlavor({ isDevelopment: false })).toBe("production");
    expect(resolveFhraDesktopFlavor({ isDevelopment: true })).toBe("development");
    expect(resolveFhraDesktopFlavor({ isDevelopment: false, requestedFlavor: "development" })).toBe(
      "production",
    );
    expect(
      resolveFhraDesktopFlavor({
        isDevelopment: false,
        requestedFlavor: "development",
        allowDevelopmentOverride: true,
      }),
    ).toBe("development");
    expect(resolveFhraDesktopFlavor({ isDevelopment: false, requestedFlavor: " canary " })).toBe(
      "canary",
    );
    expect(resolveFhraDesktopFlavor({ isDevelopment: true, requestedFlavor: "canary" })).toBe(
      "canary",
    );
    expect(resolveFhraDesktopFlavor({ isDevelopment: false, requestedFlavor: "cua" })).toBe("cua");
    expect(resolveFhraDesktopFlavor({ isDevelopment: true, requestedFlavor: "CUA" })).toBe("cua");
    expect(resolveFhraDesktopFlavor({ isDevelopment: false, requestedFlavor: "beta" })).toBe(
      "beta",
    );
    expect(resolveFhraDesktopFlavor({ isDevelopment: false, requestedFlavor: " beta " })).toBe(
      "beta",
    );
    expect(resolveFhraDesktopFlavor({ isDevelopment: true, requestedFlavor: "beta" })).toBe("beta");
  });

  it("isolates development and Canary homes from packaged Stable", () => {
    expect(fhraDesktopIdentity("development").defaultHomeDirectoryName).toBe(".fhra-dev");
    expect(fhraDesktopIdentity("canary").defaultHomeDirectoryName).toBe(".fhra-canary");
    expect(fhraDesktopIdentity("cua").defaultHomeDirectoryName).toBe(".fhra-cua");
    expect(fhraDesktopIdentity("beta").defaultHomeDirectoryName).toBe(".fhra-beta");
    expect(fhraDesktopIdentity("production").defaultHomeDirectoryName).toBe(".fhra");
  });

  it.each(["production", "canary", "cua", "beta", "remote"] as const)(
    "uses the immutable %s package flavor despite inherited source settings",
    (packagedFlavor) => {
      expect(
        resolveFhraDesktopRuntimeFlavor({
          isPackaged: true,
          isDevelopment: true,
          packagedFlavor,
          requestedFlavor: "development",
          allowDevelopmentOverride: true,
        }),
      ).toBe(packagedFlavor);
    },
  );

  it("keeps legacy packaged Stable independent from a source shell's flavor", () => {
    expect(
      resolveFhraDesktopRuntimeFlavor({
        isPackaged: true,
        isDevelopment: false,
        requestedFlavor: "cua",
      }),
    ).toBe("production");
  });

  it("preserves source launcher routing, including its bundled macOS bootstrap", () => {
    expect(
      resolveFhraDesktopRuntimeFlavor({
        isPackaged: true,
        isDevelopment: false,
        requestedFlavor: "development",
        allowDevelopmentOverride: true,
      }),
    ).toBe("development");
    expect(
      resolveFhraDesktopRuntimeFlavor({
        isPackaged: false,
        isDevelopment: true,
        requestedFlavor: "canary",
      }),
    ).toBe("canary");
  });

  it.each(["development", "CUA", null])(
    "rejects malformed packaged identity %j before opening any profile",
    (packagedFlavor) => {
      expect(() =>
        resolveFhraDesktopRuntimeFlavor({
          isPackaged: true,
          isDevelopment: false,
          packagedFlavor,
        }),
      ).toThrow("packaged Fhra desktop flavor is invalid");
    },
  );

  it("isolates smoke profiles only for source launches or isolated packages", () => {
    expect(canOverrideDesktopSmokeUserData({ packagedFlavor: "cua" })).toBe(true);
    expect(canOverrideDesktopSmokeUserData({ packagedFlavor: "beta" })).toBe(true);
    expect(canOverrideDesktopSmokeUserData({ packagedFlavor: "remote" })).toBe(true);
    expect(
      canOverrideDesktopSmokeUserData({
        sourceBuildMarker: FHRA_SOURCE_DESKTOP_BUILD_MARKER,
      }),
    ).toBe(true);
    for (const packagedFlavor of ["production", "canary", "development", null]) {
      expect(
        canOverrideDesktopSmokeUserData({
          packagedFlavor,
          sourceBuildMarker: FHRA_SOURCE_DESKTOP_BUILD_MARKER,
        }),
      ).toBe(false);
    }
    expect(canOverrideDesktopSmokeUserData({})).toBe(false);
  });
});
