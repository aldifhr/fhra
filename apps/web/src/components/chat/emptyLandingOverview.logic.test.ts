// FILE: emptyLandingOverview.logic.test.ts
// Purpose: Cover what the home landing's overview lists and how it counts activity.
// Layer: Web unit tests

import { ProjectId, ThreadId } from "@fhra/contracts";
import { describe, expect, it } from "vitest";

import type { SidebarThreadSummary } from "~/types";

import {
  landingOverviewActivity,
  landingOverviewActivityMs,
  selectOverviewAttention,
  selectOverviewThreads,
  summarizeOverviewActivity,
} from "./emptyLandingOverview.logic";

const PROJECT_ID = ProjectId.makeUnsafe("project-a");
const CHAT_ID = ProjectId.makeUnsafe("home-chat");

const PROJECTS_BY_KIND = new Map([
  [PROJECT_ID, "project" as const],
  [CHAT_ID, "chat" as const],
]);

function thread(
  id: string,
  projectId: ProjectId,
  overrides: Partial<SidebarThreadSummary> = {},
): SidebarThreadSummary {
  return {
    id: id as ThreadId,
    projectId,
    title: `Thread ${id}`,
    modelSelection: { provider: "codex", model: "gpt-5" },
    interactionMode: "default",
    branch: null,
    worktreePath: null,
    session: null,
    createdAt: "2026-01-01T00:00:00.000Z",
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

describe("selectOverviewThreads", () => {
  const mixed = [
    thread("older-thread", PROJECT_ID, { latestUserMessageAt: "2026-01-01T10:00:00.000Z" }),
    thread("newer-thread", PROJECT_ID, { latestUserMessageAt: "2026-01-05T10:00:00.000Z" }),
    thread("newest-chat", CHAT_ID, { latestUserMessageAt: "2026-01-06T10:00:00.000Z" }),
    thread("older-chat", CHAT_ID, { latestUserMessageAt: "2026-01-02T10:00:00.000Z" }),
  ];

  it("lists each scope's entries separately, newest activity first", () => {
    expect(
      selectOverviewThreads(mixed, PROJECTS_BY_KIND, "thread").map((entry) => entry.id),
    ).toEqual(["newer-thread", "older-thread"]);
    expect(selectOverviewThreads(mixed, PROJECTS_BY_KIND, "chat").map((entry) => entry.id)).toEqual(
      ["newest-chat", "older-chat"],
    );
  });

  it("skips archived, untitled, subagent, and unknown-project entries", () => {
    const threads = selectOverviewThreads(
      [
        thread("kept", PROJECT_ID, { latestUserMessageAt: "2026-01-01T10:00:00.000Z" }),
        thread("archived", PROJECT_ID, { archivedAt: "2026-01-06T00:00:00.000Z" }),
        thread("untitled", PROJECT_ID, { title: "   " }),
        thread("subagent", PROJECT_ID, { parentThreadId: "parent" as ThreadId }),
        thread("unknown-project", ProjectId.makeUnsafe("unknown")),
      ],
      PROJECTS_BY_KIND,
      "thread",
    );

    expect(threads.map((entry) => entry.id)).toEqual(["kept"]);
  });

  it("keeps each list short enough to read as a summary", () => {
    const threads = Array.from({ length: 6 }, (_, index) =>
      thread(`thread-${index}`, PROJECT_ID, {
        latestUserMessageAt: new Date(Date.UTC(2026, 0, index + 1)).toISOString(),
      }),
    );

    expect(selectOverviewThreads(threads, PROJECTS_BY_KIND, "thread")).toHaveLength(4);
  });

  it("leaves the ids another section already showed out of the list", () => {
    const threads = [
      thread("newest", PROJECT_ID, { latestUserMessageAt: "2026-01-05T10:00:00.000Z" }),
      thread("excluded", PROJECT_ID, { latestUserMessageAt: "2026-01-04T10:00:00.000Z" }),
      thread("oldest", PROJECT_ID, { latestUserMessageAt: "2026-01-03T10:00:00.000Z" }),
    ];

    expect(
      selectOverviewThreads(threads, PROJECTS_BY_KIND, "thread", {
        excludeIds: new Set([ThreadId.makeUnsafe("excluded")]),
      }).map((entry) => entry.id),
    ).toEqual(["newest", "oldest"]);
  });
});

describe("selectOverviewAttention", () => {
  it("orders a pending decision before live work before background work", () => {
    const rows = selectOverviewAttention(
      [
        thread("background", PROJECT_ID, {
          pendingBackgroundWorkCount: 1,
          latestUserMessageAt: "2026-01-06T10:00:00.000Z",
        }),
        thread("running", PROJECT_ID, {
          hasLiveTailWork: true,
          latestUserMessageAt: "2026-01-05T10:00:00.000Z",
        }),
        thread("waiting", CHAT_ID, {
          hasPendingApprovals: true,
          latestUserMessageAt: "2026-01-01T10:00:00.000Z",
        }),
      ],
      PROJECTS_BY_KIND,
    );

    expect(rows.map((entry) => entry.id)).toEqual(["waiting", "running", "background"]);
  });

  it("lists both scopes, skips quiet and unopenable rows, and stays short", () => {
    const rows = selectOverviewAttention(
      [
        thread("project-waiting", PROJECT_ID, { hasPendingUserInput: true }),
        thread("chat-running", CHAT_ID, { hasLiveTailWork: true }),
        thread("idle", PROJECT_ID),
        thread("archived", PROJECT_ID, {
          archivedAt: "2026-01-06T00:00:00.000Z",
          hasLiveTailWork: true,
        }),
        thread("untitled", PROJECT_ID, { title: "  ", hasLiveTailWork: true }),
        thread("subagent", PROJECT_ID, {
          parentThreadId: "parent" as ThreadId,
          hasLiveTailWork: true,
        }),
        thread("unknown-project", ProjectId.makeUnsafe("unknown"), { hasLiveTailWork: true }),
        thread("extra-running", PROJECT_ID, { hasLiveTailWork: true }),
        thread("extra-background", PROJECT_ID, { pendingBackgroundWorkCount: 1 }),
      ],
      PROJECTS_BY_KIND,
    );

    expect(rows.map((entry) => entry.id)).toEqual([
      "project-waiting",
      "chat-running",
      "extra-running",
    ]);
  });
});

describe("landingOverviewActivity", () => {
  it("puts the user's pending decision ahead of live work", () => {
    expect(
      landingOverviewActivity(
        thread("waiting", PROJECT_ID, { hasPendingUserInput: true, hasLiveTailWork: true }),
      ),
    ).toBe("waiting");
    expect(
      landingOverviewActivity(thread("approval", PROJECT_ID, { hasPendingApprovals: true })),
    ).toBe("waiting");
    expect(landingOverviewActivity(thread("running", PROJECT_ID, { hasLiveTailWork: true }))).toBe(
      "running",
    );
    expect(
      landingOverviewActivity(thread("background", PROJECT_ID, { pendingBackgroundWorkCount: 2 })),
    ).toBe("background");
    expect(landingOverviewActivity(thread("idle", PROJECT_ID))).toBe("idle");
  });

  it("reads the newest of the thread's own stamps", () => {
    expect(
      landingOverviewActivityMs(
        thread("stamps", PROJECT_ID, {
          createdAt: "2026-01-01T00:00:00.000Z",
          lastVisitedAt: "2026-01-02T00:00:00.000Z",
          latestUserMessageAt: "2026-01-03T00:00:00.000Z",
        }),
      ),
    ).toBe(Date.parse("2026-01-03T00:00:00.000Z"));
  });
});

describe("summarizeOverviewActivity", () => {
  it("counts every live thread's state and leaves idle and archived out", () => {
    const counts = summarizeOverviewActivity([
      thread("waiting", PROJECT_ID, { hasPendingApprovals: true }),
      thread("input", PROJECT_ID, { hasPendingUserInput: true }),
      thread("running-a", PROJECT_ID, { hasLiveTailWork: true }),
      thread("running-b", PROJECT_ID, { hasLiveTailWork: true }),
      thread("background", PROJECT_ID, { pendingBackgroundWorkCount: 1 }),
      thread("idle", PROJECT_ID),
      thread("archived", PROJECT_ID, {
        archivedAt: "2026-01-06T00:00:00.000Z",
        hasLiveTailWork: true,
      }),
    ]);

    expect(counts).toEqual({ running: 2, waiting: 2, background: 1 });
  });
});
