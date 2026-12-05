import { executionSessionStorage } from "./lib/hosts/executionStorage";
// FILE: railShellStore.ts
// Purpose: Per-window state for the rail layout: the active rail item, which panel the
//          panel column shows (Home or Spaces), and the Spaces drill-in project.
// Layer: Web UI store (executionSessionStorage, modeled on spacesUiStore)

import type { ProjectId } from "@fhra/contracts";
import { create } from "zustand";

import {
  RAIL_PANEL_ITEM_IDS,
  isWorkspaceSurfaceId,
  reconcileActiveRailItem,
  workspaceSurfaceForPathname,
  type RailItemId,
  type RailPanelItemId,
  type RailRouteItemId,
  type WorkspaceSurfaceId,
} from "./appRail.logic";

const STORAGE_KEY = "fhra:rail-shell:v1";

interface PersistedRailShellState {
  activeItem: RailItemId;
  panelView: RailPanelItemId;
  spacesProjectId: ProjectId | null;
  /**
   * The workspace surface the last navigation opened. Additive to the v1 payload: older
   * builds ignore the field, and it stays null while the legacy rail owns the surfaces.
   */
  activeSurface: WorkspaceSurfaceId | null;
}

const DEFAULT_RAIL_SHELL_STATE: PersistedRailShellState = {
  activeItem: "home",
  panelView: "home",
  spacesProjectId: null,
  activeSurface: null,
};

function isRailPanelItemId(value: unknown): value is RailPanelItemId {
  return (RAIL_PANEL_ITEM_IDS as ReadonlyArray<unknown>).includes(value);
}

function readPersisted(): PersistedRailShellState {
  if (typeof window === "undefined") {
    return DEFAULT_RAIL_SHELL_STATE;
  }
  try {
    const parsed = JSON.parse(
      executionSessionStorage.getItem(STORAGE_KEY) ?? "null",
    ) as Partial<PersistedRailShellState> | null;
    const panelView = isRailPanelItemId(parsed?.panelView) ? parsed.panelView : "home";
    return {
      // The active item is re-derived from the route on mount (reconcile), so only a
      // valid panel item is worth restoring here.
      activeItem: panelView,
      panelView,
      spacesProjectId:
        typeof parsed?.spacesProjectId === "string" ? (parsed.spacesProjectId as ProjectId) : null,
      activeSurface:
        typeof parsed?.activeSurface === "string" && isWorkspaceSurfaceId(parsed.activeSurface)
          ? parsed.activeSurface
          : null,
    };
  } catch {
    return DEFAULT_RAIL_SHELL_STATE;
  }
}

function persist(state: PersistedRailShellState): void {
  if (typeof window === "undefined") return;
  try {
    executionSessionStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        activeItem: state.activeItem,
        panelView: state.panelView,
        spacesProjectId: state.spacesProjectId,
        activeSurface: state.activeSurface,
      }),
    );
  } catch {
    // A blocked storage API must not make the rail unusable.
  }
}

interface RailShellState extends PersistedRailShellState {
  /** Route of the last reconcile; the active item re-syncs only when it changes. */
  reconciledRouteKey: string | null;
  selectPanelItem: (id: RailPanelItemId) => void;
  selectRouteItem: (id: RailRouteItemId) => void;
  openSpacesProject: (projectId: ProjectId) => void;
  closeSpacesProject: () => void;
  /** `projectIds: null` means the project list is not hydrated yet, so the drill-in is kept. */
  reconcile: (input: {
    pathname: string;
    onStudioSurface: boolean;
    projectIds: ReadonlySet<ProjectId> | null;
    /** The workspace rail section owns the surfaces; the rail keeps a panel item active. */
    workspaceMode: boolean;
  }) => void;
}

export const useRailShellStore = create<RailShellState>((set, get) => ({
  ...readPersisted(),
  reconciledRouteKey: null,
  selectPanelItem: (id) => {
    set({ activeItem: id, panelView: id });
    persist(get());
  },
  selectRouteItem: (id) => {
    set({ activeItem: id });
    persist(get());
  },
  openSpacesProject: (projectId) => {
    set({ spacesProjectId: projectId });
    persist(get());
  },
  closeSpacesProject: () => {
    set({ spacesProjectId: null });
    persist(get());
  },
  reconcile: ({ pathname, onStudioSurface, projectIds, workspaceMode }) => {
    const current = get();
    const routeKey = onStudioSurface ? `studio:${pathname}` : pathname;
    const spacesProjectId =
      current.spacesProjectId !== null &&
      projectIds !== null &&
      !projectIds.has(current.spacesProjectId)
        ? null
        : current.spacesProjectId;
    if (workspaceMode) {
      // The rail only ever highlights a panel item; the surface is its own layer, derived
      // from the route, so a deep link lands on the Workspace row without moving the rail.
      const activeItem = isRailPanelItemId(current.activeItem)
        ? current.activeItem
        : current.panelView;
      const activeSurface =
        workspaceSurfaceForPathname(pathname) ?? (onStudioSurface ? "studio" : null);
      if (
        activeItem === current.activeItem &&
        activeSurface === current.activeSurface &&
        spacesProjectId === current.spacesProjectId &&
        routeKey === current.reconciledRouteKey
      ) {
        return;
      }
      set({ activeItem, activeSurface, spacesProjectId, reconciledRouteKey: routeKey });
      persist(get());
      return;
    }
    // A clicked panel item stays active on a route item's route (Spaces while on Pull
    // requests); only a navigation re-syncs it.
    const activeItem =
      routeKey === current.reconciledRouteKey
        ? current.activeItem
        : reconcileActiveRailItem({
            current: current.activeItem,
            pathname,
            onStudioSurface,
            panelView: current.panelView,
          });
    if (
      activeItem === current.activeItem &&
      spacesProjectId === current.spacesProjectId &&
      routeKey === current.reconciledRouteKey
    ) {
      return;
    }
    set({
      activeItem,
      spacesProjectId,
      reconciledRouteKey: routeKey,
      activeSurface: null,
    });
    persist(get());
  },
}));
