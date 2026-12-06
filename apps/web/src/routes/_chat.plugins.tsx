// FILE: _chat.plugins.tsx
// Purpose: Keep old `/plugins` links working by redirecting into the merged Apps tab surface's
//          Plugins tab.
// Layer: Route
// Exports: Route

import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_chat/plugins")({
  beforeLoad: () => {
    throw redirect({ to: "/apps", search: { tab: "plugins" }, replace: true });
  },
});
