// FILE: ProjectPage.tsx
// Purpose: A project's own page (`/project/:projectId`): the sidebar keeps its panel, and the
//          main column opens on that project's overview — what its checkout holds, what its
//          threads are doing, and one chip to start the next chat here.
// Layer: Route surface
// Exports: ProjectPage
// Depends on: the project's own git status, the landing overview card (the same rows Home
//             reports), the sidebar sort and visibility rules, and the new-thread handler.

import { ProjectId } from "@fhra/contracts";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useMemo } from "react";

import { useAppSettings } from "~/appSettings";
import { RouteSurface, RouteSurfaceHeader } from "~/components/RouteSurface";
import { EmptyLandingOverview } from "~/components/chat/EmptyLandingOverview";
import { summarizeOverviewActivity } from "~/components/chat/emptyLandingOverview.logic";
import { resolveSidebarProjectRowLabel, sortThreadsForSidebar } from "~/components/Sidebar.logic";
import { CopyTextButton } from "~/components/ui/copyTextButton";
import { DiffStat } from "~/components/ui/diff-stat";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "~/components/ui/empty";
import { IconButton } from "~/components/ui/icon-button";
import { useHandleNewThread } from "~/hooks/useHandleNewThread";
import { useTranslation } from "~/i18n";
import { gitStatusQueryOptions } from "~/lib/gitReactQuery";
import { ChangesIcon, FolderOpenIcon, GitBranchIcon } from "~/lib/icons";
import { revealFolderInShell } from "~/lib/revealFolder";
import { projectThreadRouteTarget } from "~/lib/threadRoutes";
import { useStore } from "~/store";
import { createProjectSelector, createSidebarDisplayThreadsSelector } from "~/storeSelectors";

/** Selector identity is per project id, so a re-render never rebuilds the lookup. */
const NO_PROJECT_NAMES: ReadonlyMap<ProjectId, string> = new Map();

