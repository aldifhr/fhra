// FILE: EmptyLandingIdeaChips.tsx
// Purpose: Offer a few starter prompts under the blank-chat heading, leaning on the workspace
//          state (recent thread, pending changes) so an empty composer has a way in.
// Layer: Chat presentation
// Depends on: the curated idea list, the shared suggestion chip, and the chat locale.

import type { ThreadId } from "@fhra/contracts";

import { useTranslation } from "~/i18n";

import { emptyLandingIdeas } from "./emptyLandingIdeas.logic";
import { SuggestionChip } from "./SuggestionChip";

export function EmptyLandingIdeaChips({
  changedFileCount,
  recentThread,
  onOpenThread,
  onPickIdea,
}: {
  changedFileCount: number;
  recentThread: { readonly id: ThreadId; readonly title: string } | null;
  onOpenThread: (threadId: ThreadId) => void;
  onPickIdea: (prompt: string) => void;
}) {
  const { t } = useTranslation();

  return (
    <div className="flex flex-col items-center gap-2">
      <p className="text-ui-sm text-muted-foreground">{t("chat:emptyLandingIdeas_label")}</p>
      <div className="flex flex-wrap justify-center gap-2 [&_button:focus-visible]:ring-2 [&_button:focus-visible]:ring-ring/60 [&_button:focus-visible]:outline-none">
        {emptyLandingIdeas({ changedFileCount, recentThread }).map((idea) => (
          <SuggestionChip
            key={idea.id}
            onClick={() => {
              if (idea.kind === "thread") {
                onOpenThread(idea.threadId);
                return;
              }
              onPickIdea(t(idea.promptKey));
            }}
          >
            {/* A thread title can be long; the chip keeps the row on one line. */}
            <span className="block max-w-56 truncate">{t(idea.labelKey, idea.labelValues)}</span>
          </SuggestionChip>
        ))}
      </div>
    </div>
  );
}
