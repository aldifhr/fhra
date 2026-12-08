// FILE: _chat.skills.tsx
// Purpose: Keep old `/skills` links working by redirecting into the merged Apps tab surface's
//          Skills tab.
// Layer: Route
// Exports: Route

import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_chat/skills")({
  beforeLoad: () => {
    throw redirect({ to: "/apps", search: { tab: "skills" }, replace: true });
  },
});
