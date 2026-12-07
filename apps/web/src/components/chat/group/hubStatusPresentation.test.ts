import { describe, expect, it } from "vitest";

import { resolveHubCoordinatorTone } from "./hubStatusPresentation";

describe("resolveHubCoordinatorTone", () => {
  it("maps a running coordinator to the working tone", () => {
    expect(resolveHubCoordinatorTone({ coordinatorStatus: "running" })).toBe("working");
  });

  it("treats a paused hub as paused even while the coordinator reads idle", () => {
    expect(
      resolveHubCoordinatorTone({
        coordinatorStatus: "idle",
        pausedAt: "2026-01-02T03:04:05.000Z",
      }),
    ).toBe("paused");
  });

  it("prefers the paused status over a stale running status", () => {
    expect(resolveHubCoordinatorTone({ coordinatorStatus: "paused" })).toBe("paused");
  });

  it("maps a stopped coordinator to stopped", () => {
    expect(resolveHubCoordinatorTone({ coordinatorStatus: "stopped" })).toBe("stopped");
  });

  it("falls back to idle for an idle or unconfigured coordinator", () => {
    expect(resolveHubCoordinatorTone({ coordinatorStatus: "idle" })).toBe("idle");
    expect(resolveHubCoordinatorTone({ coordinatorStatus: "unconfigured" })).toBe("idle");
  });
});
