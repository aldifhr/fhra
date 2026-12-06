// FILE: HubsEmptyState.tsx
// Purpose: The Hubs page when no hub exists yet. Renders on the shared route card, like
//          the Automations landing, so the panel seam, surface fill, and route header match
//          every other view instead of floating on the bare shell.
// Layer: Route UI component
// Exports: HubsEmptyState
// Depends on: RouteInsetSurface, RouteSurface, Button.

import { RouteInsetSurface } from "./RouteInsetSurface";
import { RouteSurface, RouteSurfaceHeader } from "./RouteSurface";
import { Button } from "./ui/button";
import { useTranslation } from "~/i18n";

export function HubsEmptyState({
  canCreate = false,
  onCreate,
}: {
  /** Disabled until the server reports its Hubs folder, which creating one needs. */
  readonly canCreate?: boolean;
  /** Opens the New hub dialog; omitted by callers that only explain the empty state. */
  readonly onCreate?: (() => void) | undefined;
}) {
  const { t } = useTranslation();

  return (
    <RouteInsetSurface>
      <RouteSurface>
        <RouteSurfaceHeader />
        <main className="flex min-h-0 flex-1 flex-col items-center justify-center gap-1 px-6 pb-16 text-center">
          <p className="text-ui-lg font-medium text-foreground">{t("common:noHubsYet")}</p>
          <p className="text-ui text-muted-foreground">
            {onCreate
              ? t("workspace:createAHubToCoordinateWorkAcrossThreads")
              : t("common:createOneFromTheSidebarToCoordinateWorkAcross")}
          </p>
          {onCreate ? (
            <Button
              type="button"
              size="sm"
              className="mt-4"
              disabled={!canCreate}
              onClick={onCreate}
            >
              {t("workspace:newHub")}
            </Button>
          ) : null}
        </main>
      </RouteSurface>
    </RouteInsetSurface>
  );
}
