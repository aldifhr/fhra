// FILE: appRail.logic.ts
// Purpose: Pure rules for the rail layout's tab strip: item ids, route item order, and
//          which item is active for a pathname, plus the Spaces panel's section list.
// Layer: Web shell logic
// Exports: rail item ids/types, rail item order and visibility, railItemForPathname,
//          reconcileActiveRailItem, buildRailSpacesSections, withKanbanWorkspaceRow

import type { ProjectId, SpaceId } from "@fhra/contracts";

import {
  groupItemsBySpace,
  orderedSpaceIdsForPicker,
  spaceDisplayName,
  spaceKey,
} from "./lib/spaceGrouping";
import { normalizeIdOrder, normalizeKnownIds, placeNewIdAfter } from "./lib/orderedIds";
import type { SidebarNavItemId } from "./sidebarNavOrdering";
import type { Space } from "./types";
import { t } from "~/i18n";

/** Rail items that switch the panel content instead of navigating. */
export const RAIL_PANEL_ITEM_IDS = ["home", "spaces"] as const;
export type RailPanelItemId = (typeof RAIL_PANEL_ITEM_IDS)[number];
/**
 * Rail items that navigate to a route. "New thread" stays in the panel, never the rail;
 * Inbox is available in Stable and Beta (see INBOX_ON).
 */
export type RailRouteItemId =
  | Exclude<SidebarNavItemId, "newThread">
  | "notes"
  | "whiteboards"
  | "apps"
  | "studio"
  | "settings";
export type RailItemId = RailPanelItemId | RailRouteItemId;

/**
 * Rail items in the saved rail order, with the ones the user hid. Settings stays pinned at the bottom.
 * Hubs ("studio") is shown by default like the rest; see HUBS_RAIL_DEFAULT_MIGRATION_STORAGE_KEY
 * for settings saved while it started hidden.
 */
export const RAIL_ORDERABLE_ITEM_IDS = [
  "home",
  "inbox",
  "canvas",
  "notes",
  "whiteboards",
  "spaces",
  "kanban",
  "tasks",
  "pullRequests",
  "automations",
  "apps",
  "studio",
] as const;
export type RailOrderableItemId = (typeof RAIL_ORDERABLE_ITEM_IDS)[number];
export const DEFAULT_HIDDEN_RAIL_ITEMS: readonly RailOrderableItemId[] = [];

const RAIL_ORDERABLE_ITEM_ID_SET: ReadonlySet<string> = new Set(RAIL_ORDERABLE_ITEM_IDS);

export function isRailOrderableItemId(value: string): value is RailOrderableItemId {
  return RAIL_ORDERABLE_ITEM_ID_SET.has(value);
}

/** Whether an id is one of the rail's own panel items (Home or Spaces). */
export function isRailPanelItemId(value: string): value is RailPanelItemId {
  return (RAIL_PANEL_ITEM_IDS as ReadonlyArray<string>).includes(value);
}

/**
 * Destinations that move out of the rail into the panel's Workspace section (see
 * `RAIL_WORKSPACE_SECTION_BETA_FEATURE`). Settings stays pinned at the rail's bottom and is
 * not a workspace surface.
 */
export const WORKSPACE_SURFACE_IDS = [
  "inbox",
  "canvas",
  "notes",
  "whiteboards",
  "kanban",
  "tasks",
  "pullRequests",
  "automations",
  "apps",
  "studio",
] as const;
export type WorkspaceSurfaceId = (typeof WORKSPACE_SURFACE_IDS)[number];

const WORKSPACE_SURFACE_ID_SET: ReadonlySet<string> = new Set(WORKSPACE_SURFACE_IDS);

export function isWorkspaceSurfaceId(value: string): value is WorkspaceSurfaceId {
  return WORKSPACE_SURFACE_ID_SET.has(value);
}

export const DEFAULT_HIDDEN_WORKSPACE_SURFACES: readonly WorkspaceSurfaceId[] = [];

/** The Workspace section's saved order, dropping unknown and duplicate entries. */
export function normalizeWorkspaceSectionOrder(order: readonly string[]): WorkspaceSurfaceId[] {
  return normalizeIdOrder(order, WORKSPACE_SURFACE_IDS, isWorkspaceSurfaceId);
}

export function normalizeHiddenWorkspaceSurfaces(hidden: readonly string[]): WorkspaceSurfaceId[] {
  return normalizeKnownIds(hidden, isWorkspaceSurfaceId);
}

/** Whether a workspace surface exists on this host at all. */
export function isWorkspaceSurfaceAvailable(
  id: WorkspaceSurfaceId,
  availability: RailAvailability,
): boolean {
  if (id === "studio") return availability.studioAvailable;
  if (id === "inbox") return availability.inboxAvailable;
  return true;
}

