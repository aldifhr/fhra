import { createFileRoute } from "@tanstack/react-router";
import { ProjectId } from "@fhra/contracts";

import MonitorView from "~/components/monitor/MonitorView";

export const Route = createFileRoute("/_chat/monitor")({
  validateSearch: (raw: Record<string, unknown>): { projectId?: ProjectId } => {
    const projectId =
      typeof raw.projectId === "string" && raw.projectId.length > 0
        ? ProjectId.makeUnsafe(raw.projectId)
        : null;
    return projectId === null ? {} : { projectId };
  },
  component: MonitorView,
});
