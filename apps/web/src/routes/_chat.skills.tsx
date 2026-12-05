// FILE: _chat.skills.tsx
// Purpose: Render the Skills library as its own route surface (`/skills`), linked from the rail.
// Layer: Route screen
// Exports: Route component for `/skills`

import { createFileRoute } from "@tanstack/react-router";

import {
  CHAT_CONTENT_CARD_CLASS_NAME,
  CHAT_MAIN_VIEWPORT_SHELL_CLASS_NAME,
} from "~/components/chat/composerPickerStyles";
import { WorkspaceSurfaceComputerPicker } from "~/components/hosts/ComputerPicker";
import { RouteInsetSurface } from "~/components/RouteInsetSurface";
import { RouteSurfaceHeader } from "~/components/RouteSurface";
import { SkillsView } from "~/components/skills/SkillsView";
import { cn } from "~/lib/utils";
import { SETTINGS_PAGE_BACKGROUND_CLASS_NAME } from "~/settingsPanelStyles";

function SkillsRouteView() {
  return (
    <div
      className={cn(
        CHAT_MAIN_VIEWPORT_SHELL_CLASS_NAME,
        SETTINGS_PAGE_BACKGROUND_CLASS_NAME,
        CHAT_CONTENT_CARD_CLASS_NAME,
      )}
    >
      <RouteInsetSurface surfaceClassName={SETTINGS_PAGE_BACKGROUND_CLASS_NAME}>
        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <RouteSurfaceHeader divider={false} className="shrink-0">
            <WorkspaceSurfaceComputerPicker path="/skills" />
          </RouteSurfaceHeader>
          <div className="flex-1 overflow-y-auto">
            <SkillsView />
          </div>
        </div>
      </RouteInsetSurface>
    </div>
  );
}

export const Route = createFileRoute("/_chat/skills")({
  component: SkillsRouteView,
});
