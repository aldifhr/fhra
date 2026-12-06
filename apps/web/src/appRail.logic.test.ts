import { ProjectId, SpaceId } from "@fhra/contracts";
import { describe, expect, it } from "vitest";

import type { Space } from "./types";
import {
  buildRailItemOrder,
  buildRailSpacesSections,
  buildWorkspaceSectionOrder,
  isProjectPagePathname,
  isRailPanelItemId,
  isWorkspaceSurfaceId,
  normalizeHiddenWorkspaceSurfaces,
  normalizeWorkspaceSectionOrder,
  railItemShowsPanel,
  railProjectShortcutKey,
  railSpaceShortcutKey,
  resolveActiveRailShortcutKey,
  resolveRailShortcuts,
  toggleRailShortcutKey,
  railItemForPathname,
  workspaceSectionForProject,
  withKanbanWorkspaceRow,
  reconcileActiveRailItem,
  normalizeHiddenRailItems,
  normalizeRailItemOrder,
  isRailItemAvailable,
  RAIL_ORDERABLE_ITEM_IDS,
  WORKSPACE_SURFACE_IDS,
  workspaceSurfaceForPathname,
} from "./appRail.logic";

describe("rail item order", () => {
  it("completes a saved order with new items and drops unknown or duplicate ids", () => {
    expect(normalizeRailItemOrder(["automations", "gone", "home", "automations"])).toEqual([
      "automations",
      "home",
      "inbox",
      "canvas",
      "notes",
      "whiteboards",
      "spaces",
      "kanban",
      "tasks",
      "pullRequests",
      "apps",
      "studio",
    ]);
  });

  it("slots Inbox next to Home in orders saved before it shipped, then keeps its place", () => {
    expect(normalizeRailItemOrder(["kanban", "home", "spaces"])).toEqual([
      "kanban",
      "home",
      "inbox",
      "spaces",
      "canvas",
      "notes",
      "whiteboards",
      "tasks",
      "pullRequests",
      "automations",
      "apps",
      "studio",
    ]);
    expect(normalizeRailItemOrder(["home", "spaces", "inbox"]).slice(0, 3)).toEqual([
      "home",
      "spaces",
      "inbox",
    ]);
  });

  it("never keeps Home hidden", () => {
    expect(normalizeHiddenRailItems(["home", "kanban", "gone", "kanban"])).toEqual(["kanban"]);
  });

  it("drops hidden items unless active, and Studio or Inbox unless available", () => {
    const order = normalizeRailItemOrder([]);
    expect(
      buildRailItemOrder({
        order,
        hidden: new Set(["spaces", "automations"]),
        activeItem: "automations",
        studioAvailable: false,
        inboxAvailable: false,
      }),
    ).toEqual([
      "home",
      "canvas",
      "notes",
      "whiteboards",
      "kanban",
      "tasks",
      "pullRequests",
      "automations",
      "apps",
    ]);
    expect(
      buildRailItemOrder({
        order,
        hidden: new Set(),
        activeItem: "home",
        studioAvailable: true,
        inboxAvailable: true,
      }),
    ).toEqual(order);
  });

  it("offers Inbox and Studio on the rail only where they exist", () => {
    const stable = { studioAvailable: false, inboxAvailable: false };
    expect(RAIL_ORDERABLE_ITEM_IDS.filter((id) => isRailItemAvailable(id, stable))).toEqual([
      "home",
      "canvas",
      "notes",
      "whiteboards",
      "spaces",
      "kanban",
      "tasks",
      "pullRequests",
      "automations",
      "apps",
    ]);
    expect(isRailItemAvailable("inbox", { studioAvailable: false, inboxAvailable: true })).toBe(
      true,
    );
  });

  it("keeps Canvas on the rail everywhere; Fhra Pro only marks it", () => {
    for (const studioAvailable of [false, true])
      for (const inboxAvailable of [false, true])
        expect(isRailItemAvailable("canvas", { studioAvailable, inboxAvailable })).toBe(true);
  });
});

