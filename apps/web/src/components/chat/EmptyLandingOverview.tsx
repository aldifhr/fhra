// FILE: EmptyLandingOverview.tsx
// Purpose: Fill the home landing with the last work instead of a composer: what needs the
//          user now, the recent project threads and home chats. A project page reuses the
//          same rows as the compact card for that project's threads.
// Layer: Chat presentation
// Depends on: the overview logic, the shared row, the shared chip and section label, and the
//             chat locale.
//
// `card` is the compact list a project page shows inside its own panel. `desk` is Home's
// column in the shared sheet: the same rows, wider, under hairline rules instead of a panel.

import type { ProjectId, ThreadId } from "@fhra/contracts";
import type { ReactNode } from "react";

import { useTranslation } from "~/i18n";
import { cn } from "~/lib/utils";
import type { SidebarThreadSummary } from "~/types";

import { type LandingOverviewCounts } from "./emptyLandingOverview.logic";
import { LANDING_SECTION_LABEL_CLASS_NAME } from "./landingChrome";
import { LandingThreadRow, type LandingThreadRowVariant } from "./LandingThreadRow";
import { SuggestionChip } from "./SuggestionChip";

const ACTIVITY_COUNT_KEY = {
  waiting: "chat:emptyLandingOverview_waitingCount",
  running: "chat:emptyLandingOverview_runningCount",
  background: "chat:emptyLandingOverview_backgroundCount",
} as const;

export type EmptyLandingOverviewLayout = "card" | "desk";

export function EmptyLandingOverview({
  layout = "card",
  attention = [],
  threads,
  chats,
  counts,
  projectNameById,
  threadsLabel,
  className,
  onOpenThread,
  onNewChat,
}: {
  /** `card` for a project page's panel, `desk` for Home's column in the shared sheet. */
  layout?: EmptyLandingOverviewLayout;
  /** Rows that want the user, are running, or work in the background, most urgent first. */
  attention?: readonly SidebarThreadSummary[];
  /** Project threads, most recent activity first. */
  threads: readonly SidebarThreadSummary[];
  /** Recent home chats, most recent activity first. */
  chats: readonly SidebarThreadSummary[];
  /** Every entry's state, so the summary stays right while the lists stay short. */
  counts: LandingOverviewCounts;
  /** Names only real projects: a home chat carries no project name. */
  projectNameById: ReadonlyMap<ProjectId, string>;
  /** Names the thread list for a project page, which lists that project's own threads. */
  threadsLabel?: string | undefined;
  /** The layout's own box: `desk` fills its column, `card` keeps 32rem. */
  className?: string | undefined;
  onOpenThread: (threadId: ThreadId) => void;
  /** The chip under the card; Home leaves it out because its masthead owns New chat. */
  onNewChat?: (() => void) | undefined;
}) {
  const { t } = useTranslation();

  const countLabels = (
    [
      { key: "waiting", count: counts.waiting },
      { key: "running", count: counts.running },
      { key: "background", count: counts.background },
    ] as const
  )
    .filter((entry) => entry.count > 0)
    .map((entry) => t(ACTIVITY_COUNT_KEY[entry.key], { count: entry.count }));

  const renderSection = (
    label: ReactNode,
    rows: readonly SidebarThreadSummary[],
    testId: string,
    variant: LandingThreadRowVariant,
  ) =>
    rows.length > 0 ? (
      <section
        data-testid={testId}
        className={variant === "desk" ? "flex flex-col gap-1 py-3" : "flex flex-col gap-1"}
      >
        <h3
          className={cn(
            "flex items-center gap-1.5",
            variant === "desk" ? "px-4" : "px-2",
            LANDING_SECTION_LABEL_CLASS_NAME,
          )}
        >
          {label}
        </h3>
        <ul className="flex flex-col">
          {rows.map((thread) => (
            <LandingThreadRow
              key={thread.id}
              thread={thread}
              projectName={projectNameById.get(thread.projectId)}
              variant={variant}
              onOpen={onOpenThread}
            />
          ))}
        </ul>
      </section>
    ) : null;

  const attentionLabel = (
    <>
      <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-warning" />
      {t("chat:emptyLandingOverview_attentionLabel")}
    </>
  );
  const resolvedThreadsLabel = threadsLabel ?? t("chat:emptyLandingOverview_threadsLabel");
  const chatsLabel = t("chat:emptyLandingOverview_chatsLabel");

  if (layout === "desk") {
    const hasRows = attention.length > 0 || threads.length > 0 || chats.length > 0;
    return (
      <div className={cn("flex w-full flex-col", className)}>
        <div className="flex flex-col divide-y divide-border/60">
          {renderSection(attentionLabel, attention, "empty-landing-overview-attention", "desk")}
          {renderSection(resolvedThreadsLabel, threads, "empty-landing-overview-threads", "desk")}
          {renderSection(chatsLabel, chats, "empty-landing-overview-chats", "desk")}
          {hasRows ? null : (
            <p className="px-4 py-4 text-ui-sm text-muted-foreground">
              {t("chat:emptyLandingOverview_empty")}
            </p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className={cn("flex w-full max-w-[32rem] flex-col gap-3", className)}>
      <div className="flex flex-col overflow-hidden rounded-lg border border-border/70 bg-background/70 backdrop-blur-sm">
        {attention.length > 0 || countLabels.length > 0 ? (
          <div className="flex flex-col gap-1 border-b border-border/60 p-3">
            <div className="flex min-w-0 items-baseline justify-between gap-3 px-2 pb-0.5">
              <h3 className={LANDING_SECTION_LABEL_CLASS_NAME}>
                {t("chat:emptyLandingOverview_attentionLabel")}
              </h3>
              {countLabels.length > 0 ? (
                <p
                  data-testid="empty-landing-overview-activity"
                  className="truncate text-ui-xs text-muted-foreground tabular-nums"
                >
                  {countLabels.join(" · ")}
                </p>
              ) : null}
            </div>
            {renderSection(null, attention, "empty-landing-overview-attention", "card")}
          </div>
        ) : null}
        {threads.length > 0 || chats.length > 0 ? (
          <div className="flex flex-col gap-4 p-3">
            {renderSection(resolvedThreadsLabel, threads, "empty-landing-overview-threads", "card")}
            {renderSection(chatsLabel, chats, "empty-landing-overview-chats", "card")}
          </div>
        ) : attention.length === 0 ? (
          <p className="p-3 text-ui-sm text-muted-foreground">
            {t("chat:emptyLandingOverview_empty")}
          </p>
        ) : null}
      </div>
      {onNewChat ? (
        <div className="flex justify-center">
          <SuggestionChip onClick={onNewChat}>
            {t("chat:emptyLandingOverview_newChat")}
          </SuggestionChip>
        </div>
      ) : null}
    </div>
  );
}