export function ProjectPage({ projectId }: { projectId: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { settings: appSettings } = useAppSettings();
  const { handleNewThread } = useHandleNewThread();
  const typedProjectId = useMemo(() => ProjectId.makeUnsafe(projectId), [projectId]);
  const selectProject = useMemo(() => createProjectSelector(typedProjectId), [typedProjectId]);
  const project = useStore(selectProject);
  const threadsHydrated = useStore((store) => store.threadsHydrated);
  // The page lists exactly the rows the panel does, so the two never disagree about
  // which threads a project has.
  const hideAutomationRunThreads = !appSettings.showAutomationRunThreads;
  const selectDisplayThreads = useMemo(
    () => createSidebarDisplayThreadsSelector({ hideAutomationRunThreads }),
    [hideAutomationRunThreads],
  );
  const displayThreads = useStore(selectDisplayThreads);
  const threads = useMemo(
    () =>
      sortThreadsForSidebar(
        displayThreads.filter((thread) => thread.projectId === typedProjectId),
        appSettings.sidebarThreadSortOrder,
        { attentionFirst: appSettings.sidebarThreadAttentionFirst },
      ),
    [
      appSettings.sidebarThreadAttentionFirst,
      appSettings.sidebarThreadSortOrder,
      displayThreads,
      typedProjectId,
    ],
  );
  const counts = useMemo(() => summarizeOverviewActivity(threads), [threads]);
  // A chat project keeps no checkout, so a branch and uncommitted files belong to a
  // project only; a missing project or a chat keeps the status read switched off.
  const reportsCheckout = project?.kind === "project";
  const { data: gitStatus } = useQuery(
    gitStatusQueryOptions(project?.cwd ?? null, reportsCheckout),
  );
  const checkoutBranch = reportsCheckout ? (gitStatus?.branch ?? null) : null;
  const changedFileCount = reportsCheckout ? (gitStatus?.workingTree.files.length ?? 0) : 0;
  const insertions = reportsCheckout ? (gitStatus?.workingTree.insertions ?? 0) : 0;
  const deletions = reportsCheckout ? (gitStatus?.workingTree.deletions ?? 0) : 0;

  if (!project) {
    // An unhydrated snapshot has no projects yet: keep the shell quiet instead of
    // announcing a project as missing before the list has arrived.
    return (
      <RouteSurface>
        <RouteSurfaceHeader />
        <Empty className="min-h-0 flex-1">
          {threadsHydrated ? (
            <EmptyHeader>
              <EmptyTitle>{t("workspace:project_notFound")}</EmptyTitle>
              <EmptyDescription>{t("workspace:project_notFoundDescription")}</EmptyDescription>
            </EmptyHeader>
          ) : null}
        </Empty>
      </RouteSurface>
    );
  }

  return (
    <RouteSurface>
      {/* The page names itself below, so the bar keeps just the sidebar controls. */}
      <RouteSurfaceHeader />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-[38rem] flex-col gap-8 px-6 pt-10 pb-24">
          <header className="flex min-w-0 flex-col gap-3 px-1">
            <p className="text-ui-xs font-medium tracking-[0.14em] text-muted-foreground uppercase">
              {project.kind === "project"
                ? t("workspace:projectOverview_kindProject")
                : t("workspace:projectOverview_kindChat")}
            </p>
            <div className="flex min-w-0 flex-col gap-2">
              <h1 className="truncate text-2xl font-semibold tracking-tight text-foreground">
                {resolveSidebarProjectRowLabel(project)}
              </h1>
              {/* The checkout the page describes, with the two ways out of it: the path on
                  the clipboard, and the folder in the file manager. */}
              <div className="flex min-w-0 items-center gap-1">
                <span
                  title={project.cwd}
                  className="truncate text-ui-xs text-muted-foreground select-text"
                >
                  {project.cwd}
                </span>
                <CopyTextButton
                  text={project.cwd}
                  label={t("workspace:path")}
                  iconOnly
                  className="shrink-0 text-muted-foreground"
                />
                <IconButton
                  label={t("workspace:revealFolder")}
                  tooltip={t("workspace:revealFolder")}
                  className="shrink-0 text-muted-foreground"
                  onClick={() => {
                    revealFolderInShell({ path: project.cwd });
                  }}
                >
                  <FolderOpenIcon className="size-3.5" aria-hidden="true" />
                </IconButton>
              </div>
            </div>
            {/* What the checkout holds right now: the branch it sits on, the files it left
                uncommitted, and how many threads the project carries. */}
            {checkoutBranch !== null || changedFileCount > 0 || threads.length > 0 ? (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-ui-xs text-muted-foreground">
                {checkoutBranch !== null ? (
                  <span className="flex min-w-0 items-center gap-1.5">
                    <GitBranchIcon className="size-3.5 shrink-0" aria-hidden="true" />
                    <span className="max-w-[16rem] truncate">{checkoutBranch}</span>
                  </span>
                ) : null}
                {changedFileCount > 0 ? (
                  <span className="flex items-center gap-1.5">
                    <ChangesIcon className="size-3.5 shrink-0" aria-hidden="true" />
                    <span className="tabular-nums">
                      {t("workspace:projectOverview_changedFiles", { count: changedFileCount })}
                    </span>
                    <DiffStat insertions={insertions} deletions={deletions} />
                  </span>
                ) : null}
                {threads.length > 0 ? (
                  <span className="tabular-nums">
                    {t("workspace:projectOverview_threads", { count: threads.length })}
                  </span>
                ) : null}
              </div>
            ) : null}
          </header>
          {/* The project's own threads: their titles, what still needs the user, and when
              each last moved, with one chip to start the next chat here. */}
          <EmptyLandingOverview
            className="max-w-none"
            threads={threads}
            chats={[]}
            counts={counts}
            projectNameById={NO_PROJECT_NAMES}
            changes={null}
            threadsLabel={t("workspace:sections_threads")}
            onOpenThread={(threadId) => {
              // The chat keeps the project in the URL: `/project/:projectId/thread/:threadId`.
              void navigate(projectThreadRouteTarget(typedProjectId, threadId));
            }}
            onNewChat={() => {
              // A new chat here stays on this page's project: the hook opens the nested
              // `/project/:projectId/thread/:threadId` for an ordinary project.
              void handleNewThread(typedProjectId);
            }}
          />
        </div>
      </div>
    </RouteSurface>
  );
}
