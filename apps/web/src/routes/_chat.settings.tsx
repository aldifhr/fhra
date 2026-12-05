// FILE: _chat.settings.tsx
// Purpose: Compatibility shim for legacy `/settings` deep links. The page is gone: this
//          route opens the global settings modal and replaces the URL with Home.
// Layer: Route screen
// Exports: Settings route component for `/settings`

import { createFileRoute, Navigate, useNavigate, useSearch } from "@tanstack/react-router";
import { useEffect, useRef } from "react";

import type { ProviderKind } from "@fhra/contracts";
import { useSettingsComputerRoute } from "../lib/hosts/settingsComputer";
import { readWorkspaceFrame } from "../lib/hosts/workspaceFrame";
import { isProviderKind } from "../providerOrdering";
import { normalizeSettingsSection } from "../settingsNavigation";
import { useSettingsDialogStore } from "../settingsDialogStore";

function SettingsRoute() {
  const search = useSearch({ strict: false }) as Record<string, unknown>;
  const section = normalizeSettingsSection(search.section);
  const redirecting = useSettingsComputerRoute(section, search);
  const connectors = search.section === "connectors";
  const navigate = useNavigate();
  const openedRef = useRef(false);

  useEffect(() => {
    if (openedRef.current || redirecting || connectors) return;
    openedRef.current = true;
    useSettingsDialogStore.getState().openSettings({
      section,
      target: typeof search.target === "string" ? search.target : undefined,
      account: typeof search.account === "string" ? search.account : undefined,
      provider:
        typeof search.provider === "string" && isProviderKind(search.provider)
          ? (search.provider as ProviderKind)
          : undefined,
      computer: typeof search.computer === "string" ? search.computer : undefined,
    });
    // A deep link must not leave /settings in the controller URL. Replace it with
    // Home instead of going back, which can bounce through a remote redirect chain.
    // A workspace frame keeps its own hidden URL so host-owned settings can stay there.
    if (!readWorkspaceFrame()) void navigate({ to: "/", replace: true });
  }, [
    connectors,
    navigate,
    redirecting,
    search.account,
    search.computer,
    search.provider,
    search.target,
    section,
  ]);

  // Connectors moved to the Plugins surface; keep old deep links working.
  if (connectors) return <Navigate to="/plugins" replace />;
  return null;
}

export const Route = createFileRoute("/_chat/settings")({
  component: SettingsRoute,
});
