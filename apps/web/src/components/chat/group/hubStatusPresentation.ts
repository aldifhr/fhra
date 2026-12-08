// FILE: hubStatusPresentation.ts
// Purpose: One visual vocabulary for a hub coordinator's live status: the dot color,
//          its label, and whether the dot pulses. The hub panel and the Hubs directory
//          both read it so one hub state never looks different on two surfaces.
// Layer: Web view logic (presentation constants)
// Exports: HubStatusTone, HUB_STATUS_PRESENTATION, resolveHubCoordinatorTone

import type { ProjectAgentSummary } from "@fhra/contracts";

export type HubStatusTone = "waiting" | "working" | "paused" | "stopped" | "idle";

export const HUB_STATUS_PRESENTATION: Record<
  HubStatusTone,
  { readonly dotClassName: string; readonly labelKey: string; readonly pulse: boolean }
> = {
  waiting: {
    dotClassName: "bg-amber-500 dark:bg-amber-300/90",
    labelKey: "workspace:needsYou",
    pulse: false,
  },
  working: {
    dotClassName: "bg-sky-500 dark:bg-sky-300/80",
    labelKey: "workspace:status_working",
    pulse: true,
  },
  paused: {
    dotClassName: "bg-muted-foreground/50",
    labelKey: "automation:detail_paused",
    pulse: false,
  },
  stopped: { dotClassName: "bg-muted-foreground/40", labelKey: "chat:stopped", pulse: false },
  idle: { dotClassName: "bg-muted-foreground/40", labelKey: "chat:idle", pulse: false },
};

/** The coordinator's own state, without the "needs you" override the panel applies. */
export function resolveHubCoordinatorTone(input: {
  readonly coordinatorStatus: ProjectAgentSummary["coordinatorStatus"];
  readonly pausedAt?: string | null | undefined;
}): HubStatusTone {
  if (input.pausedAt != null || input.coordinatorStatus === "paused") {
    return "paused";
  }
  if (input.coordinatorStatus === "running") {
    return "working";
  }
  if (input.coordinatorStatus === "stopped") {
    return "stopped";
  }
  return "idle";
}
