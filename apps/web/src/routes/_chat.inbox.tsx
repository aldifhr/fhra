import { createFileRoute, redirect } from "@tanstack/react-router";
import { ProjectId } from "@fhra/contracts";

import { INBOX_ON } from "~/betaFeatures";
import InboxView from "~/components/inbox/InboxView";

export const Route = createFileRoute("/_chat/inbox")({
  beforeLoad: () => {
    if (!INBOX_ON) throw redirect({ to: "/", replace: true });
  },
  // A project's panel opens the Inbox scoped to that project.
  validateSearch: (raw: Record<string, unknown>): { projectId?: ProjectId } => {
    const projectId =
      typeof raw.projectId === "string" && raw.projectId.length > 0
        ? ProjectId.makeUnsafe(raw.projectId)
        : null;
    return projectId === null ? {} : { projectId };
  },
  component: InboxView,
});