describe("rail shortcuts", () => {
  const work = SpaceId.makeUnsafe("space-work");
  const alpha = ProjectId.makeUnsafe("project-alpha");

  it("keeps saved shortcuts that still exist, in order, without duplicates", () => {
    const shortcuts = resolveRailShortcuts({
      keys: [
        railProjectShortcutKey(alpha),
        railSpaceShortcutKey(null),
        "space:gone",
        railProjectShortcutKey(alpha),
        railSpaceShortcutKey(work),
      ],
      spaceIds: new Set([work]),
      projectIds: new Set([alpha]),
    });
    expect(shortcuts.map((shortcut) => shortcut.key)).toEqual([
      railProjectShortcutKey(alpha),
      railSpaceShortcutKey(work),
    ]);
  });

  it("toggles a shortcut in and out at the end of the rail", () => {
    const key = railSpaceShortcutKey(work);
    expect(toggleRailShortcutKey(["a"], key)).toEqual(["a", key]);
    expect(toggleRailShortcutKey(["a", key], key)).toEqual(["a"]);
  });

  it("marks the shortcut that matches what the panel shows", () => {
    const shortcuts = resolveRailShortcuts({
      keys: [railSpaceShortcutKey(work), railProjectShortcutKey(alpha)],
      spaceIds: new Set([work]),
      projectIds: new Set([alpha]),
    });
    const base = { shortcuts, activeSpaceId: work, spacesProjectId: alpha };
    expect(resolveActiveRailShortcutKey({ ...base, activeItem: "home" })).toBe(
      railSpaceShortcutKey(work),
    );
    expect(resolveActiveRailShortcutKey({ ...base, activeItem: "spaces" })).toBe(
      railProjectShortcutKey(alpha),
    );
    expect(resolveActiveRailShortcutKey({ ...base, activeItem: "kanban" })).toBeNull();
  });
});

describe("railItemShowsPanel", () => {
  it("hides the panel only for the full-width sections", () => {
    expect(railItemShowsPanel("kanban")).toBe(false);
    expect(railItemShowsPanel("tasks")).toBe(false);
    expect(railItemShowsPanel("pullRequests")).toBe(false);
    expect(railItemShowsPanel("inbox")).toBe(false);
    for (const id of ["notes", "whiteboards", "apps"] as const) {
      expect(railItemShowsPanel(id)).toBe(false);
    }
    for (const id of ["home", "spaces", "automations", "studio", "settings"] as const) {
      expect(railItemShowsPanel(id)).toBe(true);
    }
  });
});

describe("isProjectPagePathname", () => {
  it("recognizes the project pages the rail's project icons open", () => {
    expect(isProjectPagePathname("/project/project-a")).toBe(true);
    expect(isProjectPagePathname("/project/project-a/thread/thread-a")).toBe(true);
    expect(isProjectPagePathname("/project/")).toBe(true);
    expect(isProjectPagePathname("/projectish")).toBe(false);
    expect(isProjectPagePathname("/chat/thread-a")).toBe(false);
    expect(isProjectPagePathname("/")).toBe(false);
  });
});

describe("railItemForPathname", () => {
  it("maps route prefixes to their rail item and everything else to null", () => {
    expect(railItemForPathname("/inbox")).toBe("inbox");
    expect(railItemForPathname("/kanban")).toBe("kanban");
    expect(railItemForPathname("/tasks")).toBe("tasks");
    expect(railItemForPathname("/pull-requests/42")).toBe("pullRequests");
    expect(railItemForPathname("/automations")).toBe("automations");
    expect(railItemForPathname("/studio/abc")).toBe("studio");
    expect(railItemForPathname("/groups")).toBe("studio");
    expect(railItemForPathname("/hubs")).toBe("studio");
    expect(railItemForPathname("/hub/alpha")).toBe("studio");
    expect(railItemForPathname("/hubish")).toBeNull();
    expect(railItemForPathname("/settings")).toBe("settings");
    expect(railItemForPathname("/skills")).toBe("apps");
    expect(railItemForPathname("/skills/")).toBe("apps");
    expect(railItemForPathname("/plugins")).toBe("apps");
    expect(railItemForPathname("/plugins/")).toBe("apps");
    expect(railItemForPathname("/notes")).toBe("notes");
    expect(railItemForPathname("/notes/")).toBe("notes");
    expect(railItemForPathname("/whiteboards")).toBe("whiteboards");
    expect(railItemForPathname("/apps")).toBe("apps");
    expect(railItemForPathname("/app-themes")).toBe("apps");
    expect(railItemForPathname("/kanbanish")).toBeNull();
    expect(railItemForPathname("/")).toBeNull();
    expect(railItemForPathname("/thread-1")).toBeNull();
  });
});

describe("reconcileActiveRailItem", () => {
  it("lets a route match win and otherwise falls back to the current panel", () => {
    const base = { onStudioSurface: false, panelView: "spaces" } as const;
    expect(reconcileActiveRailItem({ ...base, current: "spaces", pathname: "/kanban" })).toBe(
      "kanban",
    );
    expect(reconcileActiveRailItem({ ...base, current: "kanban", pathname: "/thread-1" })).toBe(
      "spaces",
    );
    expect(reconcileActiveRailItem({ ...base, current: "settings", pathname: "/skills" })).toBe(
      "apps",
    );
  });

  it("keeps Studio active on a Studio thread's plain thread path", () => {
    expect(
      reconcileActiveRailItem({
        current: "studio",
        pathname: "/thread-1",
        onStudioSurface: true,
        panelView: "home",
      }),
    ).toBe("studio");
  });
});

