// FILE: ChatTranscriptAnnouncement.tsx
// Purpose: Tell screen readers when an answer starts and when it is ready.
// Layer: Chat transcript accessibility

import type { ThreadId } from "@fhra/contracts";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "~/i18n";
import type { ChatMessage } from "../../types";
import {
  resolveAssistantResponseSnapshot,
  resolveChatTranscriptAnnouncement,
  type AssistantResponseSnapshot,
  type ChatTranscriptAnnouncement as ChatTranscriptAnnouncementKind,
} from "./chatTranscriptAnnouncements.logic";

/**
 * One polite live region for the transcript. It announces the lifecycle of an answer
 * rather than its text: the rows themselves stay readable, and streaming a token into a
 * live region would speak every fragment of the answer.
 */
export function ChatTranscriptAnnouncement({
  threadId,
  messages,
}: {
  threadId: ThreadId;
  messages: readonly ChatMessage[];
}) {
  const { t } = useTranslation();
  const snapshot = useMemo(() => resolveAssistantResponseSnapshot(messages), [messages]);
  const [announcement, setAnnouncement] = useState<ChatTranscriptAnnouncementKind | null>(null);
  const baselineRef = useRef<{
    threadId: ThreadId;
    snapshot: AssistantResponseSnapshot;
  } | null>(null);

  useEffect(() => {
    const previous = baselineRef.current;
    baselineRef.current = { threadId, snapshot };
    // Opening a thread, or switching to another one, is the baseline rather than an
    // event: opening an old conversation must not replay its answers.
    if (!previous || previous.threadId !== threadId) {
      return;
    }
    const next = resolveChatTranscriptAnnouncement(previous.snapshot, snapshot);
    if (next) {
      setAnnouncement(next);
    }
  }, [threadId, snapshot]);

  return (
    <p role="status" aria-live="polite" aria-atomic="true" className="sr-only">
      {announcement === "responseStarted"
        ? t("chat:transcript_assistantResponding")
        : announcement === "responseFinished"
          ? t("chat:transcript_assistantResponseReady")
          : ""}
    </p>
  );
}
