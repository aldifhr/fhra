// FILE: emptyLandingIdeas.logic.test.ts
// Purpose: Cover which starter prompts the blank-chat landing offers and which thread it
//          suggests continuing.
// Layer: Web unit tests

import { describe, expect, it } from "vitest";

import type { ThreadId } from "@fhra/contracts";

import type { ComposerThreadMentionSource } from "~/types";

import { emptyLandingIdeas, resolveContinueThread } from "./emptyLandingIdeas.logic";

function thread(
  id: string,
  overrides: Partial<ComposerThreadMentionSource> = {},
): ComposerThreadMentionSource {
  return {
    id: id as ThreadId,
    projectId: "proj" as ComposerThreadMentionSource["projectId"],
    title: `Thread ${id}`,
    provider: "codex",
    createdAt: "2026-01-01T00:00:00.000Z",
    latestUserMessageAt: null,
    ...overrides,
  };
}

describe("emptyLandingIdeas", () => {
  it("leads with the recent thread and pending changes in a project", () => {
    const ideas = emptyLandingIdeas({
      changedFileCount: 3,
      recentThread: { id: "t1" as ThreadId, title: "Fix login" },
    });

    expect(ideas.map((idea) => idea.id)).toEqual([
      "continue-thread",
      "review-changes",
      "explain-codebase",
      "fix-bug",
    ]);
    expect(ideas[1]).toMatchObject({
      kind: "prompt",
      labelValues: { count: 3 },
    });
  });

  it("drops the review idea when nothing is changed", () => {
    const ideas = emptyLandingIdeas({
      changedFileCount: 0,
      recentThread: null,
    });

    expect(ideas.map((idea) => idea.id)).toEqual(["explain-codebase", "fix-bug", "write-tests"]);
  });

  it("never grows past one row of chips", () => {
    expect(
      emptyLandingIdeas({
        changedFileCount: 2,
        recentThread: { id: "t3" as ThreadId, title: "Recent" },
      }).length,
    ).toBeLessThanOrEqual(4);
  });
});

describe("resolveContinueThread", () => {
  it("prefers the most recently visited live thread", () => {
    const recent = resolveContinueThread(
      [
        thread("old", {
          lastVisitedAt: "2026-01-01T10:00:00.000Z",
          latestUserMessageAt: "2026-01-02T10:00:00.000Z",
        }),
        thread("new", {
          lastVisitedAt: "2026-01-03T10:00:00.000Z",
          latestUserMessageAt: "2026-01-02T10:00:00.000Z",
        }),
      ],
      null,
    );

    expect(recent?.id).toBe("new");
  });

  it("uses the newest of visit, message, and creation time", () => {
    const byMessage = resolveContinueThread(
      [
        thread("created-later", {
          createdAt: "2026-01-05T00:00:00.000Z",
          lastVisitedAt: "2026-01-01T00:00:00.000Z",
        }),
        thread("messaged", { latestUserMessageAt: "2026-01-06T00:00:00.000Z" }),
      ],
      null,
    );
    expect(byMessage?.id).toBe("messaged");

    const byCreation = resolveContinueThread(
      [
        thread("a", { createdAt: "2026-01-01T00:00:00.000Z" }),
        thread("b", { createdAt: "2026-01-05T00:00:00.000Z" }),
      ],
      null,
    );
    expect(byCreation?.id).toBe("b");
  });

  it("skips the open thread, archived threads, and untitled ones", () => {
    const recent = resolveContinueThread(
      [
        thread("current", { lastVisitedAt: "2026-01-09T00:00:00.000Z" }),
        thread("archived", {
          archivedAt: "2026-01-08T00:00:00.000Z",
          lastVisitedAt: "2026-01-08T00:00:00.000Z",
        }),
        thread("untitled", { title: "  ", lastVisitedAt: "2026-01-07T00:00:00.000Z" }),
        thread("kept", { lastVisitedAt: "2026-01-06T00:00:00.000Z" }),
      ],
      "current" as ThreadId,
    );

    expect(recent?.id).toBe("kept");
  });

  it("returns null when there is nothing to continue", () => {
    expect(resolveContinueThread([], null)).toBeNull();
  });
});
