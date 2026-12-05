import { createFileRoute, redirect } from "@tanstack/react-router";
import { ProjectId } from "@fhra/contracts";

import TasksView from "~/components/tasks/TasksView";
import { isTasksSurfaceEnabled } from "~/tasksSurface";

export const Route = createFileRoute("/_chat/tasks/")({
  // Older servers without Tasks fall back to Kanban.
  beforeLoad: () => {
    if (!isTasksSurfaceEnabled()) throw redirect({ to: "/kanban", replace: true });
  },
  validateSearch: (raw: Record<string, unknown>): { projectId?: ProjectId } => {
    const projectId =
      typeof raw.projectId === "string" && raw.projectId.length > 0
        ? ProjectId.makeUnsafe(raw.projectId)
        : null;
    return projectId === null ? {} : { projectId };
  },
  component: TasksView,
});
