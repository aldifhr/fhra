// FILE: monitorView.logic.test.ts
// Purpose: Pure Monitor model coverage: scope inclusion, liveness ordering,
//          subagent folding, header tiles, and scope persistence.
// Layer: Web logic tests

import { ProjectId, ThreadId } from "@fhra/contracts";
import type { AgentLiveness } from "@fhra/shared/agentLiveness";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { SidebarThreadSummary } from "~/types";
import {
  buildMonitorTiles,
  filterMonitorThreads,
  foldMonitorChildren,
  MONITOR_SCOPE_STORAGE_KEY,
  orderMonitorRows,
  readMonitorScope,
  writeMonitorScope,
} from "./monitorView.logic";

const PROJECT = ProjectId.makeUnsafe("monitor-project");

function thread(id: string, overrides: Partial<SidebarThreadSummary> = {}): SidebarThreadSummary {
  return {
    id: ThreadId.makeUnsafe(id),
    projectId: PROJECT,
    title: id,
    modelSelection: { provider: "codex", model: "gpt-5" },
    interactionMode: "default",
    branch: null,
    worktreePath: null,
    session: null,
    createdAt: "2026-12-06T08:00:00.000Z",
    updatedAt: "2026-12-06T08:00:00.000Z",
    latestTurn: null,
    latestUserMessageAt: null,
    hasPendingApprovals: false,
    hasPendingUserInput: false,
    hasActionableProposedPlan: false,
    hasLiveTailWork: false,
    pendingBackgroundWorkCount: 0,
    ...overrides,
  };
}

function running(id: string, overrides: Partial<SidebarThreadSummary> = {}) {
  return thread(id, {
    session: {
      provider: "codex",
      status: "running",
      orchestrationStatus: "running",
      createdAt: "2026-12-06T08:00:00.000Z",
      updatedAt: "2026-12-06T11:59:00.000Z",
    },
    ...overrides,
  });
}

function liveness(state: AgentLiveness["state"], quietForMs: number | null = null): AgentLiveness {
  return {
    state,
    quietForMs,
    toolForMs: state === "slow-tool" ? 6 * 60_000 : null,
  };
}

describe("filterMonitorThreads", () => {
  it("keeps running threads and their settled children in Active", () => {
    const parent = running("parent");
    const settledChild = thread("child", {
      parentThreadId: parent.id,
      session: {
        provider: "codex",
        status: "ready",
        orchestrationStatus: "idle",
        createdAt: "2026-12-06T08:00:00.000Z",
        updatedAt: "2026-12-06T09:00:00.000Z",
      },
    });
    const unrelatedIdle = thread("idle");
    const waiting = thread("waiting", { hasPendingApprovals: true });

    const active = filterMonitorThreads({
      threads: [parent, settledChild, unrelatedIdle, waiting],
      scope: "active",
      livenessById: new Map(),
    });
    expect(active.map((entry) => entry.id)).toEqual([parent.id, settledChild.id, waiting.id]);

    const waitingOnly = filterMonitorThreads({
      threads: [parent, settledChild, unrelatedIdle, waiting],
      scope: "waiting",
      livenessById: new Map(),
    });
    expect(waitingOnly.map((entry) => entry.id)).toEqual([waiting.id]);
  });
});

