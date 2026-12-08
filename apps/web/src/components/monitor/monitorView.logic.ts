// FILE: monitorView.logic.ts
// Purpose: Pure model for the Monitor board: scope filtering, deterministic
//          liveness ordering, subagent folding, and header tiles. Bars the row
//          and header components from inventing their own rules.
// Layer: Web logic (pure)
// Exports: scope helpers, resolveMonitorLiveness, filterMonitorThreads,
//          orderMonitorRows, foldMonitorChildren, buildMonitorTiles

import type { OrchestrationThreadLivenessRow, ThreadId } from "@fhra/contracts";
import {
  type AgentLiveness,
  deriveAgentLiveness,
  type AgentLivenessState,
} from "@fhra/shared/agentLiveness";

import { formatLivenessDuration } from "~/lib/threadLiveness";
import type { SidebarThreadSummary } from "~/types";

export type MonitorScope = "active" | "waiting" | "all";

export const MONITOR_SCOPE_STORAGE_KEY = "fhra:monitor:scope:v1";
const MONITOR_SCOPES: readonly MonitorScope[] = ["active", "waiting", "all"];

export function isMonitorScope(value: unknown): value is MonitorScope {
  return typeof value === "string" && MONITOR_SCOPES.includes(value as MonitorScope);
}

export function readMonitorScope(): MonitorScope {
  if (typeof window === "undefined") return "active";
  try {
    const stored = window.sessionStorage.getItem(MONITOR_SCOPE_STORAGE_KEY);
    return isMonitorScope(stored) ? stored : "active";
  } catch {
    return "active";
  }
}

export function writeMonitorScope(scope: MonitorScope): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(MONITOR_SCOPE_STORAGE_KEY, scope);
  } catch {
    // Storage can be unavailable in private/embedded contexts; the scope still works.
  }
}

export interface MonitorLiveness {
  readonly state: AgentLivenessState;
  readonly label: string;
  readonly durationLabel: string | null;
}

function pendingRequestCount(thread: SidebarThreadSummary): number {
  return (thread.hasPendingApprovals ? 1 : 0) + (thread.hasPendingUserInput ? 1 : 0);
}

export function deriveThreadLiveness(
  thread: SidebarThreadSummary,
  row: OrchestrationThreadLivenessRow | undefined,
  nowMs: number,
): AgentLiveness {
  return deriveAgentLiveness({
    sessionStatus: row?.sessionStatus ?? thread.session?.orchestrationStatus ?? null,
    lastProgressAt: row?.lastProgressAt ?? thread.session?.lastProgressAt ?? null,
    activeToolStartedAt: row?.activeToolStartedAt ?? null,
    pendingRequestCount:
      row?.pendingApprovalCount !== undefined && row?.pendingUserInputCount !== undefined
        ? row.pendingApprovalCount + row.pendingUserInputCount
        : pendingRequestCount(thread),
    runningChildCount: row?.runningChildCount ?? 0,
    pendingBackgroundWorkCount: thread.pendingBackgroundWorkCount,
    nowMs,
  });
}

/**
 * Row text for every state, including the ones Activity suppresses because its
 * own spinner already says "running". Monitor has no spinner in the title slot,
 * so it always explains what the row is doing.
 */
export function resolveMonitorLiveness(liveness: AgentLiveness): MonitorLiveness {
  switch (liveness.state) {
    case "waiting":
      return { state: liveness.state, label: "Needs you", durationLabel: null };
    case "slow-tool":
      return {
        state: liveness.state,
        label: "Tool",
        durationLabel:
          liveness.toolForMs === null ? null : formatLivenessDuration(liveness.toolForMs),
      };
    case "delegating":
      return { state: liveness.state, label: "Delegating", durationLabel: null };
    case "stalled":
      return {
        state: liveness.state,
        label: "Stalled",
        durationLabel:
          liveness.quietForMs === null ? null : formatLivenessDuration(liveness.quietForMs),
      };
    case "quiet":
      return {
        state: liveness.state,
        label: "Quiet",
        durationLabel:
          liveness.quietForMs === null ? null : formatLivenessDuration(liveness.quietForMs),
      };
    case "working":
      return {
        state: liveness.state,
        label: "Running",
        durationLabel:
          liveness.quietForMs === null ? null : formatLivenessDuration(liveness.quietForMs),
      };
    case "starting":
      return { state: liveness.state, label: "Starting", durationLabel: null };
    case "inactive":
      return { state: liveness.state, label: "Idle", durationLabel: null };
  }
}