describe("workspace surfaces", () => {
  it("knows the Workspace ids and keeps them out of the rail panel ids", () => {
    expect(WORKSPACE_SURFACE_IDS).toContain("inbox");
    expect(WORKSPACE_SURFACE_IDS).not.toContain("settings");
    expect(isWorkspaceSurfaceId("skills")).toBe(false);
    expect(isWorkspaceSurfaceId("apps")).toBe(true);
    expect(isWorkspaceSurfaceId("settings")).toBe(false);
    expect(isRailPanelItemId("home")).toBe(true);
    expect(isRailPanelItemId("inbox")).toBe(false);
  });

  it("completes a saved order with new surfaces and drops unknown or duplicate ids", () => {
    expect(normalizeWorkspaceSectionOrder(["automations", "gone", "inbox", "automations"])).toEqual(
      [
        "automations",
        "inbox",
        "canvas",
        "notes",
        "whiteboards",
        "kanban",
        "tasks",
        "pullRequests",
        "apps",
        "studio",
      ],
    );
  });

  it("normalizes hidden surfaces and never lets the rail keys leak in", () => {
    expect(normalizeHiddenWorkspaceSurfaces(["home", "inbox", "inbox"])).toEqual(["inbox"]);
  });

  it("drops hidden rows unless they are the open surface, and gates Hubs and Inbox", () => {
    expect(
      buildWorkspaceSectionOrder({
        order: WORKSPACE_SURFACE_IDS,
        hidden: new Set(["automations", "studio"]),
        activeSurface: "studio",
        studioAvailable: false,
        inboxAvailable: false,
      }),
    ).toEqual(["canvas", "notes", "whiteboards", "kanban", "tasks", "pullRequests", "apps"]);
  });

  it("maps routes to their surface and leaves Settings and threads alone", () => {
    expect(workspaceSurfaceForPathname("/inbox")).toBe("inbox");
    expect(workspaceSurfaceForPathname("/skills")).toBe("apps");
    expect(workspaceSurfaceForPathname("/notes")).toBe("notes");
    expect(workspaceSurfaceForPathname("/whiteboards")).toBe("whiteboards");
    expect(workspaceSurfaceForPathname("/apps")).toBe("apps");
    expect(workspaceSurfaceForPathname("/app-themes")).toBe("apps");
    expect(workspaceSurfaceForPathname("/hub/alpha")).toBe("studio");
    expect(workspaceSurfaceForPathname("/settings")).toBeNull();
    expect(workspaceSurfaceForPathname("/thread-1")).toBeNull();
  });

  it("keeps Tasks and other project-only rows out of Home", () => {
    expect(workspaceSectionForProject(WORKSPACE_SURFACE_IDS, null)).toEqual([
      "inbox",
      "automations",
      "apps",
      "studio",
    ]);
    expect(
      workspaceSectionForProject(WORKSPACE_SURFACE_IDS, ProjectId.makeUnsafe("project-1")),
    ).toEqual(["inbox", "canvas", "notes", "whiteboards", "kanban", "tasks", "pullRequests"]);
  });

  it("restores Kanban's own row beside the Tasks slot and keeps it off Home", () => {
    const rows = withKanbanWorkspaceRow(["inbox", "tasks", "pullRequests", "apps"], new Set());
    expect(rows).toEqual(["inbox", "tasks", "kanban", "pullRequests", "apps"]);
    expect(workspaceSectionForProject(rows, ProjectId.makeUnsafe("project-1"))).toEqual([
      "inbox",
      "tasks",
      "kanban",
      "pullRequests",
    ]);
    expect(workspaceSectionForProject(rows, null)).toEqual(["inbox", "apps"]);
  });

  it("keeps a hidden Kanban row hidden and leaves an existing row where it is", () => {
    expect(withKanbanWorkspaceRow(["inbox", "tasks"], new Set(["kanban"]))).toEqual([
      "inbox",
      "tasks",
    ]);
    expect(withKanbanWorkspaceRow(["inbox", "kanban", "tasks"], new Set())).toEqual([
      "inbox",
      "kanban",
      "tasks",
    ]);
  });
});

describe("buildRailSpacesSections", () => {
  const work = SpaceId.makeUnsafe("space-work");
  const home = SpaceId.makeUnsafe("space-home");
  const spaces = [
    { id: work, name: "Work" },
    { id: home, name: "Home" },
  ] as unknown as Space[];

  it("orders the active space first and keeps empty spaces", () => {
    const sections = buildRailSpacesSections({
      items: [{ id: "a", spaceId: work }],
      spaces,
      activeSpaceId: home,
      spaceIdOf: (item) => item.spaceId,
    });
    expect(sections.map((section) => [section.name, section.items.length])).toEqual([
      ["Home", 0],
      ["Work", 1],
    ]);
  });

  it("falls back to a single no-space section when there is nothing else", () => {
    const sections = buildRailSpacesSections({
      items: [] as { spaceId: SpaceId | null }[],
      spaces: [],
      activeSpaceId: null,
      spaceIdOf: (item) => item.spaceId,
    });
    expect(sections.map((section) => section.name)).toEqual(["No space"]);
  });
});
