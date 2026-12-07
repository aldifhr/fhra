// FILE: ProjectPage.tsx
// Purpose: A project's own page (`/project/:projectId`): the sidebar keeps its panel, and the
//          main column opens on that project's desk — the checkout it sits on, the threads it
//          carries, and one way to start the next chat here.
// Layer: Route surface
// Exports: ProjectPage
// Depends on: the project's own git status, the landing overview's desk (the same rows Home
//             reports), the shared landing rail and section label, the sidebar sort and
//             visibility rules, and the new-thread handler.

import { ProjectId } from "@fhra/contracts";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useMemo } from "react";

import { useAppSettings } from "~/appSettings";
import { RouteSurface, RouteSurfaceHeader } from "~/components/RouteSurface";
import { COMPOSER_MAX_WIDTH_CLASS_NAME } from "~/components/chat/composerPickerStyles";
import { EmptyLandingOverview } from "~/components/chat/EmptyLandingOverview";
import { summarizeOverviewActivity } from "~/components/chat/emptyLandingOverview.logic";
import { LANDING_SECTION_LABEL_CLASS_NAME } from "~/components/chat/landingChrome";
import { LandingRail, LandingRailSection, LandingRailStat } from "~/components/chat/LandingRail";
import { resolveSidebarProjectRowLabel, sortThreadsForSidebar } from "~/components/Sidebar.logic";
import { Button } from "~/components/ui/button";
import { CopyTextButton } from "~/components/ui/copyTextButton";
import { DiffStat } from "~/components/ui/diff-stat";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "~/components/ui/empty";
import { IconButton } from "~/components/ui/icon-button";
import { useHandleNewThread } from "~/hooks/useHandleNewThread";
import { useTranslation } from "~/i18n";
import { gitStatusQueryOptions } from "~/lib/gitReactQuery";
import { FolderOpenIcon, GitBranchIcon, PlusIcon } from "~/lib/icons";
import { revealFolderInShell } from "~/lib/revealFolder";
import { projectThreadRouteTarget } from "~/lib/threadRoutes";
import { cn } from "~/lib/utils";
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
      {/* The gutter sits on the scroller, so a narrow pane keeps its edges while a wide
          one hands the column the same width Home's desk uses. */}
      <div className="min-h-0 flex-1 overflow-y-auto px-6">
        <div
          className={cn(
            "@container/landing mx-auto flex w-full flex-col gap-5 pt-10 pb-16",
            COMPOSER_MAX_WIDTH_CLASS_NAME,
          )}
        >
          {/* The page's own edges, not the sheet's: the eyebrow, name, path and New chat
              share one column edge with the sheet below. */}
          <header className="flex min-w-0 items-start justify-between gap-3">
            <div className="flex min-w-0 flex-col gap-2">
              <p className={LANDING_SECTION_LABEL_CLASS_NAME}>
                {project.kind === "project"
                  ? t("workspace:projectOverview_kindProject")
                  : t("workspace:projectOverview_kindChat")}
              </p>
              <h1
                title={resolveSidebarProjectRowLabel(project)}
                className="truncate font-display text-ui-xl leading-tight font-normal tracking-[-0.01em] text-foreground"
              >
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
            <Button
              variant="outline"
              size="sm"
              className="shrink-0"
              onClick={() => {
                // A new chat here stays on this page's project: the hook opens the nested
                // `/project/:projectId/thread/:threadId` for an ordinary project.
                void handleNewThread(typedProjectId);
              }}
            >
              <PlusIcon />
              {t("chat:emptyLandingOverview_newChat")}
            </Button>
          </header>
          <div
            className={cn(
              "grid grid-cols-1 overflow-hidden rounded-lg border border-border/60 bg-background/50 backdrop-blur-sm",
              "@[38rem]/landing:grid-cols-[minmax(0,1fr)_13.5rem]",
            )}
          >
            {/* The project's own threads: their titles, what still needs the user, and when
                each last moved. */}
            <EmptyLandingOverview
              layout="desk"
              threads={threads}
              chats={[]}
              counts={counts}
              projectNameById={NO_PROJECT_NAMES}
              threadsLabel={t("workspace:sections_threads")}
              onOpenThread={(threadId) => {
                // The chat keeps the project in the URL: `/project/:projectId/thread/:threadId`.
                void navigate(projectThreadRouteTarget(typedProjectId, threadId));
              }}
            />
            <LandingRail>
              <LandingRailSection
                id="project-checkout"
                label={t("chat:emptyLandingOverview_checkoutLabel")}
              >
                {checkoutBranch !== null ? (
                  <p className="flex min-w-0 items-center gap-2 text-ui-xs text-muted-foreground">
                    <GitBranchIcon className="size-3.5 shrink-0" aria-hidden="true" />
                    <span title={checkoutBranch} className="truncate">
                      {checkoutBranch}
                    </span>
                  </p>
                ) : null}
                <LandingRailStat
                  value={changedFileCount}
                  label={
                    <>
                      {t("chat:emptyLandingOverview_changedFiles", { count: changedFileCount })}
                      {changedFileCount > 0 ? (
                        <DiffStat insertions={insertions} deletions={deletions} />
                      ) : null}
                    </>
                  }
                />
                <LandingRailStat
                  value={threads.length}
                  label={t("chat:emptyLandingOverview_threads", { count: threads.length })}
                />
              </LandingRailSection>
            </LandingRail>
          </div>
        </div>
      </div>
    </RouteSurface>
  );
}
