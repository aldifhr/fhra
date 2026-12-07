// FILE: _chat.hubs.index.tsx
// Purpose: The Hubs route — the surface's own page: a directory of every active hub,
//          one card per hub with its coordinator identity and live status, each opening
//          that hub's coordinator chat, plus a New hub action. Hubs are explicit, never
//          auto-created. Legacy /groups and /studio links redirect here.
// Layer: Routing
// Depends on: hub project lookup, the hub new-chat hook, the shared route chrome, and the
//             per-hub summaries that say whether a hub is set up yet.

import type { ProjectAgentSummary, ProjectId } from "@fhra/contracts";
import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";

import { useAppSettings } from "../appSettings";
import { GROUPS_ON } from "../betaFeatures";
import { resolveCoordinatorAppearance } from "../components/chat/group/coordinatorAppearance";
import {
  HUB_STATUS_PRESENTATION,
  resolveHubCoordinatorTone,
} from "../components/chat/group/hubStatusPresentation";
import { GroupSettingsDialog } from "../components/chat/group/GroupSettingsDialog";
import { useProjectAgentSummaries } from "../components/chat/project/useProjectAgentSummaries";
import { HubsEmptyState } from "../components/HubsEmptyState";
import { RenameDialog } from "../components/RenameDialog";
import { RouteInsetSurface } from "../components/RouteInsetSurface";
import { RouteSurface, RouteSurfaceHeader } from "../components/RouteSurface";
import { resolveSidebarProjectRowLabel } from "../components/Sidebar.logic";
import { resolveGroupsListEmptyState } from "../components/SidebarGroupsSurface.logic";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Skeleton } from "../components/ui/skeleton";
import { StatusDot } from "../components/ui/status-chip";
import { useTranslation } from "../i18n";
import { collectGroupProjectIds, createGroupProject } from "../lib/groupProjects";
import {
  AddPlusIcon,
  ChevronRightIcon,
  FolderIcon,
  GoalIcon,
  MessageCircleIcon,
} from "../lib/icons";
import { cn } from "../lib/utils";
import { useStore } from "../store";
import type { Project } from "../types";
import { useWorkspacePathsStore } from "../workspacePathsStore";

export const Route = createFileRoute("/_chat/hubs/")({
  // If the shared feature policy disables Hubs, direct and legacy links return home.
  beforeLoad: () => {
    if (!GROUPS_ON) {
      throw redirect({ to: "/", replace: true });
    }
  },
  component: HubsRouteView,
});

// One card in the directory: the app's flat card material (hairline border, faint fill),
// so a hub reads as a place to enter rather than a settings row.
const HUB_CARD_CLASS_NAME =
  "group flex h-full w-full min-w-0 flex-col gap-3 rounded-xl border border-[color:var(--color-border)] bg-card/40 p-3.5 text-left outline-none transition-colors hover:border-[color:var(--color-border-focus)] hover:bg-[var(--color-background-elevated-secondary)] focus-visible:ring-2 focus-visible:ring-[color:var(--color-border-focus)] focus-visible:ring-offset-1 focus-visible:ring-offset-background";

