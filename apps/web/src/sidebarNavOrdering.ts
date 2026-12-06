// FILE: sidebarNavOrdering.ts
// Purpose: Names the primary navigation destinations and resolves the shared Kanban/Tasks slot.
// Layer: Web settings utility
// Exports: nav item ids and the Kanban/Tasks slot resolver.

/** The rail drops Inbox only where INBOX_ON is off. */
export const SIDEBAR_NAV_ITEM_IDS = [
  "newThread",
  "inbox",
  "canvas",
  "kanban",
  "tasks",
  "pullRequests",
  "automations",
] as const;

export type SidebarNavItemId = (typeof SIDEBAR_NAV_ITEM_IDS)[number];

/**
 * The panel's primary slot offers "New thread" only while the panel is scoped to a
 * project: threads belong to projects, and Home starts chats from its Chats section and
 * the header tab strip.
 */
export function panelPrimaryNavItems(activeProjectId: string | null): readonly SidebarNavItemId[] {
  return activeProjectId === null ? [] : ["newThread"];
}

/**
 * Kanban and Tasks share one slot in the nav and rail (see tasksSurface.ts for which one
 * shows). Both ids stay valid in persisted settings so neither app loses its layout: the enabled surface takes the position
 * of whichever of the two comes first in the stored order, and the other is left out.
 */
export function resolveTasksSurfaceSlot<Id extends string>(
  order: readonly Id[],
  tasksEnabled: boolean,
): Id[] {
  const active = (tasksEnabled ? "tasks" : "kanban") as Id;
  let placed = false;
  const resolved: Id[] = [];
  for (const id of order) {
    if (id !== "kanban" && id !== "tasks") {
      resolved.push(id);
    } else if (!placed) {
      resolved.push(active);
      placed = true;
    }
  }
  return resolved;
}
