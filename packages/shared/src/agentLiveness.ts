// FILE: agentLiveness.ts
// Purpose: Provider-agnostic, informational liveness for running agent threads:
//          quiet, stalled, slow tool, delegating, and waiting on the user.
// Layer: Shared contracts/UI policy
//
// This module never decides recovery. Managed-worker nudges and re-dispatch stay
// in the server's worker health ladder; these thresholds only describe a thread.

import type { OrchestrationSessionStatus } from "@fhra/contracts";

/** No work-producing event for this long: the agent is quiet, not failed. */
export const AGENT_LIVENESS_QUIET_MS = 2 * 60_000;
/** A quiet running agent becomes stalled at this point. */
export const AGENT_LIVENESS_STALLED_MS = 8 * 60_000;
/** An in-flight tool longer than this is flagged, never interrupted. */
export const AGENT_LIVENESS_SLOW_TOOL_MS = 5 * 60_000;

export type AgentLivenessState =
  | "waiting"
  | "slow-tool"
  | "delegating"
  | "stalled"
  | "quiet"
  | "working"
  | "starting"
  | "inactive";

export interface AgentLivenessInput {
  readonly sessionStatus: OrchestrationSessionStatus | null;
  /** `session.lastProgressAt`: real work only, never a steer/nudge echo. */
  readonly lastProgressAt: string | null;
  /** Oldest tool still in flight, when the caller tracks active tools. */
  readonly activeToolStartedAt: string | null;
  readonly pendingRequestCount: number;
  /** Running provider-native child threads or delegates. */
  readonly runningChildCount: number;
  /** Background work the session can still finish. */
  readonly pendingBackgroundWorkCount: number;
  readonly nowMs: number;
}

export interface AgentLiveness {
  readonly state: AgentLivenessState;
  /** Null when the server has no progress timestamp for this run. */
  readonly quietForMs: number | null;
  /** Null when no tool is in flight or its start is unknown. */
  readonly toolForMs: number | null;
}

function elapsedMs(startedAt: string | null, nowMs: number): number | null {
  if (startedAt === null) return null;
  const startedMs = Date.parse(startedAt);
  if (Number.isNaN(startedMs)) return null;
  return Math.max(0, nowMs - startedMs);
}

/**
 * Liveness precedence:
 * waiting > slow tool > delegating > stalled > quiet > working.
 * A tool in flight counts as activity for as long as it runs, so a long test
 * suite never reads as quiet. A parent waiting on its own children is
 * delegating, not stuck. A missing progress timestamp is unknown, never stalled.
 */
export function deriveAgentLiveness(input: AgentLivenessInput): AgentLiveness {
  const quietForMs = elapsedMs(input.lastProgressAt, input.nowMs);
  const toolForMs = elapsedMs(input.activeToolStartedAt, input.nowMs);

  if (input.pendingRequestCount > 0) {
    return { state: "waiting", quietForMs, toolForMs };
  }

  if (input.sessionStatus === "starting") {
    return { state: "starting", quietForMs, toolForMs };
  }

  if (input.sessionStatus !== "running") {
    return { state: "inactive", quietForMs, toolForMs };
  }

  if (toolForMs !== null && toolForMs >= AGENT_LIVENESS_SLOW_TOOL_MS) {
    return { state: "slow-tool", quietForMs, toolForMs };
  }

  if (input.runningChildCount > 0 || input.pendingBackgroundWorkCount > 0) {
    return { state: "delegating", quietForMs, toolForMs };
  }

  if (toolForMs !== null) {
    return { state: "working", quietForMs, toolForMs };
  }

  if (quietForMs !== null && quietForMs >= AGENT_LIVENESS_STALLED_MS) {
    return { state: "stalled", quietForMs, toolForMs };
  }

  if (quietForMs !== null && quietForMs >= AGENT_LIVENESS_QUIET_MS) {
    return { state: "quiet", quietForMs, toolForMs };
  }

  return { state: "working", quietForMs, toolForMs };
}
