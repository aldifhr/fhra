// FILE: threadLiveness.ts
// Purpose: Web presentation rules for the informational liveness badge on Activity
//          rows. The server returns timestamps and counts; one shared rule decides
//          the label, and this module only decides how it reads.
// Layer: Web logic (pure)
// Exports: resolveThreadLivenessBadge, isThreadLivenessPollCandidate,
//          formatLivenessDuration, and the badge model types.
//
// Liveness is presentation-only. Recovery nudges stay in the server's worker
// health ladder, so nothing here imports the recovery thresholds.

import type { OrchestrationSessionStatus, OrchestrationThreadLivenessRow } from "@fhra/contracts";
import { type AgentLivenessState, deriveAgentLiveness } from "@fhra/shared/agentLiveness";

export type ThreadLivenessBadgeTone = "waiting" | "warning" | "muted";

export interface ThreadLivenessBadge {
  readonly state: AgentLivenessState;
  readonly glyph: string;
  readonly label: string;
  readonly durationLabel: string | null;
  readonly tone: ThreadLivenessBadgeTone;
}

/** Coarse by design: the badge updates on a slow tick, not every second. */
export function formatLivenessDuration(durationMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(durationMs / 1_000));
  const days = Math.floor(totalSeconds / 86_400);
  if (days > 0) return `${days}d`;
  const hours = Math.floor(totalSeconds / 3_600);
  if (hours > 0) return `${hours}h`;
  const minutes = Math.floor(totalSeconds / 60);
  if (minutes > 0) return `${minutes}m`;
  return `${totalSeconds}s`;
}

/**
 * A row that can still change without a new shell event: running or starting, or
 * waiting on the user. Settled and idle rows don't justify a poll.
 */
export function isThreadLivenessPollCandidate(thread: {
  readonly session: { readonly orchestrationStatus: OrchestrationSessionStatus } | null;
  readonly hasPendingApprovals: boolean;
  readonly hasPendingUserInput: boolean;
  readonly hasLiveTailWork: boolean;
}): boolean {
  return (
    thread.session?.orchestrationStatus === "running" ||
    thread.session?.orchestrationStatus === "starting" ||
    thread.hasPendingApprovals ||
    thread.hasPendingUserInput ||
    thread.hasLiveTailWork
  );
}

/**
 * No badge while the row already reads as running: the status spinner says it.
 * Only the states that need a second look get a label.
 */
export function resolveThreadLivenessBadge(input: {
  readonly row: Pick<
    OrchestrationThreadLivenessRow,
    | "sessionStatus"
    | "lastProgressAt"
    | "activeToolStartedAt"
    | "pendingApprovalCount"
    | "pendingUserInputCount"
    | "runningChildCount"
  >;
  readonly nowMs: number;
}): ThreadLivenessBadge | null {
  const liveness = deriveAgentLiveness({
    sessionStatus: input.row.sessionStatus,
    lastProgressAt: input.row.lastProgressAt,
    activeToolStartedAt: input.row.activeToolStartedAt,
    pendingRequestCount: input.row.pendingApprovalCount + input.row.pendingUserInputCount,
    runningChildCount: input.row.runningChildCount,
    pendingBackgroundWorkCount: 0,
    nowMs: input.nowMs,
  });

  switch (liveness.state) {
    case "waiting":
      return {
        state: liveness.state,
        glyph: "◆",
        label: "Needs you",
        durationLabel: null,
        tone: "waiting",
      };
    case "slow-tool":
      return {
        state: liveness.state,
        glyph: "△",
        label: "Tool",
        durationLabel:
          liveness.toolForMs === null ? null : formatLivenessDuration(liveness.toolForMs),
        tone: "warning",
      };
    case "delegating":
      return {
        state: liveness.state,
        glyph: "⋯",
        label: "Delegating",
        durationLabel: null,
        tone: "muted",
      };
    case "stalled":
      return {
        state: liveness.state,
        glyph: "◌",
        label: "Stalled",
        durationLabel:
          liveness.quietForMs === null ? null : formatLivenessDuration(liveness.quietForMs),
        tone: "warning",
      };
    case "quiet":
      return {
        state: liveness.state,
        glyph: "◌",
        label: "Quiet",
        durationLabel:
          liveness.quietForMs === null ? null : formatLivenessDuration(liveness.quietForMs),
        tone: "muted",
      };
    case "working":
    case "starting":
    case "inactive":
      return null;
  }
}