function isLiveSession(thread: SidebarThreadSummary): boolean {
  const status = thread.session?.orchestrationStatus;
  return status === "running" || status === "starting";
}

export function isWaitingThread(thread: SidebarThreadSummary): boolean {
  return thread.hasPendingApprovals || thread.hasPendingUserInput;
}

function isAttentionState(state: AgentLivenessState | undefined): boolean {
  return state === "waiting" || state === "quiet" || state === "stalled";
}

function collectFamilies(threads: readonly SidebarThreadSummary[]) {
  const byParent = new Map<ThreadId, SidebarThreadSummary[]>();
  const byId = new Map(threads.map((thread) => [thread.id, thread] as const));
  for (const thread of threads) {
    const parentId = thread.parentThreadId ?? null;
    if (parentId === null) continue;
    const siblings = byParent.get(parentId);
    if (siblings) siblings.push(thread);
    else byParent.set(parentId, [thread]);
  }
  return { byParent, byId };
}

/**
 * Active keeps a thread when it can still change, plus every descendant of such
 * a thread so a settled subagent does not disappear from its running parent.
 */
export function filterMonitorThreads(input: {
  readonly threads: readonly SidebarThreadSummary[];
  readonly scope: MonitorScope;
  readonly livenessById: ReadonlyMap<ThreadId, AgentLiveness>;
}): SidebarThreadSummary[] {
  if (input.scope === "all") return [...input.threads];
  const { byParent, byId } = collectFamilies(input.threads);
  const included = new Set<ThreadId>();
  for (const thread of input.threads) {
    const liveness = input.livenessById.get(thread.id);
    const include =
      input.scope === "waiting"
        ? isWaitingThread(thread)
        : isLiveSession(thread) ||
          isWaitingThread(thread) ||
          thread.hasLiveTailWork ||
          thread.pendingBackgroundWorkCount > 0 ||
          isAttentionState(liveness?.state);
    if (!include) continue;
    included.add(thread.id);
    // Walk up to the top-most ancestor so the whole chain renders as one family.
    let cursor = thread.parentThreadId ?? null;
    let guard = 0;
    while (cursor !== null && guard < 32) {
      const parent = byId.get(cursor);
      if (!parent) break;
      included.add(parent.id);
      cursor = parent.parentThreadId ?? null;
      guard += 1;
    }
  }
  if (input.scope === "active") {
    // A settled subagent stays with its running parent: the family is the unit.
    for (const thread of input.threads) {
      const parentId = thread.parentThreadId ?? null;
      if (parentId !== null && included.has(parentId)) included.add(thread.id);
    }
    // byParent is built in feed order; walk it breadth-first so deeper chains close too.
    const queue = [...included];
    while (queue.length > 0) {
      const parentId = queue.pop();
      if (parentId === undefined) continue;
      const children = byParent.get(parentId);
      if (!children) continue;
      for (const child of children) {
        if (included.has(child.id)) continue;
        included.add(child.id);
        queue.push(child.id);
      }
    }
  }
  return input.threads.filter((thread) => included.has(thread.id));
}

const LIVENESS_TIER: Record<AgentLivenessState, number> = {
  waiting: 0,
  stalled: 1,
  quiet: 2,
  "slow-tool": 3,
  delegating: 4,
  working: 5,
  starting: 6,
  inactive: 7,
};

function compareAscNullLast(left: string | null, right: string | null): number {
  if (left === right) return 0;
  if (left === null) return 1;
  if (right === null) return -1;
  return left < right ? -1 : 1;
}

function compareDescNullLast(left: string | null, right: string | null): number {
  return compareAscNullLast(right, left);
}

/**
 * waiting → stalled (longest quiet) → quiet (longest quiet) → slow tool
 * (oldest tool) → running (newest progress) → starting → inactive (recency).
 * Ties break on thread id so a poll never reshuffles equal rows.
 */
