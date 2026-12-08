// FILE: LandingThreadRow.tsx
// Purpose: One row of recent work, shared by Home's desk and a project page's card: the
//          thread's title, what state it is in, the project it belongs to, and when it moved.
// Layer: Chat presentation
// Depends on: the landing overview logic, relative-time labels, and the chat locale.
//
// `desk` is Home's flat row under a hairline, and `card` the rounded row a project page lists
// inside its card. The two differ only in their padding and hover fill.

import type { ThreadId } from "@fhra/contracts";
import type { ReactNode } from "react";

import { useTranslation } from "~/i18n";
import { formatRelativeTimeAgo } from "~/lib/relativeTime";
import { cn } from "~/lib/utils";
import type { SidebarThreadSummary } from "~/types";

import {
  landingOverviewActivity,
  type LandingOverviewAttention,
} from "./emptyLandingOverview.logic";

const ACTIVITY_LABEL_KEY: Record<LandingOverviewAttention, string> = {
  waiting: "chat:emptyLandingOverview_waitingForYou",
  running: "chat:emptyLandingOverview_running",
  background: "chat:emptyLandingOverview_inBackground",
};

// One hue per state, and only the state: structure stays on the neutral border and ink tokens,
// so a waiting row is the only warm thing on the page.
const ACTIVITY_DOT_CLASS: Record<LandingOverviewAttention, string> = {
  waiting: "bg-warning",
  running: "bg-info",
  background: "bg-muted-foreground/50",
};

const ACTIVITY_TEXT_CLASS: Record<LandingOverviewAttention, string> = {
  waiting: "text-warning",
  running: "text-info",
  background: "text-muted-foreground",
};

const ROW_CLASS: Record<LandingThreadRowVariant, string> = {
  card: "rounded-md px-2 py-2 hover:bg-muted/50",
  desk: "px-4 py-2.5 hover:bg-muted/40",
};

export type LandingThreadRowVariant = "card" | "desk";

export function LandingThreadRow({
  thread,
  projectName,
  variant,
  onOpen,
}: {
  thread: SidebarThreadSummary;
  /** The row's project, when the list knows a real one: a home chat carries no project. */
  projectName: string | undefined;
  variant: LandingThreadRowVariant;
  onOpen: (threadId: ThreadId) => void;
}) {
  const { t } = useTranslation();
  const activity = landingOverviewActivity(thread);
  const meta: ReactNode[] = [];
  if (activity !== "idle") {
    meta.push(
      <span key="activity" className={cn("shrink-0", ACTIVITY_TEXT_CLASS[activity])}>
        {t(ACTIVITY_LABEL_KEY[activity])}
      </span>,
    );
  }
  if (projectName) {
    if (meta.length > 0) {
      meta.push(
        <span key="separator" aria-hidden="true">
          ·
        </span>,
      );
    }
    meta.push(
      <span key="project" className="min-w-0 truncate">
        {projectName}
      </span>,
    );
  }

  return (
    <li>
      <button
        type="button"
        onClick={() => onOpen(thread.id)}
        className={cn(
          "group flex w-full min-w-0 items-center gap-3 text-left transition-colors duration-150 ease-out focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none motion-reduce:transition-none",
          ROW_CLASS[variant],
        )}
      >
        {activity !== "idle" ? (
          <span
            aria-hidden="true"
            className={cn("size-1.5 shrink-0 rounded-full", ACTIVITY_DOT_CLASS[activity])}
          />
        ) : variant === "desk" ? (
          // A quiet row keeps the dotted rows' mark column, so titles stay in one line.
          <span aria-hidden="true" className="size-1.5 shrink-0" />
        ) : null}
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="truncate text-ui text-foreground">{thread.title}</span>
          {meta.length > 0 ? (
            <span className="flex min-w-0 items-center gap-1 text-ui-xs text-muted-foreground">
              {meta}
            </span>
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
}
