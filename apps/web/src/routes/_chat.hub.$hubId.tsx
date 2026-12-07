// FILE: _chat.hub.$hubId.tsx
// Purpose: One hub's page — the hub's coordinator conversation under the hub's own URL, so
//          the transcript and its composer are here while the Hubs panel beside them holds
//          the hub's workers, threads, and settings. A hub that is not set up yet opens
//          its setup instead. `/hubs` lists the hubs; `/hub/<hub-id>` is one of them.
// Layer: Routing
// Depends on: hub project lookup, the hub summaries, the chat route surface, and hub settings.

import { ProjectId } from "@fhra/contracts";
import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";

import { useAppSettings } from "../appSettings";
import { GROUPS_ON } from "../betaFeatures";
import { ChatThreadRouteView } from "../components/chat/ChatThreadRouteView";
import { resolveCoordinatorAppearance } from "../components/chat/group/coordinatorAppearance";
import { GroupSettingsDialog } from "../components/chat/group/GroupSettingsDialog";
import { projectAgentOverviewConfigured } from "../components/chat/project/projectAgentOverview.logic";
import { useProjectAgent } from "../components/chat/project/useProjectAgent";
import {
  useProjectAgentSummaries,
  useProjectAgentSummariesStore,
} from "../components/chat/project/useProjectAgentSummaries";
import { RouteInsetSurface } from "../components/RouteInsetSurface";
import { RouteSurface, RouteSurfaceHeader } from "../components/RouteSurface";
import { SplashScreen } from "../components/SplashScreen";
import { resolveSidebarProjectRowLabel } from "../components/Sidebar.logic";
import { Button } from "../components/ui/button";
import { IconButton } from "../components/ui/icon-button";
import { parseDiffRouteSearch, type DiffRouteSearch } from "../diffRouteSearch";
import { useTranslation } from "../i18n";
import { ArrowLeftIcon, SettingsIcon } from "../lib/icons";
import { collectGroupProjectIds } from "../lib/groupProjects";
import { cn } from "../lib/utils";
import { useStore } from "../store";
import { useWorkspacePathsStore } from "../workspacePathsStore";

// A hub's chat carries the same side-panel search a plain chat route does, plus the
// `setup` flag the Hubs page uses when it creates a hub and lands here.
export interface HubRouteSearch extends DiffRouteSearch {
  readonly setup?: "onboarding";
}

export const Route = createFileRoute("/_chat/hub/$hubId")({
  validateSearch: (raw: Record<string, unknown>): HubRouteSearch => ({
    ...parseDiffRouteSearch(raw),
    ...(raw.setup === "onboarding" ? { setup: "onboarding" as const } : {}),
  }),
  // If the shared feature policy disables Hubs, direct and legacy links return home.
  beforeLoad: () => {
    if (!GROUPS_ON) {
      throw redirect({ to: "/", replace: true });
    }
  },
  component: HubDetailRouteView,
});

