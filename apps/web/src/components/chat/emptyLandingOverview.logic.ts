// FILE: emptyLandingOverview.logic.ts
// Purpose: Pick what the home landing summarizes: the threads and chats touched recently and
//          the activity they carry, so the page opens on the last work rather than an input.
// Layer: Chat presentation logic

import type { ProjectId, ProjectKind } from "@fhra/contracts";

import type { SidebarThreadSummary } from "~/types";

export type LandingOverviewActivity = "running" | "waiting" | "background" | "idle";

export interface LandingOverviewCounts {
  readonly running: number;
  readonly waiting: number;
  readonly background: number;
}

/** A row is a project thread or a home chat; the overview lists the two separately. */
export type LandingOverviewScope = "thread" | "chat";

export type LandingOverviewProjectKindById = ReadonlyMap<ProjectId, ProjectKind>;

/** Rows each list shows before it stops; the page is a summary, not the sidebar. */
const MAX_OVERVIEW_THREADS = 4;

const SCOPE_PROJECT_KIND: Record<LandingOverviewScope, ProjectKind> = {
  thread: "project",
  chat: "chat",
};

/** The stamp a row sorts and reads by: the newest of the thread's own activity. */
export function landingOverviewActivityMs(thread: SidebarThreadSummary): number {
  return Math.max(
    Date.parse(thread.updatedAt ?? "") || 0,
    Date.parse(thread.latestUserMessageAt ?? "") || 0,
    Date.parse(thread.lastVisitedAt ?? "") || 0,
    Date.parse(thread.createdAt) || 0,
  );
}

/** The one thing a row calls out: the user's pending decision, live work, or neither. */
export function landingOverviewActivity(thread: SidebarThreadSummary): LandingOverviewActivity {
  if (thread.hasPendingApprovals || thread.hasPendingUserInput) return "waiting";
  if (thread.hasLiveTailWork) return "running";
  if (thread.pendingBackgroundWorkCount > 0) return "background";
  return "idle";
}

/**
 * Rows worth opening in one scope: live, titled, top-level entries of that scope's projects,
 * the most recent activity first. A thread whose project the map does not know yet stays out,
 * so a row never lands in the wrong list while the project list is still loading.
 */
export function selectOverviewThreads(
  threads: readonly SidebarThreadSummary[],
  projectKindById: LandingOverviewProjectKindById,
  scope: LandingOverviewScope,
  limit: number = MAX_OVERVIEW_THREADS,
): readonly SidebarThreadSummary[] {
  const projectKind = SCOPE_PROJECT_KIND[scope];
  return threads
    .filter(
      (thread) =>
        !thread.archivedAt &&
        thread.title.trim().length > 0 &&
        !thread.parentThreadId &&
        projectKindById.get(thread.projectId) === projectKind,
    )
    .toSorted((left, right) => landingOverviewActivityMs(right) - landingOverviewActivityMs(left))
    .slice(0, limit);
}

/** Counts every thread's state, so the strip stays right while the list stays short. */
export function summarizeOverviewActivity(
  threads: readonly SidebarThreadSummary[],
): LandingOverviewCounts {
  const counts = { running: 0, waiting: 0, background: 0 };
  for (const thread of threads) {
    if (thread.archivedAt) continue;
    const activity = landingOverviewActivity(thread);
    if (activity === "idle") continue;
    counts[activity] += 1;
  }
  return counts;
}
