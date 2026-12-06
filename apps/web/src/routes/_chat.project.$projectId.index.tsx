// FILE: _chat.project.$projectId.index.tsx
// Purpose: Render a project's own page at `/project/:projectId`, the URL a rail project icon
//          opens, so the rail and the panel stay in one project without a thread in between.
// Layer: Route
// Exports: Route

import { createFileRoute } from "@tanstack/react-router";

import { ProjectPage } from "~/components/ProjectPage";

function ProjectRouteView() {
  const { projectId } = Route.useParams();
  return <ProjectPage projectId={projectId} />;
}

export const Route = createFileRoute("/_chat/project/$projectId/")({
  component: ProjectRouteView,
});
