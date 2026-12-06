// FILE: _chat.whiteboards.index.tsx
// Purpose: Render the local whiteboards library as its own route surface (`/whiteboards`).
// Layer: Route
// Exports: Route

import { ProjectId } from "@fhra/contracts";
import { createFileRoute } from "@tanstack/react-router";

import { WhiteboardsView } from "~/components/whiteboards/WhiteboardsView";

export const Route = createFileRoute("/_chat/whiteboards/")({
  // Whiteboards belong to a project: the focused project's id stays in the URL.
  validateSearch: (raw: Record<string, unknown>): { projectId?: ProjectId | undefined } => {
    const projectId =
      typeof raw.projectId === "string" && raw.projectId.length > 0
        ? ProjectId.makeUnsafe(raw.projectId)
        : null;
    return projectId === null ? {} : { projectId };
  },
  component: WhiteboardsView,
});
