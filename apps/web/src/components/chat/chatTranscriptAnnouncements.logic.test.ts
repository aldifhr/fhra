import { describe, expect, it } from "vitest";

import type { ChatMessage } from "../../types";
import {
  resolveAssistantResponseSnapshot,
  resolveChatTranscriptAnnouncement,
  type AssistantResponseSnapshot,
} from "./chatTranscriptAnnouncements.logic";

function message(overrides: Partial<ChatMessage> & Pick<ChatMessage, "id" | "role">): ChatMessage {
  return {
    text: "",
    createdAt: "2026-01-01T00:00:00.000Z",
    streaming: false,
    ...overrides,
  } as ChatMessage;
}

describe("resolveAssistantResponseSnapshot", () => {
  it("reads an empty response before the assistant answers", () => {
    expect(resolveAssistantResponseSnapshot([])).toEqual({ messageId: null, streaming: false });
    expect(
      resolveAssistantResponseSnapshot([message({ id: "u1" as ChatMessage["id"], role: "user" })]),
    ).toEqual({ messageId: null, streaming: false });
  });

  it("takes the newest assistant message in creation order, ignoring array order", () => {
    const older = message({
      id: "a1" as ChatMessage["id"],
      role: "assistant",
      createdAt: "2026-01-01T00:00:01.000Z",
    });
    const newer = message({
      id: "a2" as ChatMessage["id"],
      role: "assistant",
      createdAt: "2026-01-01T00:00:02.000Z",
      streaming: true,
    });

    expect(resolveAssistantResponseSnapshot([newer, older])).toEqual({
      messageId: "a2",
      streaming: true,
    });
  });

  it("reports the streaming flag of the newest answer only", () => {
    const settled = message({
      id: "a1" as ChatMessage["id"],
      role: "assistant",
      createdAt: "2026-01-01T00:00:01.000Z",
      streaming: true,
    });
    const answered = message({
      id: "a2" as ChatMessage["id"],
      role: "assistant",
      createdAt: "2026-01-01T00:00:02.000Z",
    });

    expect(resolveAssistantResponseSnapshot([settled, answered])).toEqual({
      messageId: "a2",
      streaming: false,
    });
  });
});

describe("resolveChatTranscriptAnnouncement", () => {
  const empty: AssistantResponseSnapshot = { messageId: null, streaming: false };
  const streamingFirst: AssistantResponseSnapshot = { messageId: "a1", streaming: true };
  const settledFirst: AssistantResponseSnapshot = { messageId: "a1", streaming: false };

  it("stays silent while nothing changes", () => {
    expect(resolveChatTranscriptAnnouncement(empty, empty)).toBeNull();
    expect(resolveChatTranscriptAnnouncement(streamingFirst, streamingFirst)).toBeNull();
    expect(resolveChatTranscriptAnnouncement(settledFirst, settledFirst)).toBeNull();
  });

  it("announces a conversation's first answer and its finish", () => {
    expect(resolveChatTranscriptAnnouncement(empty, streamingFirst)).toBe("responseStarted");
    expect(resolveChatTranscriptAnnouncement(streamingFirst, settledFirst)).toBe(
      "responseFinished",
    );
  });

  it("announces the next answer starting", () => {
    expect(
      resolveChatTranscriptAnnouncement(settledFirst, { messageId: "a2", streaming: true }),
    ).toBe("responseStarted");
    expect(
      resolveChatTranscriptAnnouncement(streamingFirst, { messageId: "a2", streaming: true }),
    ).toBe("responseStarted");
  });

  it("announces a resumed stream for the same answer", () => {
    expect(resolveChatTranscriptAnnouncement(settledFirst, streamingFirst)).toBe("responseStarted");
  });

  it("stays silent for answers that arrive already complete", () => {
    // A loaded conversation, an import, or an automation notice is history, not a turn.
    expect(
      resolveChatTranscriptAnnouncement(settledFirst, { messageId: "a2", streaming: false }),
    ).toBeNull();
    expect(resolveChatTranscriptAnnouncement(empty, settledFirst)).toBeNull();
  });
});
