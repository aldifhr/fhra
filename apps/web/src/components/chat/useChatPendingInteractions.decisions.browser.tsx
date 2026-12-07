import { ApprovalRequestId, ThreadId, TurnId } from "@fhra/contracts";
import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, renderHook } from "vitest-browser-react";

import { resetComposerDraftStore } from "../../composerDraftStoreTestFixtures";
import { makeActivity, makeThread } from "../../storeTestFixtures";
import type { Thread } from "../../types";
import { useChatPendingInteractions } from "./useChatPendingInteractions";

const { dispatchCommand } = vi.hoisted(() => ({ dispatchCommand: vi.fn(async () => {}) }));
vi.mock("../../nativeApi", async (original) => ({
  ...(await original<typeof import("../../nativeApi")>()),
  readNativeApi: () => ({
    orchestration: { dispatchCommand, subscribeThread: vi.fn(async () => {}) },
  }),
}));

beforeEach(() => {
  dispatchCommand.mockClear();
});
afterEach(async () => {
  await cleanup();
  resetComposerDraftStore();
  vi.clearAllMocks();
});

const threadId = ThreadId.makeUnsafe("pending-decisions-thread");
const turnId = TurnId.makeUnsafe("pending-decisions-turn");
const requestId = ApprovalRequestId.makeUnsafe("pending-decisions-questions");
const createdAt = "2026-10-06T19:53:00.000Z";

const decisions = [
  {
    id: "scope",
    header: "Scope",
    question: "What should the plan target first?",
    options: [{ label: "Orchestration-first", description: "Focus on orchestration first" }],
  },
  {
    id: "compat",
    header: "Compat",
    question: "How strict should compatibility be?",
    options: [{ label: "Keep current envelope", description: "Preserve current wire format" }],
  },
];

function threadWithDecisions(): Thread {
  return makeThread({
    id: threadId,
    session: {
      provider: "codex",
      status: "running",
      orchestrationStatus: "running",
      activeTurnId: turnId,
      createdAt,
      updatedAt: createdAt,
    },
    latestTurn: {
      turnId,
      state: "running",
      requestedAt: createdAt,
      startedAt: createdAt,
      completedAt: null,
      assistantMessageId: null,
    },
    hasPendingUserInput: true,
    activities: [
      makeActivity({
        id: "pending-decisions-requested",
        kind: "user-input.requested",
        tone: "info",
        createdAt,
        sequence: 1,
        turnId,
        payload: { requestId, questions: decisions },
      }),
    ],
  });
}

function renderDecisions() {
  return renderHook(() =>
    useChatPendingInteractions({
      threadId,
      activeThread: threadWithDecisions(),
      runtimeMode: "approval-required",
      promptRef: { current: "" },
      setPrompt: () => undefined,
      setComposerCursor: () => undefined,
      setComposerTrigger: () => undefined,
      setComposerHighlightedItemId: () => undefined,
    }),
  );
}

it("submits every answer from any question when the card is complete", async () => {
  const { result } = await renderDecisions();
  act(() => {
    expect(
      result.current.onAdvanceActivePendingUserInput(
        {
          scope: { selectedOptionLabels: ["Orchestration-first"] },
          compat: { customAnswer: "Keep the current envelope" },
        },
        { allowSubmit: true },
      ),
    ).toBe(true);
  });

  await expect.poll(() => dispatchCommand.mock.calls.length).toBe(1);
  expect(dispatchCommand).toHaveBeenCalledWith(
    expect.objectContaining({
      type: "thread.user-input.respond",
      threadId,
      requestId,
      answers: {
        scope: "Orchestration-first",
        compat: "Keep the current envelope",
      },
    }),
  );
});

it("moves to the first unanswered question instead of submitting", async () => {
  const { result } = await renderDecisions();
  act(() => {
    expect(
      result.current.onAdvanceActivePendingUserInput({
        scope: { selectedOptionLabels: ["Orchestration-first"] },
      }),
    ).toBe(true);
  });

  expect(dispatchCommand).not.toHaveBeenCalled();
  expect(result.current.activePendingQuestionIndex).toBe(1);
});

it("never submits when the caller only navigates", async () => {
  const { result } = await renderDecisions();
  act(() => {
    expect(
      result.current.onAdvanceActivePendingUserInput(
        {
          scope: { selectedOptionLabels: ["Orchestration-first"] },
          compat: { selectedOptionLabels: ["Keep current envelope"] },
        },
        { allowSubmit: false },
      ),
    ).toBe(false);
  });

  expect(dispatchCommand).not.toHaveBeenCalled();
  expect(result.current.activePendingQuestionIndex).toBe(0);
});

it("sends only the answered questions through the partial path", async () => {
  const { result } = await renderDecisions();
  act(() => {
    result.current.onToggleActivePendingUserInputOption("scope", "Orchestration-first");
  });
  act(() => {
    expect(result.current.onSubmitActivePendingUserInputPartially()).toBe(true);
  });

  await expect.poll(() => dispatchCommand.mock.calls.length).toBe(1);
  expect(dispatchCommand).toHaveBeenCalledWith(
    expect.objectContaining({
      type: "thread.user-input.respond",
      requestId,
      answers: { scope: "Orchestration-first" },
    }),
  );
});

it("does not send an empty partial submission", async () => {
  const { result } = await renderDecisions();
  act(() => {
    expect(result.current.onSubmitActivePendingUserInputPartially()).toBe(false);
  });

  expect(dispatchCommand).not.toHaveBeenCalled();
});

it("jumps straight to a question picked from the chips", async () => {
  const { result } = await renderDecisions();
  act(() => {
    result.current.onSelectActivePendingUserInputQuestion(1);
  });

  expect(result.current.activePendingQuestionIndex).toBe(1);
  expect(result.current.activePendingProgress?.activeQuestion?.id).toBe("compat");
});
