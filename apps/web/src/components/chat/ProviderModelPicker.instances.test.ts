import { describe, expect, it } from "vitest";

import type { ServerProviderStatus } from "@fhra/contracts";
import { reportedProviderInstances } from "./ProviderModelPicker";

const ENDPOINT_STATUS: ServerProviderStatus = {
  provider: "customEndpoint",
  instanceId: "endpoint_9router",
  driver: "customEndpoint",
  displayName: "9router",
  enabled: true,
  status: "ready",
  available: true,
  authStatus: "authenticated",
  checkedAt: "2026-05-01T10:00:00.000Z",
};

describe("reportedProviderInstances", () => {
  it("lists a custom endpoint as the account its status names", () => {
    expect(reportedProviderInstances([ENDPOINT_STATUS], "customEndpoint")).toEqual([
      {
        instanceId: "endpoint_9router",
        provider: "customEndpoint",
        label: "9router",
        enabled: true,
        isDefault: false,
      },
    ]);
  });

  it("ignores the accounts of every other provider", () => {
    expect(
      reportedProviderInstances(
        [
          {
            ...ENDPOINT_STATUS,
            provider: "codex",
            instanceId: "codex",
            driver: "codex",
            displayName: undefined,
          },
          ENDPOINT_STATUS,
        ],
        "customEndpoint",
      ),
    ).toHaveLength(1);
  });

  it("lists nothing when the provider reported no account", () => {
    expect(
      reportedProviderInstances([] as ReadonlyArray<ServerProviderStatus>, "customEndpoint"),
    ).toEqual([]);
  });
});
