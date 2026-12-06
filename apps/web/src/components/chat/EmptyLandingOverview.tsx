// FILE: EmptyLandingOverview.tsx
// Purpose: Fill the home landing with the last work instead of a composer: the recent project
//          threads and home chats, what still runs, and what the last checkout left uncommitted.
//          A project page reuses the same card for that project's own threads.
// Layer: Chat presentation
// Depends on: the overview logic, the shared chip and relative-time labels, and the chat locale.

import type { ProjectId, ThreadId } from "@fhra/contracts";

import { useTranslation } from "~/i18n";
import { formatRelativeTimeAgo } from "~/lib/relativeTime";
import { cn } from "~/lib/utils";
import type { SidebarThreadSummary } from "~/types";

import {
  landingOverviewActivity,
  type LandingOverviewActivity,
  type LandingOverviewCounts,
} from "./emptyLandingOverview.logic";
import { SuggestionChip } from "./SuggestionChip";

const ACTIVITY_LABEL_KEY: Record<Exclude<LandingOverviewActivity, "idle">, string> = {
  waiting: "chat:emptyLandingOverview_waitingForYou",
  running: "chat:emptyLandingOverview_running",
  background: "chat:emptyLandingOverview_inBackground",
};

const ACTIVITY_COUNT_KEY: Record<Exclude<LandingOverviewActivity, "idle">, string> = {
  waiting: "chat:emptyLandingOverview_waitingCount",
  running: "chat:emptyLandingOverview_runningCount",
  background: "chat:emptyLandingOverview_backgroundCount",
};

export function EmptyLandingOverview({
  threads,
  chats,
  counts,
  projectNameById,
  changes,
  threadsLabel,
  className,
  onOpenThread,
  onNewChat,
}: {
  /** Project threads, most recent activity first. */
  threads: readonly SidebarThreadSummary[];
  /** Recent home chats, most recent activity first. */
  chats: readonly SidebarThreadSummary[];
  /** Every entry's state, so the summary stays right while the lists stay short. */
  counts: LandingOverviewCounts;
  /** Names only real projects: a home chat carries no project name. */
  projectNameById: ReadonlyMap<ProjectId, string>;
  /** The last work's uncommitted files, when its checkout has any. */
  changes: { readonly fileCount: number; readonly projectName: string } | null;
  /** Names the thread list for a project page, which lists that project's own threads. */
  threadsLabel?: string | undefined;
  /** The card's own box: a full-width page hands it the column instead of 32rem. */
  className?: string | undefined;
  onOpenThread: (threadId: ThreadId) => void;
  onNewChat: () => void;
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

  const renderSection = (label: string, rows: readonly SidebarThreadSummary[], testId: string) =>
    rows.length > 0 ? (
      <div data-testid={testId} className="flex flex-col gap-1">
        <p className="px-1 text-ui-xs font-medium tracking-[0.14em] text-muted-foreground uppercase">
          {label}
        </p>
        <ul className="flex flex-col">
          {rows.map((thread) => {
            const activity = landingOverviewActivity(thread);
            const meta = [
              activity === "idle" ? null : t(ACTIVITY_LABEL_KEY[activity]),
              projectNameById.get(thread.projectId),
            ]
              .filter((part): part is string => Boolean(part))
              .join(" · ");

            return (
              <li key={thread.id}>
                <button
                  type="button"
                  onClick={() => onOpenThread(thread.id)}
                  className="flex w-full min-w-0 items-baseline gap-3 rounded-md px-2 py-1.5 text-left transition-colors duration-150 ease-out hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none motion-reduce:transition-none"
                >
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="truncate text-ui text-foreground">{thread.title}</span>
                    {meta ? (
                      <span className="truncate text-ui-xs text-muted-foreground">{meta}</span>
                    ) : null}
                  </span>
                  <span className="shrink-0 text-ui-xs text-muted-foreground tabular-nums">
                    {formatRelativeTimeAgo(
                      thread.latestUserMessageAt ?? thread.updatedAt ?? thread.createdAt,
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    ) : null;

  return (
    <div className={cn("flex w-full max-w-[32rem] flex-col gap-4", className)}>
      <div className="flex flex-col gap-3 overflow-hidden rounded-lg border border-border/70 bg-background/70 p-3 backdrop-blur-sm">
        {countLabels.length > 0 ? (
          <p
            data-testid="empty-landing-overview-activity"
            className="truncate text-ui-xs text-muted-foreground"
          >
            {countLabels.join(" · ")}
          </p>
        ) : null}
        {threads.length === 0 && chats.length === 0 ? (
          <p className="text-ui-sm text-muted-foreground">{t("chat:emptyLandingOverview_empty")}</p>
        ) : (
          <>
            {renderSection(
              threadsLabel ?? t("chat:emptyLandingOverview_threadsLabel"),
              threads,
              "empty-landing-overview-threads",
            )}
            {renderSection(
              t("chat:emptyLandingOverview_chatsLabel"),
              chats,
              "empty-landing-overview-chats",
            )}
          </>
        )}
        {changes && changes.fileCount > 0 ? (
          <p
            data-testid="empty-landing-overview-changes"
            className="text-ui-xs text-muted-foreground"
          >
            {t("chat:emptyLandingOverview_changes", {
              count: changes.fileCount,
              value0: changes.projectName,
            })}
          </p>
        ) : null}
      </div>
      <div className="flex justify-center">
        <SuggestionChip onClick={onNewChat}>
          {t("chat:emptyLandingOverview_newChat")}
        </SuggestionChip>
      </div>
    </div>
  );
}