function HubsRouteView() {
  const { t } = useTranslation();

  const navigate = useNavigate();
  const { settings: appSettings } = useAppSettings();
  const projects = useStore((state) => state.projects);
  const threadsHydrated = useStore((state) => state.threadsHydrated);
  const homeDir = useWorkspacePathsStore((state) => state.homeDir);
  const chatWorkspaceRoot = useWorkspacePathsStore((state) => state.chatWorkspaceRoot);
  const studioWorkspaceRoot = useWorkspacePathsStore((state) => state.studioWorkspaceRoot);
  const groupsWorkspaceRoot = useWorkspacePathsStore((state) => state.groupsWorkspaceRoot);
  const { summariesByProjectId } = useProjectAgentSummaries();
  const [newHubDialogOpen, setNewHubDialogOpen] = useState(false);
  // The name step only carries the title into setup: setup creates the hub when
  // it saves, so canceling setup never leaves a half-created hub behind.
  const [pendingHubName, setPendingHubName] = useState<string | null>(null);

  const groupProjectIds = useMemo(
    () =>
      collectGroupProjectIds(projects, {
        homeDir,
        chatWorkspaceRoot,
        studioWorkspaceRoot,
        groupsWorkspaceRoot,
      }),
    [projects, homeDir, chatWorkspaceRoot, studioWorkspaceRoot, groupsWorkspaceRoot],
  );
  // Archived hubs keep their own section in the sidebar; this page lists active hubs.
  // The archived flag lives on the hub's summary, not on the project shell.
  const hubs = useMemo(
    () =>
      projects.filter(
        (project) =>
          groupProjectIds.has(project.id) &&
          summariesByProjectId.get(project.id)?.archivedAt == null,
      ),
    [projects, groupProjectIds, summariesByProjectId],
  );
  const emptyState = resolveGroupsListEmptyState({
    threadsHydrated,
    groupCount: hubs.length,
  });

  // A hidden Hubs tab must not be reachable through a direct link either: the route
  // owns the redirect, so the sidebar does not also bounce hidden-section views.
  const groupsSectionVisible = appSettings.showGroupsSection;
  useEffect(() => {
    if (!groupsSectionVisible) {
      void navigate({ to: "/", replace: true });
    }
  }, [navigate, groupsSectionVisible]);

  const openHub = (projectId: ProjectId) => {
    void navigate({ to: "/hub/$hubId", params: { hubId: projectId } });
  };

  const createHub = async (title: string) => {
    const trimmed = title.trim();
    if (trimmed.length === 0) return;
    setPendingHubName(trimmed);
  };

  const newHubDialog = (
    <>
      <RenameDialog
        open={newHubDialogOpen}
        title={t("workspace:newHub")}
        description={t("workspace:createAHubContainerForCoordinatedWork")}
        initialValue=""
        placeholder={t("workspace:hubName")}
        saveLabel={t("workspace:createHub")}
        onOpenChange={setNewHubDialogOpen}
        onSave={createHub}
      />
      {pendingHubName !== null ? (
        <GroupSettingsDialog
          key="new-hub"
          open
          mode="onboarding"
          projectId={null}
          projectName={pendingHubName}
          workspacePath=""
          defaultModelSelection={null}
          createProject={(name) => createGroupProject({ title: name })}
          onOpenChange={(open) => {
            if (!open) setPendingHubName(null);
          }}
          onSaved={(overview) => {
            setPendingHubName(null);
            void navigate({
              to: "/hub/$hubId",
              params: { hubId: overview.projectId },
              search: {},
            });
          }}
        />
      ) : null}
    </>
  );

  if (!groupsSectionVisible) {
    return null;
  }

  return (
    <RouteInsetSurface>
      <RouteSurface>
        {/* The page names itself below, so the bar keeps just the sidebar controls. */}
        <RouteSurfaceHeader />

        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto flex w-full max-w-5xl flex-col gap-8 px-6 pt-10 pb-24">
            <header className="flex flex-wrap items-end justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-2xl font-semibold tracking-tight text-foreground">
                    {t("common:hubs")}
                  </h1>
                  {emptyState === "loading" ? null : (
                    <Badge
                      variant="outline"
                      className="rounded-full px-2 font-normal tracking-normal text-muted-foreground tabular-nums"
                    >
                      {hubs.length}
                    </Badge>
                  )}
                </div>
                <p className="mt-1.5 max-w-xl text-ui leading-relaxed text-muted-foreground">
                  {emptyState === "loading"
                    ? t("workspace:loadingHubs")
                    : t("workspace:hubsPageDescription")}
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={!groupsWorkspaceRoot}
                onClick={() => setNewHubDialogOpen(true)}
              >
                <AddPlusIcon className="size-3.5" aria-hidden="true" />
                {t("workspace:newHub")}
              </Button>
            </header>

            {emptyState === "loading" ? (
              <HubsListSkeleton />
            ) : emptyState === "no-groups" ? (
              <HubsEmptyState
                canCreate={groupsWorkspaceRoot !== null}
                onCreate={() => setNewHubDialogOpen(true)}
              />
            ) : (
              <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {hubs.map((project) => (
                  <li key={project.id} className="min-w-0">
                    <HubDirectoryCard
                      project={project}
                      summary={summariesByProjectId.get(project.id) ?? null}
                      onOpen={() => openHub(project.id)}
                    />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </RouteSurface>

      {newHubDialog}
    </RouteInsetSurface>
  );
}

// One hub in the directory: who it is (coordinator glyph and name), what it is doing
// right now (status dot, or the setup prompt), and how much lives inside it.
function HubDirectoryCard({
  project,
  summary,
  onOpen,
}: {
  readonly project: Project;
  readonly summary: ProjectAgentSummary | null;
  readonly onOpen: () => void;
}) {
  const { t } = useTranslation();
  const appearance = resolveCoordinatorAppearance({
    coordinatorIcon: summary?.coordinatorIcon,
    coordinatorColor: summary?.coordinatorColor,
  });
  const Glyph = appearance.Icon;
  const label = resolveSidebarProjectRowLabel(project);
  const configured = summary !== null && summary.configured && summary.coordinatorThreadId !== null;
  const needsYouCount = summary?.needsYouThreadIds?.length ?? 0;
  const threadCount = summary?.memberThreadIds?.length ?? 0;
  const linkedProjectCount = summary?.linkedProjectIds?.length ?? 0;
  const status =
    summary !== null && configured
      ? HUB_STATUS_PRESENTATION[resolveHubCoordinatorTone(summary)]
      : null;
  const hasMeta = threadCount > 0 || linkedProjectCount > 0 || summary?.hasGoal === true;

  return (
    <button
      type="button"
      aria-label={
        configured
          ? t("workspace:open", { value0: label })
          : t("workspace:setUpCoordinatorFor", { value0: label })
      }
      className={HUB_CARD_CLASS_NAME}
      onClick={onOpen}
    >
      <span className="flex w-full min-w-0 items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-[var(--color-background-button-secondary)]">
          <Glyph className={cn("size-4", appearance.iconClassName)} aria-hidden="true" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex min-w-0 items-center gap-2">
            <span className="truncate text-ui font-medium text-foreground">{label}</span>
            {needsYouCount > 0 ? (
              <Badge variant="warning" size="sm" className="shrink-0">
                {t("workspace:needsYou")}
              </Badge>
            ) : null}
          </span>
          <span className="flex min-w-0 items-center gap-1.5 text-ui-xs text-muted-foreground">
            {status ? (
              <StatusDot aria-hidden="true" className={status.dotClassName} pulse={status.pulse} />
            ) : null}
            <span className="truncate">
              {status ? t(status.labelKey) : t("workspace:setUpCoordinator")}
            </span>
          </span>
        </span>
        <ChevronRightIcon
          aria-hidden="true"
          className="mt-2 size-3.5 shrink-0 text-muted-foreground/50 transition-transform group-hover:translate-x-0.5"
        />
      </span>

      {hasMeta ? (
        <span className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 text-ui-xs text-muted-foreground">
          {threadCount > 0 ? (
            <span className="flex items-center gap-1">
              <MessageCircleIcon className="size-3.5 shrink-0" aria-hidden="true" />
              {t("workspace:hubCardThreads", { count: threadCount })}
            </span>
          ) : null}
          {linkedProjectCount > 0 ? (
            <span className="flex items-center gap-1">
              <FolderIcon className="size-3.5 shrink-0" aria-hidden="true" />
              {t("workspace:hubCardRepositories", { count: linkedProjectCount })}
            </span>
          ) : null}
          {summary?.hasGoal === true ? (
            <span className="flex items-center gap-1">
              <GoalIcon className="size-3.5 shrink-0" aria-hidden="true" />
              {t("chat:goal")}
            </span>
          ) : null}
        </span>
      ) : null}
    </button>
  );
}

function HubsListSkeleton() {
  return (
    <ul aria-busy="true" className="grid grid-cols-1 gap-3 md:grid-cols-2">
      {[0, 1].map((index) => (
        <li
          key={index}
          className="flex min-w-0 flex-col gap-3 rounded-xl border border-[color:var(--color-border)] p-3.5"
        >
          <div className="flex items-center gap-3">
            <Skeleton className="size-9 shrink-0 rounded-lg" />
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <Skeleton className="h-3 w-1/3 rounded-full" />
              <Skeleton className="h-2.5 w-1/4 rounded-full" />
            </div>
          </div>
          <Skeleton className="h-2.5 w-1/2 rounded-full" />
        </li>
      ))}
    </ul>
  );
}
