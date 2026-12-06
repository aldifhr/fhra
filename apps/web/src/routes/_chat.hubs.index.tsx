// FILE: _chat.hubs.index.tsx
// Purpose: The Hubs route — the surface's own page: one row per hub, each opening that
//          hub's coordinator chat, plus a New hub action. Hubs are explicit, never
//          auto-created. Legacy /groups and /studio links redirect here.
// Layer: Routing
// Depends on: hub project lookup, the hub new-chat hook, the shared route chrome, and the
//             per-hub summaries that say whether a hub is set up yet.

import type { ProjectId } from "@fhra/contracts";
import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";

import { useAppSettings } from "../appSettings";
import { GROUPS_ON } from "../betaFeatures";
import { resolveCoordinatorAppearance } from "../components/chat/group/coordinatorAppearance";
import { useProjectAgentSummaries } from "../components/chat/project/useProjectAgentSummaries";
import { HubsEmptyState } from "../components/HubsEmptyState";
import { GroupSettingsDialog } from "../components/chat/group/GroupSettingsDialog";
import { RenameDialog } from "../components/RenameDialog";
import { RouteInsetSurface } from "../components/RouteInsetSurface";
import { RouteSurface, RouteSurfaceHeader } from "../components/RouteSurface";
import { resolveSidebarProjectRowLabel } from "../components/Sidebar.logic";
import { resolveGroupsListEmptyState } from "../components/SidebarGroupsSurface.logic";
import { Button } from "../components/ui/button";
import { useTranslation } from "../i18n";
import { collectGroupProjectIds, createGroupProject } from "../lib/groupProjects";
import { cn } from "../lib/utils";
import { useStore } from "../store";
import { ELEVATED_HOVER_SURFACE_CLASS_NAME } from "../surfaceStyles";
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

  if (emptyState === "no-groups") {
    return (
      <>
        <HubsEmptyState
          canCreate={groupsWorkspaceRoot !== null}
          onCreate={() => setNewHubDialogOpen(true)}
        />
        {newHubDialog}
      </>
    );
  }

  return (
    <RouteInsetSurface>
      <RouteSurface>
        <RouteSurfaceHeader>
          <div className="min-w-0 flex-1" />
          <div className="flex shrink-0 items-center gap-1 [-webkit-app-region:no-drag]">
            <Button
              type="button"
              size="sm"
              disabled={!groupsWorkspaceRoot}
              onClick={() => setNewHubDialogOpen(true)}
            >
              {t("workspace:newHub")}
            </Button>
          </div>
        </RouteSurfaceHeader>

        <div className="mx-auto flex w-full max-w-[36rem] flex-col gap-6 px-6 pt-10 pb-20">
          <header className="flex flex-col gap-1 px-3">
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">
              {t("common:hubs")}
            </h1>
            <p className="text-ui text-muted-foreground">
              {emptyState === "loading"
                ? t("workspace:loadingHubs")
                : t("workspace:hubsPageDescription")}
            </p>
          </header>

          {emptyState === "loading" ? null : (
            <div className="flex flex-col gap-0.5">
              {hubs.map((project) => {
                const summary = summariesByProjectId.get(project.id) ?? null;
                const configured =
                  summary?.configured === true && summary.coordinatorThreadId !== null;
                const appearance = resolveCoordinatorAppearance({
                  coordinatorIcon: summary?.coordinatorIcon,
                  coordinatorColor: summary?.coordinatorColor,
                });
                const Glyph = appearance.Icon;
                const label = resolveSidebarProjectRowLabel(project);
                return (
                  <button
                    key={project.id}
                    type="button"
                    aria-label={
                      configured
                        ? t("workspace:open", { value0: label })
                        : t("workspace:setUpCoordinatorFor", { value0: label })
                    }
                    className={cn(
                      "flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-left outline-none",
                      "focus-visible:bg-[var(--color-background-elevated-secondary)]",
                      ELEVATED_HOVER_SURFACE_CLASS_NAME,
                    )}
                    onClick={() => openHub(project.id)}
                  >
                    <Glyph
                      className={cn("size-4 shrink-0", appearance.iconClassName)}
                      aria-hidden
                    />
                    <span className="min-w-0 flex-1 truncate text-ui text-foreground">{label}</span>
                    {configured ? null : (
                      <span className="shrink-0 text-ui-sm text-muted-foreground">
                        {t("computer:setUp")}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </RouteSurface>

      {newHubDialog}
    </RouteInsetSurface>
  );
}
