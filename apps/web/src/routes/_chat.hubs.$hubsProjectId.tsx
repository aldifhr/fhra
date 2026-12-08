// FILE: _chat.hubs.$hubsProjectId.tsx
// Purpose: Legacy redirect — one hub's page moved from `/hubs/<hub-id>` to `/hub/<hub-id>`,
//          so deep links and bookmarks land on the hub they name. `/hubs` stays the list.
// Layer: Routing

import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_chat/hubs/$hubsProjectId")({
  beforeLoad: ({ params }) => {
    throw redirect({ to: "/hub/$hubId", params: { hubId: params.hubsProjectId }, replace: true });
  },
});
