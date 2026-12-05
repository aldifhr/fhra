// FILE: accountReactQuery.ts
// Purpose: Local-only build: the Fhra cloud account feature is removed. This
// module keeps the signed-out account status shape for the remaining remote
// workspace plumbing without reaching an account RPC.
// Layer: Web data-fetching (see serverReactQuery.ts for the conventions).

import type { AccountStatus } from "@fhra/contracts";
import { queryOptions } from "@tanstack/react-query";

/** Permanently signed out; local-only builds have no Fhra account session. */
export function accountStatusQueryOptions() {
  return queryOptions({
    queryKey: ["account", "status", "local-only"] as const,
    queryFn: async (): Promise<AccountStatus> => ({ state: "signed-out" }),
    staleTime: Number.POSITIVE_INFINITY,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
  });
}
