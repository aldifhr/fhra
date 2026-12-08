// FILE: ChatThreadRouteView.tsx
// Purpose: Render a chat route: the single chat surface or the split view it holds.
// Layer: Chat route container
// Exports: ChatThreadRouteView

import { type ProjectId, type ThreadId } from "@fhra/contracts";
import { useNavigate } from "@tanstack/react-router";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";

import {
  type EmptyRouteRestoreRecoveryState,
  shouldHoldMissingThreadRouteFallback,
  shouldStartMissingThreadRouteRecovery,
} from "../../chatRouteRestore";
import {
  refreshEmptyRouteRestoreSnapshot,
  waitForEmptyRouteRestoreFallbackDelay,
} from "../../chatRouteRecovery";
import { useComposerDraftStore } from "../../composerDraftStore";
import { type DiffRouteSearch, stripDiffSearchParams } from "../../diffRouteSearch";
import { threadRouteTarget } from "../../lib/threadRoutes";
import { readNativeApi } from "../../nativeApi";
import { isSplitRoute } from "../../splitViewRoute";
import { selectSplitView, useSplitViewStore } from "../../splitViewStore";
import { useStore } from "../../store";
import { createThreadExistsSelector, createThreadProjectIdSelector } from "../../storeSelectors";
import { resolveSingleProjectId } from "../../routes/-chatThreadRoute.logic";
import { SingleChatSurface } from "./SingleChatSurface";

// Split views are opt-in; lazy-load the multi-pane surface so single-chat cold
// starts do not parse split layout machinery on the boot path.
const SplitChatSurface = lazy(() =>
  import("./SplitChatSurface").then((module) => ({
    default: module.SplitChatSurface,
  })),
);

export function ChatThreadRouteView({
  threadId,
  search,
  // A deleted thread's route falls back to Home by default; a hub's coordinator
  // chat instead lands back on the Hubs list its parent route owns.
  missingThreadFallbackTo = "/",
}: {
  readonly threadId: ThreadId;
  readonly search: DiffRouteSearch;
  readonly missingThreadFallbackTo?: "/" | "/hubs";
}) {
  const threadsHydrated = useStore((store) => store.threadsHydrated);
  const hasKnownServerThreads = useStore((store) => (store.threadIds?.length ?? 0) > 0);
  const threadProjectIdSelector = createThreadProjectIdSelector(threadId);
  const threadExistsSelector = createThreadExistsSelector(threadId);
  const threadProjectId: ProjectId | null = useStore(threadProjectIdSelector);
  const threadExists = useStore(threadExistsSelector);
  const draftThreadState = useComposerDraftStore(
    (store) => store.draftThreadsByThreadId[threadId] ?? null,
  );
  const draftThreadExists = draftThreadState !== null;
  const routeThreadExists = threadExists || draftThreadExists;
  const splitView = useSplitViewStore(
    useMemo(() => selectSplitView(search.splitViewId ?? null), [search.splitViewId]),
  );
  const splitViewsHydrated = useSplitViewStore((store) => store.hasHydrated);
  const activeProjectId = resolveSingleProjectId({
    threadProjectId,
    draftProjectId: draftThreadState?.projectId ?? null,
  });
  const navigate = useNavigate();
  const [missingThreadRecoveryState, setMissingThreadRecoveryState] =
    useState<EmptyRouteRestoreRecoveryState>("idle");
  const mountedRef = useRef(true);
  const missingThreadRecoveryRunRef = useRef(0);
  // Synchronous re-entry guard: the "pending" transition below is deferred (async
  // setState), so this ref keeps the recovery from starting twice in the interim.
  // It is cleared synchronously whenever an episode is invalidated (new thread
  // route, or the thread appearing).
  const recoveryStartedRef = useRef(false);

  useEffect(() => {
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    // Invalidate any in-flight recovery and start a fresh episode for the new
    // thread route. The run bump + guard reset are synchronous (so a stale async
    // completion cannot stamp "done"); the state reset is deferred async setState.
    missingThreadRecoveryRunRef.current += 1;
    recoveryStartedRef.current = false;
    const timer = window.setTimeout(() => setMissingThreadRecoveryState("idle"), 0);
    return () => window.clearTimeout(timer);
  }, [threadId]);

  useEffect(() => {
    if (routeThreadExists && missingThreadRecoveryState !== "idle") {
      missingThreadRecoveryRunRef.current += 1;
      recoveryStartedRef.current = false;
      const timer = window.setTimeout(() => setMissingThreadRecoveryState("idle"), 0);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [missingThreadRecoveryState, routeThreadExists]);

  useEffect(() => {
    if (!threadsHydrated || !splitViewsHydrated) {
      return;
    }

    if (!routeThreadExists) {
      if (
        shouldStartMissingThreadRouteRecovery({
          hasKnownServerThreads,
          recoveryState: missingThreadRecoveryState,
          routeThreadExists,
        }) &&
        !recoveryStartedRef.current
      ) {
        recoveryStartedRef.current = true;
        const recoveryRun = (missingThreadRecoveryRunRef.current += 1);
        // Defer the "pending" mark (async setState); the ref guard above prevents a
        // second start before it lands, and the run check skips it if the episode
        // was invalidated in the meantime.
        const pendingTimer = window.setTimeout(() => {
          if (missingThreadRecoveryRunRef.current === recoveryRun) {
            setMissingThreadRecoveryState("pending");
          }
        }, 0);
        const fallbackDelay = waitForEmptyRouteRestoreFallbackDelay();
        void refreshEmptyRouteRestoreSnapshot(readNativeApi())
          .catch(() => "unknown" as const)
          .then((result) => (result === "verified-empty" ? undefined : fallbackDelay))
          .finally(() => {
            window.clearTimeout(pendingTimer);
            if (mountedRef.current && missingThreadRecoveryRunRef.current === recoveryRun) {
              setMissingThreadRecoveryState("done");
            }
          });
        return;
      }

      if (
        shouldHoldMissingThreadRouteFallback({
          hasKnownServerThreads,
          recoveryState: missingThreadRecoveryState,
          routeThreadExists,
        })
      ) {
        return;
      }
    }

    if (isSplitRoute(search)) {
      if (!splitView) {
        void navigate({
          ...threadRouteTarget(threadId),
          replace: true,
          search: (previous) => ({
            ...stripDiffSearchParams(previous),
            splitViewId: undefined,
          }),
        });
      }
      return;
    }

    if (!routeThreadExists) {
      void navigate({ to: missingThreadFallbackTo, replace: true });
    }
  }, [
    hasKnownServerThreads,
    missingThreadFallbackTo,
    missingThreadRecoveryState,
    navigate,
    routeThreadExists,
    search,
    splitView,
    splitViewsHydrated,
    threadId,
    threadsHydrated,
  ]);

  if (
    !threadsHydrated ||
    !splitViewsHydrated ||
    shouldHoldMissingThreadRouteFallback({
      hasKnownServerThreads,
      recoveryState: missingThreadRecoveryState,
      routeThreadExists,
    })
  ) {
    return null;
  }

  if (splitView && search.splitViewId) {
    return (
      <Suspense fallback={null}>
        <SplitChatSurface splitViewId={search.splitViewId} routeThreadId={threadId} />
      </Suspense>
    );
  }

  if (!routeThreadExists) {
    return null;
  }

  return <SingleChatSurface threadId={threadId} search={search} projectId={activeProjectId} />;
}
