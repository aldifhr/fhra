// FILE: _chat.index.tsx
// Purpose: The Home landing at "/" plus the Space landing that restores a thread inside the
//          selected Space. Home reuses the stored home-chat draft without changing the URL,
//          and its chat surface summarizes recent work instead of offering a composer.
// Layer: Routing
// Depends on: the shared restore/create route surface, the home-chat new-chat handler, and the
//             single chat surface so the draft landing keeps the normal chat pane.

import { SpaceId, type ProjectId, type ThreadId } from "@fhra/contracts";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useEffectEvent, useRef, useState } from "react";

import {
  RestoreOrCreateChatRoute,
  type RestoreRouteResolver,
} from "../components/RestoreOrCreateChatRoute";
import { SingleChatSurface } from "../components/chat/SingleChatSurface";
import { useProjectAgentSummariesStore } from "../components/chat/project/useProjectAgentSummaries";
import { readSidebarUiState } from "../components/Sidebar.uiState";
import { SplashScreen } from "../components/SplashScreen";
import { useComposerDraftStore } from "../composerDraftStore";
import type { DiffRouteSearch } from "../diffRouteSearch";
import { useHandleNewChat } from "../hooks/useHandleNewChat";
import { collectGroupProjectIds } from "../lib/groupProjects";
import { spaceKey } from "../lib/spaceGrouping";
import { threadRouteTarget } from "../lib/threadRoutes";
import { resolveSplitViewThreadIds, useSplitViewStore } from "../splitViewStore";
import { EMPTY_THREAD_IDS, useStore } from "../store";
import { useWorkspacePathsStore } from "../workspacePathsStore";
import { useTranslation } from "~/i18n";
import { resolveChatIndexRestoreRoute, type ChatIndexLandingSpace } from "./-chatIndexRoute.logic";

const EMPTY_LANDING_SEARCH: DiffRouteSearch = {};

/**
 * Set by the Space switcher when the selected Space has nothing to open (`spaceKey`). It
 * scopes the restore below to that Space — without it this landing happily reopens the
 * *previous* Space's thread, and the route-to-Space sync then writes that Space back over
 * the user's click.
 */
export interface ChatIndexSearch {
  readonly space?: string | undefined;
}

/**
 * Home at "/": one stable landing that reuses the home-chat draft (client-only until the
 * first send) and never redirects to a last-visited thread. Keeping the draft off the URL is
 * the point — returning Home should not look like opening an old conversation. The draft only
 * hosts the landing: the home chat surface shows recent work, and the sidebar starts a chat.
 */
function HomeChatIndexRouteView() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const threadsHydrated = useStore((store) => store.threadsHydrated);
  const homeDir = useWorkspacePathsStore((store) => store.homeDir);
  const chatWorkspaceRoot = useWorkspacePathsStore((store) => store.chatWorkspaceRoot);
  const { handleNewChat } = useHandleNewChat();
  const [draftThreadId, setDraftThreadId] = useState<ThreadId | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const prepareInFlightRef = useRef(false);

  const prepareLandingDraft = useEffectEvent(async () => {
    if (prepareInFlightRef.current) {
      return;
    }
    prepareInFlightRef.current = true;
    const result = await handleNewChat({ navigation: { deferNavigation: true } });
    prepareInFlightRef.current = false;
    if (!result.ok) {
      setErrorMessage(result.error);
      return;
    }
    if (!result.threadId) {
      setErrorMessage(t("chat:unableToPrepareANewChat"));
      return;
    }
    setErrorMessage(null);
    setDraftThreadId(result.threadId);
  });

  useEffect(() => {
    if (!threadsHydrated || !homeDir) {
      return;
    }
    void prepareLandingDraft();
  }, [attempt, homeDir, threadsHydrated]);

  const draftProjectId = useComposerDraftStore((store) =>
    draftThreadId ? (store.draftThreadsByThreadId[draftThreadId]?.projectId ?? null) : null,
  );
  const draftPromoted = useComposerDraftStore((store) =>
    draftThreadId ? store.draftThreadsByThreadId[draftThreadId]?.promotedTo !== undefined : false,
  );
  const threadExists = useStore((store) =>
    draftThreadId ? (store.threadIds ?? EMPTY_THREAD_IDS).includes(draftThreadId) : false,
  );

  useEffect(() => {
    if (!draftThreadId || (!draftPromoted && !threadExists)) {
      return;
    }
    // The first send promotes the draft into a durable thread; the conversation then owns
    // its own route. Replace so Back does not return to a landing that no longer exists.
    void navigate({
      ...threadRouteTarget(draftThreadId),
      replace: true,
      search: () => ({}),
    });
  }, [draftPromoted, draftThreadId, navigate, threadExists]);

  if (errorMessage) {
    return (
      <SplashScreen errorMessage={errorMessage} onRetry={() => setAttempt((value) => value + 1)} />
    );
  }
  if (!draftThreadId || !draftProjectId) {
    return <SplashScreen />;
  }

  return (
    <SingleChatSurface
      threadId={draftThreadId}
      search={EMPTY_LANDING_SEARCH}
      projectId={draftProjectId}
    />
  );
}

