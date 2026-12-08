// FILE: SpaceEmptyState.tsx
// Purpose: The one empty state for the sidebar project list, across every Space.
// Layer: Sidebar / Spaces UI
// Why: Spaces each had their own empty state (plain centred text vs. a dashed
//      card with an icon bubble), so the list changed character as you moved between tabs.
//      One component, one voice: a title, a line of orientation, and an action only where
//      there is something to do.

import { SIDEBAR_EMPTY_STATE_CLASS_NAME } from "~/sidebarRowStyles";
import type { Space } from "~/types";
import { Button } from "./ui/button";
import { useTranslation } from "~/i18n";

export function SpaceEmptyState(props: {
  /** `null` only before the first Space arrives from the server. */
  space: Space | null;
  /** Whether any project exists outside this Space — i.e. whether there is anything to file. */
  hasProjectsElsewhere: boolean;
  onMoveProjects: () => void;
}) {
  const { t } = useTranslation();

  // A workspace with no Space yet, or no projects at all, has nothing to file. Naming an
  // empty state here would dress a global "nothing yet" up as a per-Space problem, and the
  // bulk-move action below would open a picker with nothing in it.
  if (!props.space || !props.hasProjectsElsewhere) {
    return <p className={SIDEBAR_EMPTY_STATE_CLASS_NAME}>{t("common:emptyStates_noProjects")}</p>;
  }

  return (
    <div className="px-2 pt-4 pb-1 text-center">
      <p className="text-ui text-muted-foreground">
        {t("common:isEmpty", { value0: props.space.name })}
      </p>
      <p className="mx-auto mt-1 max-w-52 text-ui-xs leading-4 text-[var(--color-text-foreground-tertiary)]">
        {t("common:moveProjectsHereOrRightClickAProjectTo")}
      </p>
      <Button size="xs" variant="outline" className="mt-3" onClick={props.onMoveProjects}>
        {t("common:moveProjectsHere")}
      </Button>
    </div>
  );
}
