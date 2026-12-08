import { ProjectId, ThreadId } from "@fhra/contracts";
import { createFileRoute } from "@tanstack/react-router";
import CanvasWorkView from "~/components/canvas/CanvasWorkView";

export const Route = createFileRoute("/_chat/canvas/$workId")({
  validateSearch: (search: Record<string, unknown>) => ({
    page: typeof search.page === "string" ? search.page : undefined,
    chat: typeof search.chat === "string" ? search.chat : undefined,
    // Canvas belongs to a project: keep it in the URL so the sidebar keeps that project
    // focused while a work is open.
    projectId:
      typeof search.projectId === "string" && search.projectId.length > 0
        ? ProjectId.makeUnsafe(search.projectId)
        : undefined,
  }),
  component: CanvasRoute,
});
function CanvasRoute() {
  const { workId } = Route.useParams();
  const { page, chat, projectId } = Route.useSearch();
  return (
    <CanvasWorkView
      key={workId}
      workId={workId}
      pageId={page}
      chatThreadId={chat ? ThreadId.makeUnsafe(chat) : undefined}
      projectId={projectId}
    />
  );
}
