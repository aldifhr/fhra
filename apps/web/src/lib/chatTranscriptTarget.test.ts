import { afterEach, describe, expect, it, vi } from "vitest";

import {
  focusChatTranscript,
  getChatTranscriptTargetAvailable,
  registerChatTranscriptTarget,
  subscribeChatTranscriptTarget,
} from "./chatTranscriptTarget";

describe("chatTranscriptTarget", () => {
  const cleanups: Array<() => void> = [];

  function register(focus: () => void = vi.fn()) {
    const unregister = registerChatTranscriptTarget({ focus });
    cleanups.push(unregister);
    return { focus, unregister };
  }

  afterEach(() => {
    // The registry is module state: leave no target or listener behind for the next test.
    for (const cleanup of cleanups.splice(0)) {
      cleanup();
    }
    expect(getChatTranscriptTargetAvailable()).toBe(false);
  });

  it("reports an available target only while a transcript is registered", () => {
    expect(getChatTranscriptTargetAvailable()).toBe(false);

    const { unregister } = register();
    expect(getChatTranscriptTargetAvailable()).toBe(true);

    unregister();
    expect(getChatTranscriptTargetAvailable()).toBe(false);
  });

  it("notifies subscribers when the target changes", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeChatTranscriptTarget(listener);
    cleanups.push(unsubscribe);

    const { unregister } = register();
    expect(listener).toHaveBeenCalledTimes(1);

    unregister();
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("focuses the registered target", () => {
    const { focus } = register();

    expect(focusChatTranscript()).toBe(true);
    expect(focus).toHaveBeenCalledTimes(1);
  });

  it("reports no focus without a mounted transcript", () => {
    expect(focusChatTranscript()).toBe(false);
  });

  it("keeps the newer target when an older pane unmounts after a handover", () => {
    const older = register();
    const newer = register();

    older.unregister();
    expect(getChatTranscriptTargetAvailable()).toBe(true);

    expect(focusChatTranscript()).toBe(true);
    expect(newer.focus).toHaveBeenCalledTimes(1);
    expect(older.focus).not.toHaveBeenCalled();
  });
});
