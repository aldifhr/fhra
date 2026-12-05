// FILE: sendHubWorkerChoice.ts
// Purpose: A choice in a Hub task card is the reader's next message to that
//          task's worker thread, using the worker's own model and modes.
// Layer: Hub-only chat command helper
// Exports: sendHubWorkerChoice

import { MessageId, type ThreadId } from "@fhra/contracts";

import { newCommandId, randomUUID } from "~/lib/utils";
import { readNativeApi } from "~/nativeApi";
import { useStore } from "../../../store";

export async function sendHubWorkerChoice(threadId: ThreadId, text: string): Promise<void> {
  const api = readNativeApi();
  if (!api) throw new Error("The app is not connected to a server.");
  const shell = useStore.getState().threadShellById?.[threadId];
  if (!shell) throw new Error("This task's worker thread is not available.");
  if (shell.archivedAt) throw new Error("This task's worker thread is archived.");
  await api.orchestration.dispatchCommand({
    type: "thread.turn.start",
    commandId: newCommandId(),
    threadId,
    message: {
      messageId: MessageId.makeUnsafe(randomUUID()),
      role: "user",
      text,
      attachments: [],
    },
    modelSelection: shell.modelSelection,
    runtimeMode: shell.runtimeMode,
    interactionMode: shell.interactionMode,
    createdAt: new Date().toISOString(),
  });
}
