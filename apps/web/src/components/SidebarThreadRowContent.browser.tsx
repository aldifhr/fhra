// FILE: SidebarThreadRowContent.browser.tsx
// Purpose: Characterizes the shared Sidebar thread-row identity and status presentation.
// Layer: Browser UI test

import "../index.css";

import { ProjectId, ThreadId } from "@fhra/contracts";
import { afterEach, describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";

import { DEFAULT_INTERACTION_MODE, type SidebarThreadSummary } from "../types";
import { SidebarThreadRowContent } from "./SidebarThreadRowContent";

function makeThread(overrides: Partial<SidebarThreadSummary> = {}): SidebarThreadSummary {
  return {
    id: ThreadId.makeUnsafe("thread-row-content"),
    projectId: ProjectId.makeUnsafe("project-row-content"),
    title: "Shared thread row",
    modelSelection: { provider: "codex", model: "gpt-5.4" },
    interactionMode: DEFAULT_INTERACTION_MODE,
    branch: null,
    worktreePath: null,
    session: null,
    createdAt: "2026-07-19T12:00:00.000Z",
    latestTurn: null,
    latestUserMessageAt: null,
    hasPendingApprovals: false,
    hasPendingUserInput: false,
    hasActionableProposedPlan: false,
    hasLiveTailWork: false,
    pendingBackgroundWorkCount: 0,
    ...overrides,
  };
}

describe("SidebarThreadRowContent", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("preserves the pinned title, pending state, terminal count, and suffix", async () => {
    const thread = makeThread();
    const screen = await render(
      <SidebarThreadRowContent
        thread={thread}
        terminalEntryPoint={false}
        terminalStatus={null}
        terminalCount={2}
        isActive
        variant="pinned"
        pendingStatusColorClass="text-amber-600"
        suffix={<span>Project Alpha</span>}
      />,
    );

    await expect
      .element(screen.getByTestId(`thread-title-${thread.id}`))
      .toHaveTextContent("Shared thread row");
    await expect.element(screen.getByLabelText("Pending approval")).toHaveTextContent("Pending");
    await expect.element(screen.getByLabelText("2 terminals open")).toBeVisible();
    await expect.element(screen.getByText("Project Alpha")).toBeVisible();
  });

  it("shows the provider glyph when no terminal signal owns the leading slot", async () => {
    const screen = await render(
      <SidebarThreadRowContent
        thread={makeThread()}
        terminalEntryPoint={false}
        terminalStatus={null}
        terminalCount={0}
        isActive={false}
        variant="standard"
      />,
    );

    await expect
      .element(
        screen.container.querySelector<SVGElement>('[data-slot="thread-provider-icon"] svg')!,
      )
      .toBeVisible();
  });

  it("keeps the terminal glyph ahead of the provider glyph for terminal entry points", async () => {
    const screen = await render(
      <SidebarThreadRowContent
        thread={makeThread()}
        terminalEntryPoint
        terminalStatus={null}
        terminalCount={0}
        isActive={false}
        variant="standard"
      />,
    );

    expect(screen.container.querySelector('[data-slot="thread-provider-icon"]')).toBeNull();
  });

  it("render each thread's own provider glyph instead of one shared default", async () => {
    const screen = await render(
      <>
        <SidebarThreadRowContent
          thread={makeThread()}
          terminalEntryPoint={false}
          terminalStatus={null}
          terminalCount={0}
          isActive={false}
          variant="standard"
        />
        <SidebarThreadRowContent
          thread={makeThread({
            id: ThreadId.makeUnsafe("thread-row-custom-endpoint"),
            modelSelection: { provider: "customEndpoint", model: "endpoint-model" },
          })}
          terminalEntryPoint={false}
          terminalStatus={null}
          terminalCount={0}
          isActive={false}
          variant="standard"
        />
      </>,
    );

    const glyphs = Array.from(
      screen.container.querySelectorAll<SVGElement>('[data-slot="thread-provider-icon"] svg'),
    );
    expect(glyphs).toHaveLength(2);
    expect(glyphs[0]!.innerHTML).not.toBe(glyphs[1]!.innerHTML);
  });
});