/**
 * `/?space=…` is not Home: the Space switcher sends an empty Space here, and the landing must
 * restore a route reachable from that Space (or mint its draft). Plain "/" no longer restores.
 */
function SpaceChatIndexRouteView({ landingSpaceKey }: { readonly landingSpaceKey: string }) {
  const { handleNewChat } = useHandleNewChat();
  const threadIds = useStore((state) => state.threadIds ?? EMPTY_THREAD_IDS);
  const projects = useStore((state) => state.projects);
  const summariesByProjectId = useProjectAgentSummariesStore((state) => state.summariesByProjectId);
  const sidebarThreadSummaryById = useStore((state) => state.sidebarThreadSummaryById);
  const draftThreadsByThreadId = useComposerDraftStore((state) => state.draftThreadsByThreadId);
  const homeDir = useWorkspacePathsStore((state) => state.homeDir);
  const chatWorkspaceRoot = useWorkspacePathsStore((state) => state.chatWorkspaceRoot);
  const studioWorkspaceRoot = useWorkspacePathsStore((state) => state.studioWorkspaceRoot);
  const groupsWorkspaceRoot = useWorkspacePathsStore((state) => state.groupsWorkspaceRoot);

  const workspacePaths = { homeDir, chatWorkspaceRoot, studioWorkspaceRoot, groupsWorkspaceRoot };
  // Home chats restore the last visited route, except group threads — those belong to the
  // /groups surface, and restoring one from "/" would silently switch the user into the Groups
  // segment. A group lastThreadRoute falls through to a fresh home-chat draft instead.
  const groupProjectIds = collectGroupProjectIds(projects, workspacePaths);
  // Only plain, still-unsent chat drafts qualify as restore targets: a non-"chat" entry point
  // isn't a home-chat draft, and `promotedTo` means the draft already became a real thread, so
  // its stale id is no longer valid (matches the filtering findGroupDraftThreadId applies).
  const draftProjectIdByThreadId = new Map<string, ProjectId>();
  for (const [threadId, draft] of Object.entries(draftThreadsByThreadId)) {
    if (draft.entryPoint === "chat" && draft.promotedTo === undefined) {
      draftProjectIdByThreadId.set(threadId, draft.projectId);
    }
  }

  const landingSpace: ChatIndexLandingSpace = {
    spaceId: landingSpaceKey === spaceKey(null) ? null : SpaceId.makeUnsafe(landingSpaceKey),
    projectById: new Map(projects.map((project) => [project.id, project])),
    workspacePaths,
  };

  const resolveRestoreRoute: RestoreRouteResolver = ({ availableSplitViewIds }) => {
    const lastThreadRoute = readSidebarUiState().lastThreadRoute;
    const rememberedSplitView = lastThreadRoute?.splitViewId
      ? useSplitViewStore.getState().splitViewsById[lastThreadRoute.splitViewId]
      : undefined;
    return resolveChatIndexRestoreRoute({
      lastThreadRoute,
      availableSplitViewIds,
      threadIds,
      sidebarThreadSummaryById,
      groupProjectIds,
      summariesByProjectId,
      draftProjectIdByThreadId,
      rememberedSplitViewThreadIds: rememberedSplitView
        ? resolveSplitViewThreadIds(rememberedSplitView)
        : undefined,
      landingSpace,
    });
  };

  return (
    <RestoreOrCreateChatRoute
      resolveRestoreRoute={resolveRestoreRoute}
      createFreshChat={handleNewChat}
    />
  );
}

function ChatIndexRouteView() {
  const landingSpaceKey = Route.useSearch({ select: (search) => search.space });
  return landingSpaceKey === undefined ? (
    <HomeChatIndexRouteView />
  ) : (
    <SpaceChatIndexRouteView landingSpaceKey={landingSpaceKey} />
  );
}

export const Route = createFileRoute("/_chat/")({
  validateSearch: (raw: Record<string, unknown>): ChatIndexSearch =>
    typeof raw.space === "string" && raw.space.length > 0 ? { space: raw.space } : {},
  component: ChatIndexRouteView,
});
