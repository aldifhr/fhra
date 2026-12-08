import { describe, expect, it } from "vitest";

import {
  AGENT_LIVENESS_QUIET_MS,
  AGENT_LIVENESS_SLOW_TOOL_MS,
  AGENT_LIVENESS_STALLED_MS,
  deriveAgentLiveness,
  type AgentLivenessInput,
} from "./agentLiveness";

const NOW = Date.parse("2026-12-06T12:00:00.000Z");

function at(offsetMs: number): string {
  return new Date(NOW + offsetMs).toISOString();
}

function input(overrides: Partial<AgentLivenessInput> = {}): AgentLivenessInput {
  return {
    sessionStatus: "running",
    lastProgressAt: at(-30_000),
    activeToolStartedAt: null,
    pendingRequestCount: 0,
    runningChildCount: 0,
    pendingBackgroundWorkCount: 0,
    nowMs: NOW,
    ...overrides,
  };
}

describe("deriveAgentLiveness", () => {
  it("reports working while progress is recent", () => {
    expect(deriveAgentLiveness(input())).toEqual({
      state: "working",
      quietForMs: 30_000,
      toolForMs: null,
    });
  });

  it("becomes quiet at two minutes and stalled at eight", () => {
    expect(
      deriveAgentLiveness(input({ lastProgressAt: at(-AGENT_LIVENESS_QUIET_MS + 1) })).state,
    ).toBe("working");
    expect(deriveAgentLiveness(input({ lastProgressAt: at(-AGENT_LIVENESS_QUIET_MS) })).state).toBe(
      "quiet",
    );
    expect(
      deriveAgentLiveness(input({ lastProgressAt: at(-AGENT_LIVENESS_STALLED_MS + 1) })).state,
    ).toBe("quiet");
    expect(
      deriveAgentLiveness(input({ lastProgressAt: at(-AGENT_LIVENESS_STALLED_MS) })).state,
    ).toBe("stalled");
  });

  it("lets a request for the user win over every clock rule", () => {
    const liveness = deriveAgentLiveness(
      input({
        pendingRequestCount: 2,
        lastProgressAt: at(-30 * 60_000),
        activeToolStartedAt: at(-10 * 60_000),
        sessionStatus: "interrupted",
      }),
    );
    expect(liveness.state).toBe("waiting");
  });

  it("counts an in-flight tool as activity and flags only its overtime", () => {
    expect(
      deriveAgentLiveness(
        input({ lastProgressAt: at(-30 * 60_000), activeToolStartedAt: at(-4 * 60_000) }),
      ).state,
    ).toBe("working");
    expect(
      deriveAgentLiveness(
        input({
          lastProgressAt: at(-30 * 60_000),
          activeToolStartedAt: at(-AGENT_LIVENESS_SLOW_TOOL_MS),
        }),
      ).state,
    ).toBe("slow-tool");
  });

  it("treats a parent waiting on children or background work as delegating", () => {
    const quiet = at(-10 * 60_000);
    expect(deriveAgentLiveness(input({ lastProgressAt: quiet, runningChildCount: 2 })).state).toBe(
      "delegating",
    );
    expect(
      deriveAgentLiveness(input({ lastProgressAt: quiet, pendingBackgroundWorkCount: 1 })).state,
    ).toBe("delegating");
  });

  it("never marks a run without a progress timestamp as quiet or stalled", () => {
    expect(deriveAgentLiveness(input({ lastProgressAt: null }))).toEqual({
      state: "working",
      quietForMs: null,
      toolForMs: null,
    });
  });

  it("clamps future timestamps and ignores unparseable ones", () => {
    expect(deriveAgentLiveness(input({ lastProgressAt: at(60_000) })).quietForMs).toBe(0);
    expect(deriveAgentLiveness(input({ lastProgressAt: "not-a-date" })).quietForMs).toBeNull();
    expect(deriveAgentLiveness(input({ lastProgressAt: "not-a-date" })).state).toBe("working");
  });

  it("keeps starting, inactive, and unknown sessions out of the quiet ladder", () => {
    expect(
      deriveAgentLiveness(input({ sessionStatus: "starting", lastProgressAt: at(-60 * 60_000) }))
        .state,
    ).toBe("starting");
    expect(
      deriveAgentLiveness(input({ sessionStatus: "idle", lastProgressAt: at(-60 * 60_000) })).state,
    ).toBe("inactive");
    expect(
      deriveAgentLiveness(input({ sessionStatus: null, lastProgressAt: at(-60 * 60_000) })).state,
    ).toBe("inactive");
  });
});