/**
 * The Workspace rows in the user's order. A hidden surface stays listed while it is the
 * open surface, so hiding a row never strands the user in it.
 */
export function buildWorkspaceSectionOrder(
  input: {
    order: readonly WorkspaceSurfaceId[];
    hidden: ReadonlySet<WorkspaceSurfaceId>;
    activeSurface: WorkspaceSurfaceId | null;
  } & RailAvailability,
): WorkspaceSurfaceId[] {
  return input.order.filter(
    (id) =>
      isWorkspaceSurfaceAvailable(id, input) &&
      (!input.hidden.has(id) || id === input.activeSurface),
  );
}

/**
 * Surfaces that read the focused project's own content and take its `projectId` when the
 * panel is in project context. Kanban stands in for Tasks when that surface is unavailable.
 * Canvas, Notes, Pull requests, and Whiteboards belong to a project, so they only exist in
 * project context.
 */
export const PROJECT_SCOPED_WORKSPACE_SURFACE_IDS = [
  "inbox",
  "canvas",
  "notes",
  "whiteboards",
  "kanban",
  "tasks",
  "pullRequests",
] as const;

/**
 * Surfaces with no app-wide destination: they are listed only under a project.
 * Tasks and Kanban share one slot, so both stay out of Home whichever is active.
 */
export const PROJECT_ONLY_WORKSPACE_SURFACE_IDS = [
  "canvas",
  "kanban",
  "notes",
  "pullRequests",
  "tasks",
  "whiteboards",
] as const;

/** Whether a Workspace row is scoped to the focused project rather than the whole app. */
export function isProjectScopedWorkspaceSurface(id: WorkspaceSurfaceId): boolean {
  return (PROJECT_SCOPED_WORKSPACE_SURFACE_IDS as ReadonlyArray<WorkspaceSurfaceId>).includes(id);
}

/** Whether a Workspace row is hidden on Home and listed only under a project. */
export function isProjectOnlyWorkspaceSurface(id: WorkspaceSurfaceId): boolean {
  return (PROJECT_ONLY_WORKSPACE_SURFACE_IDS as ReadonlyArray<WorkspaceSurfaceId>).includes(id);
}

/**
 * The Workspace rows for the panel's current context. Home lists the app-wide surfaces
 * (project-only rows such as Canvas, Notes, Pull requests, Tasks, and Whiteboards stay hidden); a focused
 * project keeps
 * only the rows that read that project.
 */
export function workspaceSectionForProject(
  ids: readonly WorkspaceSurfaceId[],
  projectId: ProjectId | null,
): WorkspaceSurfaceId[] {
  if (projectId === null) return ids.filter((id) => !isProjectOnlyWorkspaceSurface(id));
  return ids.filter(isProjectScopedWorkspaceSurface);
}

/**
 * The Workspace rows with Kanban's own row restored beside Tasks. The sidebar keeps a
 * direct way into the board in every project: while the Tasks surface holds the shared
 * slot, Kanban would otherwise be reachable only by navigating to /kanban. A Kanban row
 * the user hid stays hidden, and the row joins right after the shared slot.
 */
export function withKanbanWorkspaceRow(
  ids: readonly WorkspaceSurfaceId[],
  hidden: ReadonlySet<WorkspaceSurfaceId>,
): WorkspaceSurfaceId[] {
  if (ids.includes("kanban") || hidden.has("kanban")) {
    return [...ids];
  }
  const slotIndex = ids.indexOf("tasks");
  if (slotIndex === -1) {
    return [...ids, "kanban"];
  }
  return [...ids.slice(0, slotIndex + 1), "kanban", ...ids.slice(slotIndex + 1)];
}

/** The workspace surface a pathname belongs to, or null for chat, thread, and Settings routes. */
export function workspaceSurfaceForPathname(pathname: string): WorkspaceSurfaceId | null {
  const item = railItemForPathname(pathname);
  return item === null || item === "settings" ? null : item;
}

/** Home is the rail's anchor for the panel: it can move but never be hidden. */
export function railItemCanHide(id: RailOrderableItemId): boolean {
  return id !== "home";
}

export function normalizeRailItemOrder(order: readonly string[]): RailOrderableItemId[] {
  const normalized = normalizeIdOrder(order, RAIL_ORDERABLE_ITEM_IDS, isRailOrderableItemId);
  // Inbox shipped after users saved an order: it joins next to Home, as by default.
  return placeNewIdAfter(normalized, order, "inbox", "home");
}

