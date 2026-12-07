// FILE: HubsEmptyState.tsx
// Purpose: The Hubs page body when no hub exists yet: a quiet framed panel that
//          explains what a hub is and offers the New hub action. The page around it
//          owns the route chrome and the title, so this renders as content only.
// Layer: Route UI component
// Exports: HubsEmptyState
// Depends on: the shared Empty primitives, Button, and the Hubs glyph.

import { AddPlusIcon, HubIcon } from "~/lib/icons";
import { useTranslation } from "~/i18n";

import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "./ui/empty";
import { Button } from "./ui/button";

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
    <Empty className="min-h-[18rem] rounded-xl border border-dashed border-[color:var(--color-border)]">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <HubIcon aria-hidden="true" />
        </EmptyMedia>
        <EmptyTitle>{t("common:noHubsYet")}</EmptyTitle>
        <EmptyDescription>
          {onCreate
            ? t("workspace:createAHubToCoordinateWorkAcrossThreads")
            : t("common:createOneFromTheSidebarToCoordinateWorkAcross")}
        </EmptyDescription>
      </EmptyHeader>
      {onCreate ? (
        <Button type="button" size="sm" variant="subtle" disabled={!canCreate} onClick={onCreate}>
          <AddPlusIcon className="size-3.5" aria-hidden="true" />
          {t("workspace:newHub")}
        </Button>
      ) : null}
    </Empty>
  );
}
