// FILE: ChatEmptyStateHero.tsx
// Purpose: Render the centered empty-state masthead for blank transcripts.
// Layer: Chat presentation
// Depends on: the caller-supplied project display name.

import { useTranslation } from "~/i18n";

export const ChatEmptyStateHero = function ChatEmptyStateHero({
  projectName,
}: {
  projectName: string | undefined;
}) {
  const { t } = useTranslation();

  // Editorial masthead: a serif headline with a ruled byline, not a logo lockup. The
  // greeting above and the composer below carry the rest of the landing.
  return (
    <div className="flex flex-col items-center gap-5 select-none">
      <h1 className="font-display text-center text-[clamp(2.25rem,4.5vw,3.25rem)] leading-[0.95] font-normal tracking-[-0.01em] text-foreground">
        {t("chat:emptyState_letsBuild")}
      </h1>
      {projectName && (
        <span className="flex items-center gap-3 text-ui-sm text-muted-foreground">
          <span aria-hidden className="h-px w-8 bg-border" />
          <span className="max-w-[22rem] truncate italic">{projectName}</span>
          <span aria-hidden className="h-px w-8 bg-border" />
        </span>
      )}
    </div>
  );
};
