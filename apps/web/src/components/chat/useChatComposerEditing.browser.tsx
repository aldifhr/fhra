// FILE: useChatComposerEditing.browser.tsx
// Purpose: Verifies plain text (the composer emoji picker's pick) lands in the draft at the
//   caret the reader left, with the caret moved past the inserted text.
// Layer: Browser hook test
// Depends on: vitest browser rendering helpers and the composer editing hook.

import type { ThreadId } from "@fhra/contracts";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { describe, expect, it } from "vitest";
import { renderHook } from "vitest-browser-react";

import type { ComposerTrigger } from "~/composer-logic";
import type { ComposerPromptEditorHandle } from "../ComposerPromptEditor";
import { useChatComposerEditing } from "./useChatComposerEditing";

const threadId = "thread-composer-emoji" as ThreadId;

function useComposerEditingHarness(initialPrompt: string, initialCursor: number) {
  const [prompt, setPrompt] = useState(initialPrompt);
  const [cursor, setCursor] = useState(initialCursor);
  const [trigger, setTrigger] = useState<ComposerTrigger | null>(null);
  const promptRef = useRef(initialPrompt);
  const composerEditorRef = useRef<ComposerPromptEditorHandle | null>(null);
  const pendingUserInputAnswersByRequestIdRef = useRef({});
  const [, setPendingUserInputAnswersByRequestId] = useState({});
  const [highlightedItemId, setComposerHighlightedItemId] = useState<string | null>(null);
  const { insertComposerText } = useChatComposerEditing({
    threadId,
    promptRef,
    activePendingProgress: null,
    activePendingUserInputKey: null,
    pendingUserInputAnswersByRequestIdRef,
    setPendingUserInputAnswersByRequestId,
    setPrompt,
    setComposerCursor: setCursor,
    setComposerTrigger: setTrigger,
    composerEditorRef,
    composerCursor: cursor,
    composerTerminalContexts: [],
    setComposerHighlightedItemId,
    setRestoredQueuedSourceProposedPlan: () => {},
    clearComposerDraftContent: () => {},
    scheduleComposerFocus: () => {},
  });
  return { prompt, cursor, trigger, highlightedItemId, insertComposerText };
}

describe("useChatComposerEditing insertComposerText", () => {
  it("inserts at the caret and moves it past the inserted emoji", async () => {
    const hook = await renderHook(() => useComposerEditingHarness("hip", 1));
    try {
      flushSync(() => hook.result.current.insertComposerText("😀"));
      expect(hook.result.current.prompt).toBe("h😀ip");
      // The caret sits after the emoji, which is two UTF-16 units long.
      expect(hook.result.current.cursor).toBe(3);
    } finally {
      await hook.unmount();
    }
  });

  it("appends at the end of the draft", async () => {
    const hook = await renderHook(() => useComposerEditingHarness("Ship it", 7));
    try {
      flushSync(() => hook.result.current.insertComposerText("🚀"));
      expect(hook.result.current.prompt).toBe("Ship it🚀");
      expect(hook.result.current.cursor).toBe(9);
    } finally {
      await hook.unmount();
    }
  });

  it("inserts into an empty draft and ignores an empty pick", async () => {
    const hook = await renderHook(() => useComposerEditingHarness("", 0));
    try {
      const insert = hook.result.current.insertComposerText;
      flushSync(() => insert(""));
      expect(hook.result.current.prompt).toBe("");
      expect(hook.result.current.cursor).toBe(0);

      flushSync(() => insert("🎉"));
      expect(hook.result.current.prompt).toBe("🎉");
      expect(hook.result.current.cursor).toBe(2);
    } finally {
      await hook.unmount();
    }
  });
});
