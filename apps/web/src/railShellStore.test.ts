import { ProjectId } from "@fhra/contracts";
import { beforeEach, describe, expect, it } from "vitest";

import { useRailShellStore } from "./railShellStore";

const PROJECT_A = ProjectId.makeUnsafe("project-a");
const PROJECT_B = ProjectId.makeUnsafe("project-b");

describe("railShellStore", () => {
  beforeEach(() => {
    useRailShellStore.setState({
      activeItem: "home",
      panelView: "home",
      spacesProjectId: null,
      activeSurface: null,
      reconciledRouteKey: null,
    });
  });

  it("selectPanelItem sets both the active item and the panel view", () => {
    useRailShellStore.getState().selectPanelItem("spaces");
    const state = useRailShellStore.getState();
    expect(state.activeItem).toBe("spaces");
    expect(state.panelView).toBe("spaces");
  });

  it("reconcile clears a drill-in project that no longer exists", () => {
    useRailShellStore.getState().openSpacesProject(PROJECT_A);
    const { reconcile } = useRailShellStore.getState();
    reconcile({ pathname: "/", onStudioSurface: false, projectIds: null, workspaceMode: false });
    expect(useRailShellStore.getState().spacesProjectId).toBe(PROJECT_A);
    reconcile({
      pathname: "/",
      onStudioSurface: false,
      projectIds: new Set([PROJECT_B]),
      workspaceMode: false,
    });
    expect(useRailShellStore.getState().spacesProjectId).toBeNull();
  });

  it("reconciles the Skills route to its rail item", () => {
    const { reconcile } = useRailShellStore.getState();
    reconcile({
      pathname: "/skills",
      onStudioSurface: false,
      projectIds: new Set([PROJECT_A]),
      workspaceMode: false,
    });
    expect(useRailShellStore.getState().activeItem).toBe("skills");
  });

  it("reconcile keeps a clicked panel item until the pathname changes", () => {
    const { reconcile, selectPanelItem } = useRailShellStore.getState();
    const projectIds = new Set([PROJECT_A]);
    reconcile({
      pathname: "/pull-requests",
      onStudioSurface: false,
      projectIds: null,
      workspaceMode: false,
    });
    expect(useRailShellStore.getState().activeItem).toBe("pullRequests");
    selectPanelItem("spaces");
    reconcile({
      pathname: "/pull-requests",
      onStudioSurface: false,
      projectIds,
      workspaceMode: false,
    });
    expect(useRailShellStore.getState().activeItem).toBe("spaces");
    reconcile({ pathname: "/kanban", onStudioSurface: false, projectIds, workspaceMode: false });
    expect(useRailShellStore.getState().activeItem).toBe("kanban");
  });

  it("workspace mode keeps the rail on a panel item and derives the surface from the route", () => {
    const { reconcile, selectPanelItem } = useRailShellStore.getState();
    selectPanelItem("spaces");
    reconcile({
      pathname: "/skills",
      onStudioSurface: false,
      projectIds: new Set([PROJECT_A]),
      workspaceMode: true,
    });
    const state = useRailShellStore.getState();
    expect(state.activeItem).toBe("spaces");
    expect(state.activeSurface).toBe("skills");
    reconcile({
      pathname: "/",
      onStudioSurface: false,
      projectIds: new Set([PROJECT_A]),
      workspaceMode: true,
    });
    expect(useRailShellStore.getState().activeSurface).toBeNull();
  });

  it("workspace mode maps the Hubs surface onto the studio id", () => {
    useRailShellStore.getState().reconcile({
      pathname: "/group-chat/abc",
      onStudioSurface: true,
      projectIds: null,
      workspaceMode: true,
    });
    expect(useRailShellStore.getState().activeSurface).toBe("studio");
  });

  it("legacy mode clears the workspace surface", () => {
    useRailShellStore.setState({ activeSurface: "inbox" });
    useRailShellStore.getState().reconcile({
      pathname: "/inbox",
      onStudioSurface: false,
      projectIds: null,
      workspaceMode: false,
    });
    expect(useRailShellStore.getState().activeSurface).toBeNull();
  });
});
