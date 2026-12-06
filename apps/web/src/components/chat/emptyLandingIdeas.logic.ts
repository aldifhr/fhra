// FILE: emptyLandingIdeas.logic.ts
// Purpose: Curate the starting prompts the blank-chat landing offers, leaning on what the
//          workspace already knows: a recent thread to continue and pending file changes.
// Layer: Chat presentation logic

import type { ThreadId } from "@fhra/contracts";

import type { ComposerThreadMentionSource } from "~/types";

export type EmptyLandingIdea =
  | {
      readonly kind: "thread";
      readonly id: string;
      readonly labelKey: string;
      readonly labelValues: Record<string, string>;
      readonly threadId: ThreadId;
    }
  | {
      readonly kind: "prompt";
      readonly id: string;
      readonly labelKey: string;
      readonly labelValues?: Record<string, unknown>;
      readonly promptKey: string;
    };

export interface EmptyLandingIdeaContext {
  /** Files with uncommitted edits; zero hides the review idea. */
  readonly changedFileCount: number;
  /** The thread the user touched last, when there is one to go back to. */
  readonly recentThread: { readonly id: ThreadId; readonly title: string } | null;
}

/** Four chips fit one row on a normal pane; past that the row reads as a menu. */
const MAX_LANDING_IDEAS = 4;

/** Project-scoped drafts: prompts that assume code, history, and tests to look at. */
const PROJECT_IDEAS: readonly EmptyLandingIdea[] = [
  {
    kind: "prompt",
    id: "explain-codebase",
    labelKey: "chat:emptyLandingIdea_explainCodebase",
    promptKey: "chat:emptyLandingIdea_explainCodebasePrompt",
  },
  {
    kind: "prompt",
    id: "fix-bug",
    labelKey: "chat:emptyLandingIdea_fixBug",
    promptKey: "chat:emptyLandingIdea_fixBugPrompt",
  },
  {
    kind: "prompt",
    id: "write-tests",
    labelKey: "chat:emptyLandingIdea_writeTests",
    promptKey: "chat:emptyLandingIdea_writeTestsPrompt",
  },
];

export function emptyLandingIdeas(context: EmptyLandingIdeaContext): readonly EmptyLandingIdea[] {
  const ideas: EmptyLandingIdea[] = [];

  if (context.recentThread) {
    ideas.push({
      kind: "thread",
      id: "continue-thread",
      labelKey: "chat:emptyLandingIdea_continueThread",
      labelValues: { value0: context.recentThread.title },
      threadId: context.recentThread.id,
    });
  }

  if (context.changedFileCount > 0) {
    ideas.push({
      kind: "prompt",
      id: "review-changes",
      labelKey: "chat:emptyLandingIdea_reviewChangedFiles",
      labelValues: { count: context.changedFileCount },
      promptKey: "chat:emptyLandingIdea_reviewChangesPrompt",
    });
  }

  ideas.push(...PROJECT_IDEAS);
  return ideas.slice(0, MAX_LANDING_IDEAS);
}

/**
 * The most recently touched live thread other than the one on screen. Recency follows the
 * sidebar's own signals: last visit, then the latest user message, then creation.
 */
export function resolveContinueThread(
  threads: readonly ComposerThreadMentionSource[],
  currentThreadId: ThreadId | null,
): { readonly id: ThreadId; readonly title: string } | null {
  let best: ComposerThreadMentionSource | null = null;
  let bestAt = -1;
  for (const thread of threads) {
    if (thread.id === currentThreadId || thread.archivedAt) continue;
    if (thread.title.trim().length === 0) continue;
    const at = Math.max(
      Date.parse(thread.lastVisitedAt ?? "") || 0,
      Date.parse(thread.latestUserMessageAt ?? "") || 0,
      Date.parse(thread.createdAt) || 0,
    );
    if (at > bestAt) {
      best = thread;
      bestAt = at;
    }
  }
  return best ? { id: best.id, title: best.title } : null;
}
