import { createFileRoute } from "@tanstack/react-router";
import { ProjectId } from "@fhra/contracts";

import CanvasLibraryView from "~/components/canvas/CanvasLibraryView";

export const Route = createFileRoute("/_chat/canvas/")({
  validateSearch: (raw: Record<string, unknown>): { projectId?: ProjectId | undefined } => {
    const projectId =
      typeof raw.projectId === "string" && raw.projectId.length > 0
        ? ProjectId.makeUnsafe(raw.projectId)
        : null;
    return projectId === null ? {} : { projectId };
  },
  component: CanvasLibraryView,
});
