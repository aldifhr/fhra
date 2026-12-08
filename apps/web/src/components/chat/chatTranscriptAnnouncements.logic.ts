// FILE: chatTranscriptAnnouncements.logic.ts
// Purpose: Decide which assistant-response transitions the transcript announces to screen readers.
// Layer: Chat transcript accessibility logic

import type { ChatMessage } from "../../types";

/** The newest assistant message, whose streaming flag bounds the answer being written. */
export interface AssistantResponseSnapshot {
  messageId: string | null;
  streaming: boolean;
}

export type ChatTranscriptAnnouncement = "responseStarted" | "responseFinished";

const EMPTY_ASSISTANT_RESPONSE: AssistantResponseSnapshot = { messageId: null, streaming: false };

/**
 * Takes the newest assistant message by creation time instead of trusting array order:
 * a snapshot's messages carry provider and client-side rows whose order the transcript
 * itself re-sorts. A transcript with no answer yet reads as an empty response.
 */
export function resolveAssistantResponseSnapshot(
  messages: readonly ChatMessage[],
): AssistantResponseSnapshot {
  let messageId: string | null = null;
  let streaming = false;
  let createdAt = "";
  for (const message of messages) {
    if (message.role !== "assistant") continue;
    if (messageId !== null && message.createdAt < createdAt) continue;
    messageId = String(message.id);
    createdAt = message.createdAt;
    streaming = message.streaming === true;
  }
  return messageId === null ? EMPTY_ASSISTANT_RESPONSE : { messageId, streaming };
}

/**
 * Announces a response that starts streaming and the same response finishing. An answer
 * that arrives already complete is history (a loaded conversation, an import, a notice),
 * so it stays quiet: opening a thread must not replay its answers. Every announcement
 * needs its own transition, so the same sentence is never set twice in a row and the
 * live region can speak each one.
 */
export function resolveChatTranscriptAnnouncement(
  previous: AssistantResponseSnapshot,
  next: AssistantResponseSnapshot,
): ChatTranscriptAnnouncement | null {
  if (next.messageId === null) {
    return null;
  }
  const continuesPreviousAnswer = previous.streaming && previous.messageId === next.messageId;
  if (next.streaming) {
    return continuesPreviousAnswer ? null : "responseStarted";
  }
  return continuesPreviousAnswer ? "responseFinished" : null;
}
