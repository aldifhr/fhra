// FILE: _chat.threads.$threadId.tsx
// Purpose: Forward old `/threads/:threadId` links to the chat route they now resolve to.
// Layer: Route container

import { ThreadId } from "@fhra/contracts";
import { createFileRoute, redirect } from "@tanstack/react-router";

import { threadRouteTarget } from "../lib/threadRoutes";
import { parseDiffRouteSearch } from "../diffRouteSearch";

export const Route = createFileRoute("/_chat/threads/$threadId")({
  validateSearch: (search) => parseDiffRouteSearch(search),
  beforeLoad: ({ params, search }) => {
    throw redirect({
      ...threadRouteTarget(ThreadId.makeUnsafe(params.threadId)),
      search,
      replace: true,
    });
  },
});
