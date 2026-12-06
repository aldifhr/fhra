// FILE: chatTranscriptTarget.ts
// Purpose: Hand the mounted transcript scroll container to shell controls that focus it.
// Layer: Web shell accessibility

/**
 * The transcript scroll container belongs to the virtualized list inside
 * MessagesTimeline, so the chat shell's "skip to conversation" control cannot reach it
 * by ref. The mounted container registers itself here and the control reads the
 * registry through `useSyncExternalStore`.
 */
export interface ChatTranscriptFocusTarget {
  focus: () => void;
}

/**
 * The transcript reads as a named region, and it accepts focus so the shell's skip
 * control lands on the conversation instead of walking the transcript from the top.
 */
export const CHAT_TRANSCRIPT_REGION_PROPS = {
  role: "region",
  tabIndex: -1,
} as const;

type Listener = () => void;

const listeners = new Set<Listener>();
let focusTarget: ChatTranscriptFocusTarget | null = null;

function emitChange(): void {
  for (const listener of listeners) {
    listener();
  }
}

/**
 * Registers the mounted transcript container and returns its unregister callback.
 * The callback only clears the target while it is still the registered one, so a pane
 * that unmounts after another pane has taken over cannot drop the newer target.
 */
export function registerChatTranscriptTarget(target: ChatTranscriptFocusTarget): () => void {
  focusTarget = target;
  emitChange();
  return () => {
    if (focusTarget !== target) {
      return;
    }
    focusTarget = null;
    emitChange();
  };
}

export function subscribeChatTranscriptTarget(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Stable snapshot: the shell only asks whether a transcript can take focus. */
export function getChatTranscriptTargetAvailable(): boolean {
  return focusTarget !== null;
}

/** Moves focus into the transcript; false when no transcript is mounted. */
export function focusChatTranscript(): boolean {
  const target = focusTarget;
  if (!target) {
    return false;
  }
  target.focus();
  return true;
}