function HubDetailRouteView() {
  const { t } = useTranslation();

  const { hubId } = Route.useParams();
  const search = Route.useSearch();
  const navigate = useNavigate();
  const { settings: appSettings } = useAppSettings();
  const projects = useStore((state) => state.projects);
  const threadsHydrated = useStore((state) => state.threadsHydrated);
  const homeDir = useWorkspacePathsStore((state) => state.homeDir);
  const chatWorkspaceRoot = useWorkspacePathsStore((state) => state.chatWorkspaceRoot);
  const studioWorkspaceRoot = useWorkspacePathsStore((state) => state.studioWorkspaceRoot);
  const groupsWorkspaceRoot = useWorkspacePathsStore((state) => state.groupsWorkspaceRoot);
  const { summariesByProjectId } = useProjectAgentSummaries();
  // Setup is the only thing an un-set-up hub can do, so its dialog starts open; the
  // `setup` flag keeps that true after the Hubs page creates a hub and lands here.
  const [settingsOpen, setSettingsOpen] = useState(true);

  const projectId = useMemo(() => ProjectId.makeUnsafe(hubId), [hubId]);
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
  const project = projects.find((entry) => entry.id === projectId) ?? null;
  const isHub = groupProjectIds.has(projectId);
  const agent = useProjectAgent({ projectId: isHub ? projectId : null, enabled: isHub });
  const summary = summariesByProjectId.get(projectId) ?? null;

  const groupsSectionVisible = appSettings.showGroupsSection;
  // A link to a hub that is gone (deleted, or not a hub at all) belongs on the Hubs
  // page. Wait for the first snapshot: an empty startup snapshot is not a missing hub.
  const hubMissing = threadsHydrated && (!isHub || project === null);
  useEffect(() => {
    // A hidden Hubs tab returns home, exactly like the Hubs page itself.
    if (!groupsSectionVisible) {
      void navigate({ to: "/", replace: true });
      return;
    }
    if (hubMissing) {
      void navigate({ to: "/hubs", replace: true });
    }
  }, [groupsSectionVisible, hubMissing, navigate]);

  const configured = projectAgentOverviewConfigured(agent.overview) || summary?.configured === true;
  const coordinatorThreadId =
    agent.overview?.config?.coordinatorThreadId ?? summary?.coordinatorThreadId ?? null;
  // A configured hub is its coordinator conversation; the root subscribes that
  // thread's detail from this route's `hubId`, so the transcript loads.
  const conversationThreadId = configured ? coordinatorThreadId : null;
  const overview = agent.overview;
  useEffect(() => {
    if (overview === null) return;
    // The route's subscription reads the shared summaries store, which the sidebar
    // fills at startup; folding this hub's own overview in means the conversation
    // still gets leased when that list failed or has not arrived yet.
    useProjectAgentSummariesStore.getState().applyOverview(overview);
  }, [overview]);

  if (!groupsSectionVisible) {
    return null;
  }

  if (!threadsHydrated) {
    return <SplashScreen />;
  }

  if (!isHub || project === null || hubMissing) {
    return null;
  }

  // A set-up hub is its coordinator conversation: the transcript and its composer
  // live here, with the Hubs panel beside them for workers, threads, and settings.
  if (conversationThreadId !== null) {
    return (
      <ChatThreadRouteView
        threadId={conversationThreadId}
        search={search}
        missingThreadFallbackTo="/hubs"
      />
    );
  }

  const appearance = resolveCoordinatorAppearance({
    coordinatorIcon: summary?.coordinatorIcon,
    coordinatorColor: summary?.coordinatorColor,
  });
  const Glyph = appearance.Icon;
  const hubLabel = resolveSidebarProjectRowLabel(project);

  return (
    <RouteInsetSurface>
      <RouteSurface>
        <RouteSurfaceHeader>
          <IconButton
            type="button"
            label={t("workspace:backToHubs")}
            tooltip={t("workspace:backToHubs")}
            onClick={() => void navigate({ to: "/hubs", replace: true })}
          >
            <ArrowLeftIcon className="size-3.5" />
          </IconButton>
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <Glyph className={cn("size-4 shrink-0", appearance.iconClassName)} aria-hidden />
            <span className="min-w-0 truncate text-ui font-medium text-foreground">{hubLabel}</span>
            <span className="shrink-0 text-ui-sm text-muted-foreground">{t("computer:setUp")}</span>
          </div>
          <div className="flex shrink-0 items-center gap-1 [-webkit-app-region:no-drag]">
            <IconButton
              type="button"
              label={t("workspace:hubSettings")}
              tooltip={t("workspace:hubSettings")}
              onClick={() => setSettingsOpen(true)}
            >
              <SettingsIcon className="size-3.5" />
            </IconButton>
          </div>
        </RouteSurfaceHeader>

        <main className="flex min-h-0 flex-1 flex-col items-center justify-center gap-1 px-6 pb-16 text-center">
          <p className="text-ui-lg font-medium text-foreground">{t("settings:setUpYourHub")}</p>
          <p className="max-w-xs text-ui leading-snug text-muted-foreground">
            {t("workspace:setUpHubPageDescription")}
          </p>
          <Button type="button" size="sm" className="mt-4" onClick={() => setSettingsOpen(true)}>
            {t("workspace:setUpCoordinator")}
          </Button>
        </main>
      </RouteSurface>

      <GroupSettingsDialog
        open={settingsOpen}
        mode="onboarding"
        projectId={projectId}
        projectName={project.name}
        workspacePath={project.cwd}
        defaultModelSelection={null}
        initialSection="general"
        onOpenChange={setSettingsOpen}
        onSaved={() => setSettingsOpen(false)}
      />
    </RouteInsetSurface>
  );
}
