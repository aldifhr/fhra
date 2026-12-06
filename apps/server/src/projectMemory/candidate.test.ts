import {
  MessageId,
  ProjectId,
  SpaceId,
  ThreadId,
  TurnId,
  type OrchestrationEvent,
  type OrchestrationMessage,
  type OrchestrationProjectShell,
  type OrchestrationThread,
} from "@fhra/contracts";
import { describe, expect, it } from "vitest";

import { projectMemoryCandidate } from "./candidate.ts";

const now = Date.parse("2026-01-02T10:00:00.000Z");

function message(patch: Partial<OrchestrationMessage> = {}): OrchestrationMessage {
  return {
    id: MessageId.makeUnsafe("assistant-1"),
    role: "assistant",
    text: "Implemented the retry budget and covered it with focused tests.",
    turnId: TurnId.makeUnsafe("turn-1"),
    streaming: false,
    source: "native",
    createdAt: new Date(now - 60_000).toISOString(),
    updatedAt: new Date(now - 30_000).toISOString(),
    ...patch,
  };
}

function thread(patch: Partial<OrchestrationThread> = {}): OrchestrationThread {
  return {
    id: ThreadId.makeUnsafe("thread-1"),
    projectId: ProjectId.makeUnsafe("project-1"),
    title: "Retry budget",
    modelSelection: { provider: "codex", model: "gpt-5-codex" },
    runtimeMode: "full-access",
    interactionMode: "default",
    branch: null,
    worktreePath: null,
    parentThreadId: null,
    createdAt: new Date(now - 600_000).toISOString(),
    updatedAt: new Date(now).toISOString(),
    latestTurn: null,
    handoff: null,
    messages: [
      message({
        id: MessageId.makeUnsafe("user-1"),
        role: "user",
        text: "Add a retry budget to the uploader.",
        turnId: TurnId.makeUnsafe("turn-1"),
      }),
      message(),
    ],
    session: {
      threadId: ThreadId.makeUnsafe("thread-1"),
      status: "ready",
      providerName: "codex",
      runtimeMode: "full-access",
      activeTurnId: null,
      lastError: null,
      updatedAt: new Date(now).toISOString(),
    },
    activities: [],
    proposedPlans: [],
    checkpoints: [],
    deletedAt: null,
    ...patch,
  };
}

function project(kind: OrchestrationProjectShell["kind"] = "project"): OrchestrationProjectShell {
  return {
    id: ProjectId.makeUnsafe("project-1"),
    kind,
    title: "Uploader",
    workspaceRoot: "/tmp/uploader",
    defaultModelSelection: null,
    scripts: [],
    isPinned: false,
    spaceId: SpaceId.makeUnsafe("space-1"),
    additionalFolders: [],
    createdAt: new Date(now - 600_000).toISOString(),
    updatedAt: new Date(now).toISOString(),
  };
}

function settlement(
  patch: {
    activeTurnId?: string | null;
    lastError?: string | null;
    status?: "ready" | "idle" | "running" | "interrupted" | "error";
    updatedAt?: string;
  } = {},
): OrchestrationEvent {
  return {
    type: "thread.session-set",
    payload: {
      threadId: ThreadId.makeUnsafe("thread-1"),
      session: {
        threadId: ThreadId.makeUnsafe("thread-1"),
        status: patch.status ?? "ready",
        providerName: "codex",
        runtimeMode: "full-access",
        activeTurnId:
          patch.activeTurnId === null ? null : TurnId.makeUnsafe(patch.activeTurnId ?? "turn-1"),
        lastError: patch.lastError ?? null,
        updatedAt: patch.updatedAt ?? new Date(now).toISOString(),
      },
    },
  } as unknown as OrchestrationEvent;
}

describe("project memory candidate", () => {
  it("builds bounded material from a settled project turn", () => {
    const candidate = projectMemoryCandidate({
      event: settlement({ activeTurnId: null }),
      thread: thread(),
      project: project(),
    });
    expect(candidate).toMatchObject({
      threadId: "thread-1",
      turnId: "turn-1",
      assistantMessageId: "assistant-1",
      title: "Retry budget",
    });
    expect(candidate?.newMaterial).toContain("User request:");
    expect(candidate?.newMaterial).toContain("Add a retry budget");
    expect(candidate?.newMaterial).toContain("Assistant outcome:");
  });

  it("ignores hubs, chats, and studios", () => {
    for (const kind of ["group", "chat", "studio"] as const) {
      expect(
        projectMemoryCandidate({
          event: settlement({ activeTurnId: null }),
          thread: thread(),
          project: project(kind),
        }),
      ).toBeNull();
    }
  });

  it("ignores turns that are still running or failed", () => {
    expect(
      projectMemoryCandidate({
        event: settlement({ activeTurnId: "turn-1" }),
        thread: thread(),
        project: project(),
      }),
    ).toBeNull();
    expect(
      projectMemoryCandidate({
        event: settlement({ activeTurnId: null, lastError: "Provider crashed" }),
        thread: thread(),
        project: project(),
      }),
    ).toBeNull();
    expect(
      projectMemoryCandidate({
        event: settlement({ activeTurnId: null, status: "interrupted" }),
        thread: thread(),
        project: project(),
      }),
    ).toBeNull();
  });

  it("skips subagent threads, empty answers, and stale answers", () => {
    expect(
      projectMemoryCandidate({
        event: settlement({ activeTurnId: null }),
        thread: thread({ parentThreadId: ThreadId.makeUnsafe("parent") }),
        project: project(),
      }),
    ).toBeNull();
    expect(
      projectMemoryCandidate({
        event: settlement({ activeTurnId: null }),
        thread: thread({ messages: [message({ text: "Done." })] }),
        project: project(),
      }),
    ).toBeNull();
    expect(
      projectMemoryCandidate({
        event: settlement({
          activeTurnId: null,
          updatedAt: new Date(now + 60 * 60_000).toISOString(),
        }),
        thread: thread(),
        project: project(),
      }),
    ).toBeNull();
  });
});
