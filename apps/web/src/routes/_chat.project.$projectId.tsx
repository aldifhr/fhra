// FILE: _chat.project.$projectId.tsx
// Purpose: Layout `/project/:projectId` shares between a project's own page (its index at
//          `/project/:projectId`) and a chat running under it
//          (`/project/:projectId/thread/:threadId`), so either renders as its own surface.
// Layer: Route

import { createFileRoute, Outlet } from "@tanstack/react-router";

export const Route = createFileRoute("/_chat/project/$projectId")({
  component: ProjectLayout,
});

// Layout-only route: without an outlet of its own the parent's page would render for a
// thread URL too, and the chat would never show.
function ProjectLayout() {
  return <Outlet />;
}
