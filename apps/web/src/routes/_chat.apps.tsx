// FILE: _chat.apps.tsx
// Purpose: Render the local Apps (Apps, Themes, Plugins, Skills) on one route surface
//          (`/apps`, `?tab=…`, `?q=…`).
// Layer: Route
// Exports: Route

import { createFileRoute, useNavigate } from "@tanstack/react-router";

import {
  AppLibraryView,
  parseAppLibraryTab,
  type AppLibraryTab,
} from "~/components/appLibrary/AppLibraryView";

const MAX_QUERY_LENGTH = 120;

export const Route = createFileRoute("/_chat/apps")({
  validateSearch: (raw: Record<string, unknown>): { tab?: AppLibraryTab; q?: string } => {
    const tab = parseAppLibraryTab(raw.tab);
    const q = typeof raw.q === "string" ? raw.q.slice(0, MAX_QUERY_LENGTH) : "";
    // `apps` is the default, so `/apps` stays canonical without a `?tab=` param.
    return {
      ...(tab === undefined || tab === "apps" ? {} : { tab }),
      ...(q.length === 0 ? {} : { q }),
    };
  },
  component: AppsRoute,
});

function AppsRoute() {
  const { tab, q } = Route.useSearch();
  const navigate = useNavigate();
  const activeTab = tab ?? "apps";

  const openTab = (next: AppLibraryTab, query: string) => {
    void navigate({
      to: "/apps",
      search: {
        ...(next === "apps" ? {} : { tab: next }),
        // Plugins keep their own search field, so the shared query ends there.
        ...(next === "plugins" || query.length === 0 ? {} : { q: query }),
      },
      replace: true,
    });
  };

  return (
    <AppLibraryView
      tab={activeTab}
      query={q ?? ""}
      onTabChange={(next) => openTab(next, next === "plugins" ? "" : (q ?? ""))}
      onQueryChange={(next) => openTab(activeTab, next)}
    />
  );
}
