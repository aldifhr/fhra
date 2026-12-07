import { afterEach, describe, expect, it, vi } from "vitest";
import { FHRA_PRODUCTION_BUNDLE_ID } from "@fhra/shared/desktopIdentity";
import { remoteConnectionsUnavailableReason } from "./remoteFeaturePolicy";

afterEach(() => vi.unstubAllEnvs());

describe("Stable remote activation", () => {
  it("requires an explicit opt-in", () => {
    vi.stubEnv("FHRA_DESKTOP_BUNDLE_ID", FHRA_PRODUCTION_BUNDLE_ID);
    vi.stubEnv("FHRA_REMOTE_CONNECTIONS", undefined);
    expect(remoteConnectionsUnavailableReason()).toBe(
      "Remote connections are unavailable in Stable.",
    );
  });

  it("allows the configured Stable host only on the supported runtime", () => {
    vi.stubEnv("FHRA_DESKTOP_BUNDLE_ID", FHRA_PRODUCTION_BUNDLE_ID);
    vi.stubEnv("FHRA_REMOTE_CONNECTIONS", "1");
    const supportedRuntime = !process.versions.bun && process.versions.node.startsWith("24.");
    expect(remoteConnectionsUnavailableReason()).toBe(
      supportedRuntime ? undefined : "Remote connections require the Node 24 server runtime.",
    );
  });
});