export function orderMonitorRows(
  threads: readonly SidebarThreadSummary[],
  livenessById: ReadonlyMap<ThreadId, AgentLiveness>,
): SidebarThreadSummary[] {
  return [...threads].sort((left, right) => {
    const leftLiveness = livenessById.get(left.id);
    const rightLiveness = livenessById.get(right.id);
    const leftState = leftLiveness?.state ?? "inactive";
    const rightState = rightLiveness?.state ?? "inactive";
    const tier = LIVENESS_TIER[leftState] - LIVENESS_TIER[rightState];
    if (tier !== 0) return tier;

    let byTime = 0;
    switch (leftState) {
      case "waiting":
        byTime = compareAscNullLast(
          left.session?.lastActivityAt ?? left.updatedAt ?? null,
          right.session?.lastActivityAt ?? right.updatedAt ?? null,
        );
        break;
      case "stalled":
      case "quiet":
        byTime = compareAscNullLast(
          left.session?.lastProgressAt ?? null,
          right.session?.lastProgressAt ?? null,
        );
        break;
      case "slow-tool":
        byTime = compareAscNullLast(
          left.session?.lastProgressAt ?? null,
          right.session?.lastProgressAt ?? null,
        );
        break;
      case "working":
        byTime = compareDescNullLast(
          left.session?.lastProgressAt ?? null,
          right.session?.lastProgressAt ?? null,
        );
        break;
      case "starting":
        byTime = 0;
        break;
      case "inactive":
        byTime = compareDescNullLast(left.updatedAt ?? null, right.updatedAt ?? null);
        break;
    }
    if (byTime !== 0) return byTime;
    return left.id.localeCompare(right.id);
  });
}

export interface FoldedChildren {
  readonly visible: SidebarThreadSummary[];
  readonly folded: SidebarThreadSummary[];
  readonly foldedFailedCount: number;
}

const RECENT_FINISH_MS = 3 * 60 * 60_000;
const KEEP_FINISHED_CHILDREN = 3;

/**
 * Running/waiting children always stay; the three latest finishes from the last
 * three hours stay; everything else folds into one summary row.
 */
export function foldMonitorChildren(input: {
  readonly children: readonly SidebarThreadSummary[];
  readonly livenessById: ReadonlyMap<ThreadId, AgentLiveness>;
  readonly nowMs: number;
}): FoldedChildren {
  if (input.children.length <= KEEP_FINISHED_CHILDREN) {
    return { visible: [...input.children], folded: [], foldedFailedCount: 0 };
  }
  const active = new Set<ThreadId>();
  const finished: SidebarThreadSummary[] = [];
  for (const child of input.children) {
    const state = input.livenessById.get(child.id)?.state;
    if (
      isLiveSession(child) ||
      isWaitingThread(child) ||
      (state !== undefined && state !== "inactive")
    ) {
      active.add(child.id);
    } else {
      finished.push(child);
    }
  }
  const cutoff = input.nowMs - RECENT_FINISH_MS;
  const recent = finished
    .filter((child) => {
      const at = Date.parse(child.updatedAt ?? "");
      return Number.isFinite(at) && at >= cutoff;
    })
    .sort((left, right) => (right.updatedAt ?? "").localeCompare(left.updatedAt ?? ""))
    .slice(0, KEEP_FINISHED_CHILDREN);
  const kept = new Set([...active, ...recent.map((child) => child.id)]);
  const visible = input.children.filter((child) => kept.has(child.id));
  const folded = input.children.filter((child) => !kept.has(child.id));
  const foldedFailedCount = folded.filter(
    (child) =>
      child.session?.orchestrationStatus === "error" || child.latestTurn?.state === "error",
  ).length;
  return { visible, folded, foldedFailedCount };
}

export interface MonitorTiles {
  readonly active: number;
  readonly waiting: number;
  readonly quietOrStalled: number;
  readonly peakContextPercent: number | null;
}

export function buildMonitorTiles(input: {
  readonly threads: readonly SidebarThreadSummary[];
  readonly livenessById: ReadonlyMap<ThreadId, AgentLiveness>;
  readonly contextPercentById: ReadonlyMap<ThreadId, number>;
}): MonitorTiles {
  let active = 0;
  let waiting = 0;
  let quietOrStalled = 0;
  let peakContextPercent: number | null = null;
  for (const thread of input.threads) {
    if (isLiveSession(thread)) {
      active += 1;
      const percent = input.contextPercentById.get(thread.id);
      if (percent !== undefined && (peakContextPercent === null || percent > peakContextPercent)) {
        peakContextPercent = percent;
      }
    }
    if (isWaitingThread(thread)) waiting += 1;
    const state = input.livenessById.get(thread.id)?.state;
    if (state === "quiet" || state === "stalled") quietOrStalled += 1;
  }
  return { active, waiting, quietOrStalled, peakContextPercent };
}
