// FILE: SkipToTranscriptLink.tsx
// Purpose: First tab stop in the chat shell, jumping past the sidebar to the conversation.
// Layer: Web shell accessibility

import { useSyncExternalStore } from "react";
import { useTranslation } from "~/i18n";
import {
  focusChatTranscript,
  getChatTranscriptTargetAvailable,
  subscribeChatTranscriptTarget,
} from "~/lib/chatTranscriptTarget";

// Hidden until it takes keyboard focus, then pinned over the shell. This is a button
// rather than a `#hash` link: split panes mount two transcripts (so a shared element
// id would be invalid HTML), and the router owns the address bar.
export const SKIP_TO_TRANSCRIPT_CLASS_NAME = [
  "sr-only",
  "focus-visible:not-sr-only focus-visible:fixed focus-visible:top-3 focus-visible:left-3 focus-visible:z-50",
  "focus-visible:rounded-md focus-visible:border focus-visible:border-border",
  "focus-visible:bg-background focus-visible:px-3 focus-visible:py-2",
  "focus-visible:text-ui focus-visible:text-foreground",
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
  "focus-visible:ring-offset-2 focus-visible:ring-offset-background",
].join(" ");

export function SkipToTranscriptLink() {
  const { t } = useTranslation();
  // Only while a transcript can take focus: on the empty landing there is nothing
  // below the sidebar to skip to, and a control that does nothing is worse than none.
  const transcriptAvailable = useSyncExternalStore(
    subscribeChatTranscriptTarget,
    getChatTranscriptTargetAvailable,
    getChatTranscriptTargetAvailable,
  );
  if (!transcriptAvailable) {
    return null;
  }
  return (
    <button
      type="button"
      className={SKIP_TO_TRANSCRIPT_CLASS_NAME}
      onClick={() => {
        focusChatTranscript();
      }}
    >
      {t("chat:transcript_skipToConversation")}
    </button>
  );
}
