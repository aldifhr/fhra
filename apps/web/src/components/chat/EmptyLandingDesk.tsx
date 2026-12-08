// FILE: EmptyLandingDesk.tsx
// Purpose: Open Home as a desk rather than a hero: a quiet masthead over the day's work,
//          the question, then one sheet holding what needs the user beside today's tallies
//          and the checkout's uncommitted files. Home is a summary, so it offers no composer.
// Layer: Chat presentation
// Depends on: the overview list and rail, the greeting, the shared button and icon set, and
//             the chat locale.
//
// One sheet, two columns: the work leads on the left, and the day leans in a narrow rail on
// the right. Below the sheet's breakpoint the rail drops under the list, separated by the same
// hairline.

import type { ProjectId, ThreadId } from "@fhra/contracts";

import { useTranslation } from "~/i18n";
import { PlusIcon } from "~/lib/icons";
import { cn } from "~/lib/utils";
import type { SidebarThreadSummary } from "~/types";

import { EmptyLandingGreeting } from "./EmptyLandingGreeting";
import { EmptyLandingOverview } from "./EmptyLandingOverview";
import { type LandingOverviewCounts } from "./emptyLandingOverview.logic";
import { LandingRail, LandingRailSection, LandingRailStat } from "./LandingRail";
import { Button } from "../ui/button";

/** The rail's tallies, in the order the states resolve: a decision, live work, then background. */
const TODAY_STATS = [
  {
    key: "waiting",
    labelKey: "chat:emptyLandingOverview_waitingForYou",
    ink: "text-warning",
  },
  { key: "running", labelKey: "chat:emptyLandingOverview_running", ink: "text-info" },
  {
    key: "background",
    labelKey: "chat:emptyLandingOverview_inBackground",
    ink: "text-muted-foreground",
  },
] as const;

export function EmptyLandingDesk({
  attention = [],
  threads,
  chats,
  counts,
  projectNameById,
  changes,
  onOpenThread,
  onNewChat,
}: {
  /** Rows that want the user, are running, or work in the background, most urgent first. */
  attention?: readonly SidebarThreadSummary[];
  /** Project threads, most recent activity first. */
  threads: readonly SidebarThreadSummary[];
  /** Recent home chats, most recent activity first. */
  chats: readonly SidebarThreadSummary[];
  /** Every entry's state, so the rail stays right while the lists stay short. */
  counts: LandingOverviewCounts;
  /** Names only real projects: a home chat carries no project name. */
  projectNameById: ReadonlyMap<ProjectId, string>;
  /** The last work's uncommitted files, when its checkout has any. */
  changes: { readonly fileCount: number; readonly projectName: string } | null;
  onOpenThread: (threadId: ThreadId) => void;
  onNewChat: () => void;
}) {
  const { t } = useTranslation();
  const changedFileCount = changes?.fileCount ?? 0;

  return (
    // Home's width is the pane's own, measured here: a project page measures its own sheet.
    <div className="@container/landing flex w-full flex-col gap-5">
      {/* The page's own edges, not the sheet's: the masthead, the question and the sheet
          share one column edge, so nothing looks indented from the work below it. */}
      <header className="flex min-w-0 items-center justify-between gap-3">
        <EmptyLandingGreeting />
        <Button variant="outline" size="sm" className="shrink-0" onClick={onNewChat}>
          <PlusIcon />
          {t("chat:emptyLandingOverview_newChat")}
        </Button>
      </header>
      <h2
        data-testid="empty-landing-heading"
        className="font-display text-ui-xl leading-tight font-normal tracking-[-0.01em] text-balance text-foreground"
      >
        {t("chat:emptyState_whatToWorkOn")}
      </h2>
      <div
        className={cn(
          "grid grid-cols-1 overflow-hidden rounded-lg border border-border/60 bg-background/50 backdrop-blur-sm",
          "@[38rem]/landing:grid-cols-[minmax(0,1fr)_13.5rem]",
        )}
      >
        <EmptyLandingOverview
          layout="desk"
          attention={attention}
          threads={threads}
          chats={chats}
          counts={counts}
          projectNameById={projectNameById}
          onOpenThread={onOpenThread}
        />
        <LandingRail>
          <LandingRailSection
            id="empty-landing-today"
            label={t("chat:emptyLandingOverview_todayLabel")}
          >
            {TODAY_STATS.map(({ key, labelKey, ink }) => (
              <LandingRailStat key={key} value={counts[key]} label={t(labelKey)} ink={ink} />
            ))}
          </LandingRailSection>
          <LandingRailSection
            id="empty-landing-checkout"
            label={t("chat:emptyLandingOverview_checkoutLabel")}
          >
            <LandingRailStat
              value={changedFileCount}
              label={t("chat:emptyLandingOverview_changedFiles", { count: changedFileCount })}
            />
            {changes ? (
              <p className="truncate text-ui-xs text-muted-foreground/60">{changes.projectName}</p>
            ) : null}
          </LandingRailSection>
        </LandingRail>
      </div>
    </div>
  );
}
