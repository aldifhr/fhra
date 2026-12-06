// FILE: spaceGrouping.ts
// Purpose: One ordering, naming, and labelling rule for every list that groups projects by Space.
// Layer: Spaces presentation utility
// Why: The composer project picker, the sidebar project menu, and the bulk move dialog each
//      rebuilt "active space first, then the rest" plus the `Name · Active` label by hand.
//      Three copies drift; this is the single source they all read from.

import { SPACE_ICON_NAMES, type SpaceIconName, type SpaceId } from "@fhra/contracts";

import type { Space } from "~/types";
import { t } from "~/i18n";

/** Fallback for a Space whose icon is unknown, and what the editor opens on. */
export const DEFAULT_SPACE_ICON: SpaceIconName = "bag";

export function isSpaceIconName(value: string): value is SpaceIconName {
  return (SPACE_ICON_NAMES as ReadonlyArray<string>).includes(value);
}

/**
 * Resolve a stale persisted selection to the first real Space. A receipt-fenced optimistic
 * selection remains usable until shell hydration reaches the command sequence. `null` only
 * means the workspace has no Space yet.
 */
export function resolveActiveSpaceId(
  activeSpaceId: SpaceId | null,
  spaces: ReadonlyArray<Space>,
  pendingActiveSpaceId: SpaceId | null = null,
): SpaceId | null {
  if (
    activeSpaceId !== null &&
    (activeSpaceId === pendingActiveSpaceId || spaces.some((space) => space.id === activeSpaceId))
  ) {
    return activeSpaceId;
  }
  return spaces[0]?.id ?? null;
}

/** Stable string key for a Space selection; `none` stands in for "no Space exists yet". */
export function spaceKey(spaceId: SpaceId | null): string {
  return spaceId ?? "none";
}

export interface SpaceGroup<T> {
  /** `null` groups items that predate a Space, before the workspace has one yet. */
  readonly spaceId: SpaceId | null;
  readonly name: string;
  readonly icon: SpaceIconName;
  readonly isActive: boolean;
  /** Group heading copy, including the active-space marker. */
  readonly label: string;
  readonly items: ReadonlyArray<T>;
  readonly key: string;
}

export function spaceDisplayName(
  spaceId: SpaceId | null | undefined,
  spaces: ReadonlyArray<Space>,
  translate: typeof t = t,
): string {
  if (!spaceId) return translate("workspace:noSpace");
  return spaces.find((space) => space.id === spaceId)?.name ?? translate("workspace:unknownSpace");
}

export function spaceDisplayIcon(
  spaceId: SpaceId | null | undefined,
  spaces: ReadonlyArray<Space>,
): SpaceIconName {
  if (!spaceId) return DEFAULT_SPACE_ICON;
  return spaces.find((space) => space.id === spaceId)?.icon ?? DEFAULT_SPACE_ICON;
}

/**
 * Space ids in the order every grouped project list presents them: the space you are
 * working in first, then the remaining spaces in their user-defined order.
 */
export function orderedSpaceIdsForPicker(
  spaces: ReadonlyArray<Space>,
  activeSpaceId: SpaceId | null,
): ReadonlyArray<SpaceId> {
  const rest = spaces.map((space) => space.id).filter((spaceId) => spaceId !== activeSpaceId);
  return activeSpaceId === null ? rest : [activeSpaceId, ...rest];
}

/** Groups any project-shaped list by Space, dropping empty groups. */
export function groupItemsBySpace<T>(
  input: {
    items: ReadonlyArray<T>;
    spaces: ReadonlyArray<Space>;
    activeSpaceId: SpaceId | null;
    spaceIdOf: (item: T) => SpaceId | null;
  },
  translate: typeof t = t,
): ReadonlyArray<SpaceGroup<T>> {
  const { activeSpaceId, items, spaceIdOf, spaces } = input;

  // Bucket in one pass, preserving each item's incoming order within its group. Insertion
  // order also records the orphans (see below) in the order they were met, so the ordered
  // ids below only have to describe the groups we actually want to place.
  const itemsBySpaceId = new Map<SpaceId | null, T[]>();
  for (const item of items) {
    const spaceId = spaceIdOf(item);
    const bucket = itemsBySpaceId.get(spaceId);
    if (bucket) bucket.push(item);
    else itemsBySpaceId.set(spaceId, [item]);
  }

  const orderedSpaceIds = orderedSpaceIdsForPicker(spaces, activeSpaceId);
  // An item can point at a space the snapshot has not caught up with (a delete still in
  // flight). Grouping strictly by known spaces would drop it from the list entirely, so
  // stragglers get their own trailing group rather than disappearing.
  const knownSpaceIds = new Set<SpaceId | null>(orderedSpaceIds);
  const orphanSpaceIds = [...itemsBySpaceId.keys()].filter(
    (spaceId) => !knownSpaceIds.has(spaceId),
  );

  return [...orderedSpaceIds, ...orphanSpaceIds].flatMap((spaceId) => {
    const groupItems = itemsBySpaceId.get(spaceId);
    if (!groupItems) return [];
    const isActive = spaceId === activeSpaceId;
    const name = spaceDisplayName(spaceId, spaces, translate);
    return [
      {
        spaceId,
        name,
        icon: spaceDisplayIcon(spaceId, spaces),
        isActive,
        label: isActive ? translate("workspace:activeSpaceLabel", { name }) : name,
        items: groupItems,
        key: spaceKey(spaceId),
      } satisfies SpaceGroup<T>,
    ];
  });
}
