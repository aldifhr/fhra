import { describe, expect, it } from "vitest";

import {
  formatLivenessDuration,
  isThreadLivenessPollCandidate,
  resolveThreadLivenessBadge,
} from "./threadLiveness";

const NOW = Date.parse("2026-12-06T12:00:00.000Z");
const at = (offsetMs: number) => new Date(NOW + offsetMs).toISOString();

const row = (overrides: Partial<Parameters<typeof resolveThreadLivenessBadge>[0]["row"]> = {}) => ({
  sessionStatus: "running" as const,
  lastProgressAt: at(-30_000),
  activeToolStartedAt: null,
  pendingApprovalCount: 0,
  pendingUserInputCount: 0,
  runningChildCount: 0,
  ...overrides,
});

describe("resolveThreadLivenessBadge", () => {
  it("hides the badge while the row already reads as running", () => {
    expect(resolveThreadLivenessBadge({ row: row(), nowMs: NOW })).toBeNull();
    expect(
      resolveThreadLivenessBadge({ row: row({ sessionStatus: "starting" }), nowMs: NOW }),
    ).toBeNull();
    expect(
      resolveThreadLivenessBadge({ row: row({ sessionStatus: "idle" }), nowMs: NOW }),
    ).toBeNull();
  });

  it("always reports a pending request first, without inventing a wait length", () => {
    expect(
      resolveThreadLivenessBadge({
        row: row({ pendingApprovalCount: 1, lastProgressAt: at(-30 * 60_000) }),
        nowMs: NOW,
      }),
    ).toEqual({
      state: "waiting",
      glyph: "◆",
      label: "Needs you",
      durationLabel: null,
      tone: "waiting",
    });
  });

  it("labels a long tool call with its own duration", () => {
    expect(
      resolveThreadLivenessBadge({
        row: row({ lastProgressAt: at(-30 * 60_000), activeToolStartedAt: at(-6 * 60_000) }),
        nowMs: NOW,
      }),
    ).toMatchObject({
      state: "slow-tool",
      label: "Tool",
      durationLabel: "6m",
      tone: "warning",
    });
  });

  it("labels a parent of running children as delegating, not stalled", () => {
    expect(
      resolveThreadLivenessBadge({
        row: row({ lastProgressAt: at(-30 * 60_000), runningChildCount: 2 }),
        nowMs: NOW,
      }),
    ).toMatchObject({ state: "delegating", label: "Delegating", durationLabel: null });
  });

  it("becomes quiet at two minutes and stalled at eight", () => {
    expect(
      resolveThreadLivenessBadge({
        row: row({ lastProgressAt: at(-4 * 60_000) }),
        nowMs: NOW,
      }),
    ).toMatchObject({ state: "quiet", label: "Quiet", durationLabel: "4m", tone: "muted" });
    expect(
      resolveThreadLivenessBadge({
        row: row({ lastProgressAt: at(-9 * 60_000) }),
        nowMs: NOW,
      }),
    ).toMatchObject({ state: "stalled", label: "Stalled", durationLabel: "9m", tone: "warning" });
  });

  it("never invents a duration for a run without a progress timestamp", () => {
    expect(
      resolveThreadLivenessBadge({ row: row({ lastProgressAt: null }), nowMs: NOW }),
    ).toBeNull();
  });
});

describe("formatLivenessDuration", () => {
  it("stays coarse so the badge can update on a slow tick", () => {
    expect(formatLivenessDuration(5_000)).toBe("5s");
    expect(formatLivenessDuration(59_999)).toBe("59s");
    expect(formatLivenessDuration(4 * 60_000 + 59_000)).toBe("4m");
    expect(formatLivenessDuration(3 * 3_600_000 + 59 * 60_000)).toBe("3h");
    expect(formatLivenessDuration(2 * 86_400_000)).toBe("2d");
    expect(formatLivenessDuration(-1)).toBe("0s");
  });
});

describe("isThreadLivenessPollCandidate", () => {
  const base = {
    session: null,
    hasPendingApprovals: false,
    hasPendingUserInput: false,
    hasLiveTailWork: false,
  };

  it("polls only rows that can change on their own or need the user", () => {
    expect(isThreadLivenessPollCandidate(base)).toBe(false);
    expect(
      isThreadLivenessPollCandidate({ ...base, session: { orchestrationStatus: "running" } }),
    ).toBe(true);
    expect(
      isThreadLivenessPollCandidate({ ...base, session: { orchestrationStatus: "starting" } }),
    ).toBe(true);
    expect(isThreadLivenessPollCandidate({ ...base, hasPendingApprovals: true })).toBe(true);
    expect(isThreadLivenessPollCandidate({ ...base, hasPendingUserInput: true })).toBe(true);
    expect(isThreadLivenessPollCandidate({ ...base, hasLiveTailWork: true })).toBe(true);
    expect(
      isThreadLivenessPollCandidate({ ...base, session: { orchestrationStatus: "idle" } }),
    ).toBe(false);
  });
});
