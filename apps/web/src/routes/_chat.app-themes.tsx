// FILE: _chat.app-themes.tsx
// Purpose: Keep old `/app-themes` links working by redirecting into the merged Apps surface.
// Layer: Route
// Exports: Route

import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_chat/app-themes")({
  beforeLoad: () => {
    throw redirect({ to: "/apps", search: { tab: "themes" }, replace: true });
  },
});
