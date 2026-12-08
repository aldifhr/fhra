// FILE: useThreadLiveness.ts
// Purpose: Map the pollable liveness read onto Activity and Monitor rows. One poll
//          covers every visible candidate thread; the caller owns the tick and the
//          polling gate. `useThreadLivenessState` also exposes poll health so the
//          Monitor header can say "stale"/"unavailable" instead of rendering zeros.
// Layer: Web hook
// Exports: useThreadLiveness, useThreadLivenessState

import type { OrchestrationThreadLivenessRow, ThreadId } from "@fhra/contracts";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";

import { serverThreadLivenessQueryOptions } from "../lib/serverReactQuery";

export interface ThreadLivenessState {
  readonly rows: ReadonlyMap<ThreadId, OrchestrationThreadLivenessRow>;
  /** A request failed; the last good rows may still be present. */
  readonly isError: boolean;
  readonly failureCount: number;
  readonly isFetching: boolean;
  /** Epoch ms of the last successful read, 0 before the first one. */
  readonly dataUpdatedAt: number;
}

export function useThreadLivenessState(
  threadIds: readonly ThreadId[],
  enabled: boolean,
): ThreadLivenessState {
  const query = useQuery(serverThreadLivenessQueryOptions(threadIds, { enabled }));
  const rows = query.data?.rows;
  const map = useMemo(
    () => new Map((rows ?? []).map((row) => [row.threadId, row] as const)),
    [rows],
  );
  return {
    rows: map,
    isError: query.isError,
    failureCount: query.failureCount,
    isFetching: query.isFetching,
    dataUpdatedAt: query.dataUpdatedAt,
  };
}

export function useThreadLiveness(
  threadIds: readonly ThreadId[],
  enabled: boolean,
): ReadonlyMap<ThreadId, OrchestrationThreadLivenessRow> {
  return useThreadLivenessState(threadIds, enabled).rows;
}
