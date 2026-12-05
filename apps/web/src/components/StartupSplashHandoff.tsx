// FILE: StartupSplashHandoff.tsx
// Purpose: Retire the startup wordmark painted by index.html when the first route resolves
//          into content that no route splash adopted it for.
// Layer: App boot presentation
// Depends on: the router's status and the boot splash handoff module.

import { useRouterState } from "@tanstack/react-router";
import { useEffect } from "react";

import { releaseBootSplashIfUnclaimed } from "~/lib/bootSplash";

export function StartupSplashHandoff() {
  const routerStatus = useRouterState({ select: (state) => state.status });

  useEffect(() => {
    if (routerStatus !== "idle") return;
    // A route splash claims the wordmark while it renders (see SplashScreen), so an
    // unclaimed one here means the app painted straight into content from boot — a deep
    // link, a workspace frame, or the recovery redirect for a legacy host.
    releaseBootSplashIfUnclaimed();
  }, [routerStatus]);

  return null;
}
