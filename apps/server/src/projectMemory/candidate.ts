// FILE: projectMemory/candidate.ts
// Purpose: Decide whether a settled project thread turn is worth extracting into project memory,
//          and build the bounded text sent to the recap model.
// Layer: Server project memory (non-hub projects)
// Exports: projectMemoryCandidate.

import type {
  MessageId,
  OrchestrationEvent,
  OrchestrationProjectShell,
  OrchestrationThread,
  ThreadId,
  TurnId,
} from "@fhra/contracts";

/** A session-set event is only a settlement signal if it left the turn idle and healthy. */
const SETTLED_SESSION_STATUSES = new Set(["ready", "idle"]);
/** Assistant text must be recent relative to the settlement event to count for this turn. */
const MAX_SETTLEMENT_MESSAGE_AGE_MS = 15 * 60_000;
const MAX_USER_MATERIAL_CHARS = 2_000;
const MAX_ASSISTANT_MATERIAL_CHARS = 4_000;
const MIN_ASSISTANT_MATERIAL_CHARS = 24;

export interface ProjectMemoryCandidate {
  readonly threadId: ThreadId;
  readonly turnId: TurnId | null;
  readonly assistantMessageId: MessageId;
  readonly title: string;
  readonly newMaterial: string;
}

function visibleMessageText(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Only regular projects (not hubs, chats, or studios) get automatic memory.
 * The newest stable assistant answer is the settled turn's outcome; the last
 * user message before it is the request that produced it.
 */
export function projectMemoryCandidate(input: {
  readonly event: OrchestrationEvent;
  readonly thread: OrchestrationThread;
  readonly project: OrchestrationProjectShell;
}): ProjectMemoryCandidate | null {
  const { event, thread, project } = input;
  if (project.kind !== "project") return null;
  if (event.type !== "thread.session-set") return null;
  if (event.payload.threadId !== thread.id) return null;
  if (thread.parentThreadId != null) return null;

  const session = event.payload.session;
  if (session.activeTurnId !== null) return null;
  if (session.lastError !== null) return null;
  if (!SETTLED_SESSION_STATUSES.has(session.status)) return null;

  const settledAt = Date.parse(event.payload.session.updatedAt);
  if (!Number.isFinite(settledAt)) return null;

  let assistantIndex = -1;
  for (let index = thread.messages.length - 1; index >= 0; index -= 1) {
    const message = thread.messages[index]!;
    if (message.role !== "assistant" || message.streaming) continue;
    const text = visibleMessageText(message.text);
    if (text.length < MIN_ASSISTANT_MATERIAL_CHARS) continue;
    const updatedAt = Date.parse(message.updatedAt);
    if (!Number.isFinite(updatedAt) || settledAt - updatedAt > MAX_SETTLEMENT_MESSAGE_AGE_MS) {
      return null;
    }
    assistantIndex = index;
    break;
  }
  if (assistantIndex < 0) return null;
  const assistant = thread.messages[assistantIndex]!;

  let userText = "";
  for (let index = assistantIndex - 1; index >= 0; index -= 1) {
    const message = thread.messages[index]!;
    if (message.role !== "user") continue;
    userText = visibleMessageText(message.text);
    if (userText.length > 0) break;
  }

  const assistantText = visibleMessageText(assistant.text).slice(0, MAX_ASSISTANT_MATERIAL_CHARS);
  const newMaterial = [
    `Thread: ${thread.title}`,
    ...(userText.length > 0
      ? ["", "User request:", userText.slice(0, MAX_USER_MATERIAL_CHARS)]
      : []),
    "",
    "Assistant outcome:",
    assistantText,
  ].join("\n");

  return {
    threadId: thread.id,
    turnId: assistant.turnId,
    assistantMessageId: assistant.id,
    title: thread.title,
    newMaterial,
  };
}
