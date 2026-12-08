// FILE: _chat.project.$projectId.thread.$threadId.tsx
// Purpose: Open a chat under its project's page at `/project/:projectId/thread/:threadId`,
//          so the project page keeps that project in the URL while a conversation runs.
// Layer: Route container

import { ThreadId } from "@fhra/contracts";
import { createFileRoute } from "@tanstack/react-router";

import { ChatThreadRouteView } from "../components/chat/ChatThreadRouteView";
import { parseDiffRouteSearch } from "../diffRouteSearch";

function ProjectThreadRouteView() {
  const threadId = Route.useParams({
    select: (params) => ThreadId.makeUnsafe(params.threadId),
  });
  const search = Route.useSearch();
  return <ChatThreadRouteView threadId={threadId} search={search} />;
}

export const Route = createFileRoute("/_chat/project/$projectId/thread/$threadId")({
  validateSearch: (search) => parseDiffRouteSearch(search),
  component: ProjectThreadRouteView,
});