export function normalizeHiddenRailItems(hidden: readonly string[]): RailOrderableItemId[] {
  return normalizeKnownIds(hidden, isRailOrderableItemId).filter(railItemCanHide);
}

export interface RailAvailability {
  /** Studio needs its section enabled in Settings. */
  readonly studioAvailable: boolean;
  /** Whether this host offers Inbox. */
  readonly inboxAvailable: boolean;
}

/** Whether an item exists on this host at all: the rail skips the ones it lacks. */
export function isRailItemAvailable(id: RailOrderableItemId, availability: RailAvailability) {
  if (id === "studio") return availability.studioAvailable;
  // Canvas ships in Stable and Beta; without Fhra Pro it stays listed, marked "Pro".
  if (id === "inbox") return availability.inboxAvailable;
  return true;
}

/**
 * The rail's top items in the user's order. Hidden items drop out unless they are the
 * active item, so hiding a section never strands the user in it.
 */
export function buildRailItemOrder(
  input: {
    order: readonly RailOrderableItemId[];
    hidden: ReadonlySet<RailOrderableItemId>;
    activeItem: RailItemId;
  } & RailAvailability,
): RailOrderableItemId[] {
  return input.order.filter(
    (id) => isRailItemAvailable(id, input) && (!input.hidden.has(id) || id === input.activeItem),
  );
}

/** A Space or a single project the user added to the rail from its "…" menu. */
export type RailShortcut =
  | { readonly kind: "space"; readonly key: string; readonly spaceId: SpaceId | null }
  | { readonly kind: "project"; readonly key: string; readonly projectId: ProjectId };

const SPACE_SHORTCUT_PREFIX = "space:";
const PROJECT_SHORTCUT_PREFIX = "project:";

export function railSpaceShortcutKey(spaceId: SpaceId | null): string {
  return `${SPACE_SHORTCUT_PREFIX}${spaceKey(spaceId)}`;
}

export function railProjectShortcutKey(projectId: ProjectId): string {
  return `${PROJECT_SHORTCUT_PREFIX}${projectId}`;
}

/**
 * The persisted shortcut keys that still point at something, in their saved order: unknown,
 * deleted, and duplicate entries drop out. Every shortcut now points at a stored Space.
 */
export function resolveRailShortcuts(input: {
  keys: readonly string[];
  spaceIds: ReadonlySet<SpaceId>;
  projectIds: ReadonlySet<ProjectId>;
}): RailShortcut[] {
  const seen = new Set<string>();
  const shortcuts: RailShortcut[] = [];
  for (const key of input.keys) {
    if (seen.has(key)) continue;
    seen.add(key);
    if (key.startsWith(SPACE_SHORTCUT_PREFIX)) {
      const id = key.slice(SPACE_SHORTCUT_PREFIX.length);
      if (input.spaceIds.has(id as SpaceId)) {
        shortcuts.push({ kind: "space", key, spaceId: id as SpaceId });
      }
    } else if (key.startsWith(PROJECT_SHORTCUT_PREFIX)) {
      const id = key.slice(PROJECT_SHORTCUT_PREFIX.length) as ProjectId;
      if (input.projectIds.has(id)) shortcuts.push({ kind: "project", key, projectId: id });
    }
  }
  return shortcuts;
}

/** Adds a shortcut at the end of the rail, or removes it when it is already there. */
export function toggleRailShortcutKey(keys: readonly string[], key: string): string[] {
  return keys.includes(key) ? keys.filter((entry) => entry !== key) : [...keys, key];
}

/**
 * The shortcut that stands for what the panel shows, so exactly one rail item is active:
 * a pinned Space while Home shows that Space, a pinned project while Spaces shows its threads.
 */
export function resolveActiveRailShortcutKey(input: {
  activeItem: RailItemId;
  activeSpaceId: SpaceId | null;
  spacesProjectId: ProjectId | null;
  shortcuts: readonly RailShortcut[];
}): string | null {
  for (const shortcut of input.shortcuts) {
    if (
      shortcut.kind === "space" &&
      input.activeItem === "home" &&
      shortcut.spaceId === input.activeSpaceId
    ) {
      return shortcut.key;
    }
    if (
      shortcut.kind === "project" &&
      input.activeItem === "spaces" &&
      shortcut.projectId === input.spacesProjectId
    ) {
      return shortcut.key;
    }
  }
  return null;
}

/**
 * Whether the panel column shows next to the rail for the active item. Every section either
 * owns a panel (Home/Spaces: projects and threads; Automations, Studio, Settings: their own
 * lists) or takes the full width: Kanban, Tasks, Pull requests, and Inbox each own
 * their page layout.
 */
