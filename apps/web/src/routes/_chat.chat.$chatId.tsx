// FILE: _chat.chat.$chatId.tsx
// Purpose: Every chat still answers on `/chat/:chatId`; a chat that belongs to a project
//          forwards to its canonical `/project/:projectId/thread/:threadId`, so a project's
//          chat keeps that project in the URL however it was opened.
// Layer: Route container

import { ThreadId } from "@fhra/contracts";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo } from "react";

import { ChatThreadRouteView } from "../components/chat/ChatThreadRouteView";
import { useComposerDraftStore } from "../composerDraftStore";
import { parseDiffRouteSearch } from "../diffRouteSearch";
import { projectPageIdForChat, projectThreadRouteTarget } from "../lib/threadRoutes";
import { useStore } from "../store";
import { createProjectSelector, createThreadProjectIdSelector } from "../storeSelectors";
import { resolveSingleProjectId } from "./-chatThreadRoute.logic";

function ChatRouteView() {
  const chatId = Route.useParams({
    select: (params) => ThreadId.makeUnsafe(params.chatId),
  });
  const search = Route.useSearch();
  const navigate = useNavigate();
  const threadProjectId = useStore(useMemo(() => createThreadProjectIdSelector(chatId), [chatId]));
  const draftProjectId = useComposerDraftStore(
    (store) => store.draftThreadsByThreadId[chatId]?.projectId ?? null,
  );
  const projectId = resolveSingleProjectId({ threadProjectId, draftProjectId });
  const project = useStore(useMemo(() => createProjectSelector(projectId), [projectId]));
  const projectPageId = projectPageIdForChat(project);

  useEffect(() => {
    if (projectPageId === null) return;
    // Replace, so Back returns to where the chat was opened from instead of bouncing
    // between the two addresses of the same conversation.
    void navigate({
      ...projectThreadRouteTarget(projectPageId, chatId),
      replace: true,
      search: (previous) => ({ ...previous }),
    });
  }, [chatId, navigate, projectPageId]);

  return <ChatThreadRouteView threadId={chatId} search={search} />;
}

export const Route = createFileRoute("/_chat/chat/$chatId")({
  validateSearch: (search) => parseDiffRouteSearch(search),
  component: ChatRouteView,
});
