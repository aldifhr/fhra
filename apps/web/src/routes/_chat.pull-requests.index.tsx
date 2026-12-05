// FILE: _chat.pull-requests.index.tsx
// Purpose: The Inbox route (`/pull-requests`, kept so links and persisted nav state survive):
//          validates the URL, owns the route shell and header, and hands the page body to
//          GitHubInbox.
// Layer: Route

import { createFileRoute, useNavigate } from "@tanstack/react-router";

import {
  CHAT_BACKGROUND_CLASS_NAME,
  CHAT_MAIN_CONTENT_SURFACE_CLASS_NAME,
  CHAT_MAIN_VIEWPORT_SHELL_CLASS_NAME,
} from "~/components/chat/composerPickerStyles";
import { GitHubInbox } from "~/components/githubInbox/GitHubInbox";
import {
  mergeGitHubInboxSearch,
  parseGitHubInboxSearch,
  type GitHubInboxSearch,
  type GitHubInboxSearchPatch,
} from "~/components/githubInbox/githubInbox.logic";
import { RouteInsetSurface } from "~/components/RouteInsetSurface";
import { RouteSurfaceHeader } from "~/components/RouteSurface";
import { WorkspaceSurfaceComputerPicker } from "~/components/hosts/ComputerPicker";
import { cn } from "~/lib/utils";

export const Route = createFileRoute("/_chat/pull-requests/")({
  validateSearch: (raw: Record<string, unknown>): GitHubInboxSearch => parseGitHubInboxSearch(raw),
  component: GitHubInboxRouteView,
});

function GitHubInboxRouteView() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const updateSearch = (patch: GitHubInboxSearchPatch) =>
    void navigate({
      search: (previous) => mergeGitHubInboxSearch(previous, patch),
      replace: true,
    });
  return (
    <div className={cn(CHAT_MAIN_VIEWPORT_SHELL_CLASS_NAME, CHAT_MAIN_CONTENT_SURFACE_CLASS_NAME)}>
      <RouteInsetSurface surfaceClassName="bg-transparent">
        <div
          className={cn(
            "relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden",
            CHAT_BACKGROUND_CLASS_NAME,
          )}
        >
          {/* Review filters and project IDs stay inside their owning computer's workspace. */}
          <RouteSurfaceHeader
            divider={false}
            className="app-top-bar shrink-0"
            rowClassName="h-[var(--app-top-strip-height)]"
          >
            <WorkspaceSurfaceComputerPicker path="/pull-requests" />
          </RouteSurfaceHeader>
          <GitHubInbox search={search} onSearchChange={updateSearch} />
        </div>
      </RouteInsetSurface>
    </div>
  );
}