export function railItemShowsPanel(id: RailItemId): boolean {
  return (
    id !== "canvas" &&
    id !== "notes" &&
    id !== "whiteboards" &&
    id !== "kanban" &&
    id !== "tasks" &&
    id !== "pullRequests" &&
    id !== "inbox" &&
    id !== "apps"
  );
}

function matchesRoute(pathname: string, route: string): boolean {
  return pathname === route || pathname.startsWith(`${route}/`);
}

/**
 * Whether a pathname is a project page (`/project/:projectId`): the rail's project icons
 * open it, so its parameter is the project the rail and its panel work in.
 */
export function isProjectPagePathname(pathname: string): boolean {
  return matchesRoute(pathname, "/project");
}

/** The route rail item that owns a pathname, or null for thread and chat-index routes. */
export function railItemForPathname(pathname: string): RailRouteItemId | null {
  if (matchesRoute(pathname, "/canvas")) return "canvas";
  if (matchesRoute(pathname, "/notes")) return "notes";
  if (matchesRoute(pathname, "/whiteboards")) return "whiteboards";
  // App Themes, Plugins, and Skills merged into `/apps`: old links keep the Apps
  // rail item active.
  if (matchesRoute(pathname, "/app-themes")) return "apps";
  if (matchesRoute(pathname, "/plugins")) return "apps";
  if (matchesRoute(pathname, "/skills")) return "apps";
  if (matchesRoute(pathname, "/apps")) return "apps";
  if (matchesRoute(pathname, "/inbox")) return "inbox";
  if (matchesRoute(pathname, "/kanban")) return "kanban";
  if (matchesRoute(pathname, "/tasks")) return "tasks";
  if (matchesRoute(pathname, "/pull-requests")) return "pullRequests";
  if (matchesRoute(pathname, "/automations")) return "automations";
  // The rail item keeps its stored id "studio"; Hubs live at /hubs (the list) and at
  // /hub/<hub-id> (one hub), with legacy redirects.
  if (
    matchesRoute(pathname, "/hubs") ||
    matchesRoute(pathname, "/hub") ||
    matchesRoute(pathname, "/groups") ||
    matchesRoute(pathname, "/studio")
  )
    return "studio";
  if (matchesRoute(pathname, "/settings")) return "settings";
  return null;
}

/**
 * Re-syncs the active item after navigation: a route item wins when the pathname is its
 * route (shortcut, deep link, command palette); a Studio thread lives at a plain thread
 * path, so the sidebar's Studio detection counts as the Studio route; anywhere else the
 * current panel item is active, so exactly one rail item is active at a time.
 */
export function reconcileActiveRailItem(input: {
  current: RailItemId;
  pathname: string;
  onStudioSurface: boolean;
  panelView: RailPanelItemId;
}): RailItemId {
  return (
    railItemForPathname(input.pathname) ?? (input.onStudioSurface ? "studio" : input.panelView)
  );
}

export interface RailSpacesSection<T> {
  readonly key: string;
  readonly spaceId: SpaceId | null;
  readonly name: string;
  readonly items: ReadonlyArray<T>;
}

/**
 * Spaces panel sections in the shared picker order (active space, the rest, then spaces the
 * snapshot has not caught up with). Empty spaces stay listed so they can show their empty
 * state. Items without a Space yet land in a trailing "No space" section.
 */
export function buildRailSpacesSections<T>(
  input: {
    items: ReadonlyArray<T>;
    spaces: ReadonlyArray<Space>;
    activeSpaceId: SpaceId | null;
    spaceIdOf: (item: T) => SpaceId | null;
  },
  translate: typeof t = t,
): RailSpacesSection<T>[] {
  const groups = groupItemsBySpace(input, translate);
  const groupByKey = new Map(groups.map((group) => [group.key, group]));
  const orderedKeys = new Set<string>();
  const sections: RailSpacesSection<T>[] = [];
  for (const spaceId of orderedSpaceIdsForPicker(input.spaces, input.activeSpaceId)) {
    const key = spaceKey(spaceId);
    orderedKeys.add(key);
    const group = groupByKey.get(key);
    sections.push({
      key,
      spaceId,
      name: group?.name ?? spaceDisplayName(spaceId, input.spaces, translate),
      items: group?.items ?? [],
    });
  }
  for (const group of groups) {
    if (!orderedKeys.has(group.key)) {
      sections.push({
        key: group.key,
        spaceId: group.spaceId,
        name: group.name,
        items: group.items,
      });
    }
  }
  if (sections.length === 0) {
    sections.push({
      key: spaceKey(null),
      spaceId: null,
      name: spaceDisplayName(null, input.spaces, translate),
      items: [],
    });
  }
  return sections;
}
