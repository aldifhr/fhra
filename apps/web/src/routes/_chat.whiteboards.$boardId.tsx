// FILE: _chat.whiteboards.$boardId.tsx
// Purpose: Render one local whiteboard canvas (`/whiteboards/$boardId`, for example
//          `/whiteboards/WB-1001`).
// Layer: Route
// Exports: Route

import { ProjectId } from "@fhra/contracts";
import { createFileRoute } from "@tanstack/react-router";

import { WhiteboardBoardView } from "~/components/whiteboards/WhiteboardBoardView";

export const Route = createFileRoute("/_chat/whiteboards/$boardId")({
  // The board's project stays in the URL so the library and the sidebar keep that project.
  validateSearch: (raw: Record<string, unknown>): { projectId?: ProjectId | undefined } => {
    const projectId =
      typeof raw.projectId === "string" && raw.projectId.length > 0
        ? ProjectId.makeUnsafe(raw.projectId)
        : null;
    return projectId === null ? {} : { projectId };
  },
  component: WhiteboardBoardRoute,
});

function WhiteboardBoardRoute() {
  const { boardId } = Route.useParams();
  const { projectId } = Route.useSearch();
  return <WhiteboardBoardView boardCode={boardId} projectId={projectId} />;
}