describe("orderMonitorRows", () => {
  it("orders by liveness tier, then by the state's own clock", () => {
    const waiting = thread("waiting", { hasPendingUserInput: true });
    const stalledLong = running("stalled-long", { updatedAt: "2026-12-06T10:00:00.000Z" });
    const stalledShort = running("stalled-short");
    const quiet = running("quiet");
    const slowTool = running("slow-tool");
    const working = running("working");
    const starting = thread("starting", {
      session: {
        provider: "codex",
        status: "connecting",
        orchestrationStatus: "starting",
        createdAt: "2026-12-06T08:00:00.000Z",
        updatedAt: "2026-12-06T11:00:00.000Z",
      },
    });
    const idle = thread("idle");
    const livenessById = new Map<ThreadId, AgentLiveness>([
      [waiting.id, liveness("waiting")],
      [stalledLong.id, liveness("stalled", 20 * 60_000)],
      [stalledShort.id, liveness("stalled", 9 * 60_000)],
      [quiet.id, liveness("quiet", 4 * 60_000)],
      [slowTool.id, liveness("slow-tool")],
      [working.id, liveness("working", 10_000)],
      [starting.id, liveness("starting")],
      [idle.id, liveness("inactive")],
    ]);

    const ordered = orderMonitorRows(
      [idle, starting, working, slowTool, quiet, stalledShort, stalledLong, waiting],
      livenessById,
    );
    expect(ordered.map((entry) => entry.id)).toEqual([
      waiting.id,
      stalledLong.id,
      stalledShort.id,
      quiet.id,
      slowTool.id,
      working.id,
      starting.id,
      idle.id,
    ]);
  });
});

describe("foldMonitorChildren", () => {
  const NOW = Date.parse("2026-12-06T12:00:00.000Z");

  it("keeps active children and three recent finishes, folding the rest", () => {
    const active = running("child-active", { parentThreadId: ThreadId.makeUnsafe("root") });
    const recent = Array.from({ length: 4 }, (_, index) =>
      thread(`recent-${index}`, {
        parentThreadId: ThreadId.makeUnsafe("root"),
        updatedAt: `2026-12-06T${String(9 + index).padStart(2, "0")}:00:00.000Z`,
      }),
    );
    const old = thread("old", {
      parentThreadId: ThreadId.makeUnsafe("root"),
      updatedAt: "2026-12-06T05:00:00.000Z",
      session: {
        provider: "codex",
        status: "error",
        orchestrationStatus: "error",
        createdAt: "2026-12-06T05:00:00.000Z",
        updatedAt: "2026-12-06T05:00:00.000Z",
      },
    });
    const fold = foldMonitorChildren({
      children: [active, ...recent, old],
      livenessById: new Map([[active.id, liveness("working")]]),
      nowMs: NOW,
    });

    expect(fold.visible.map((entry) => entry.id)).toEqual([
      active.id,
      recent[1]!.id,
      recent[2]!.id,
      recent[3]!.id,
    ]);
    expect(fold.folded.map((entry) => entry.id)).toEqual([recent[0]!.id, old.id]);
    expect(fold.foldedFailedCount).toBe(1);
  });

  it("leaves a small family untouched", () => {
    const fold = foldMonitorChildren({
      children: [thread("a"), thread("b")],
      livenessById: new Map(),
      nowMs: NOW,
    });
    expect(fold.folded).toEqual([]);
    expect(fold.visible).toHaveLength(2);
  });
});

describe("buildMonitorTiles", () => {
  it("counts live sessions, waiting requests, and peak context", () => {
    const runningThread = running("running");
    const waiting = thread("waiting", { hasPendingApprovals: true });
    const quiet = running("quiet");
    const idle = thread("idle");
    const tiles = buildMonitorTiles({
      threads: [runningThread, waiting, quiet, idle],
      livenessById: new Map([
        [runningThread.id, liveness("working")],
        [quiet.id, liveness("quiet", 3 * 60_000)],
        [idle.id, liveness("inactive")],
      ]),
      contextPercentById: new Map([
        [runningThread.id, 62],
        [quiet.id, 88],
      ]),
    });

    expect(tiles).toEqual({
      active: 2,
      waiting: 1,
      quietOrStalled: 1,
      peakContextPercent: 88,
    });
  });
});

describe("monitor scope storage", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });

  it("defaults to Active and round-trips a choice", () => {
    const store = new Map<string, string>();
    vi.stubGlobal("window", {
      sessionStorage: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => void store.set(key, value),
      },
    });
    expect(readMonitorScope()).toBe("active");
    writeMonitorScope("all");
    expect(store.get(MONITOR_SCOPE_STORAGE_KEY)).toBe("all");
    expect(readMonitorScope()).toBe("all");
    store.set(MONITOR_SCOPE_STORAGE_KEY, "nonsense");
    expect(readMonitorScope()).toBe("active");
  });
});
