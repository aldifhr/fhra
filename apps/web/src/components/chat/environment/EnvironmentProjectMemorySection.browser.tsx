// FILE: EnvironmentProjectMemorySection.browser.tsx
// Purpose: Browser-level tests for the read-only project memory section.
// Layer: Vitest browser tests

import "../../../index.css";

import { MessageId, ProjectId, ThreadId, TurnId } from "@fhra/contracts";
import { page } from "vitest/browser";
import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";

import { EnvironmentProjectMemorySection } from "./EnvironmentProjectMemorySection";

const harness = vi.hoisted(() => ({ list: vi.fn() }));

vi.mock("~/nativeApi", () => ({
  readNativeApi: () => ({ projectMemory: { list: harness.list } }),
}));

const entry = {
  threadId: ThreadId.makeUnsafe("memory-thread"),
  turnId: TurnId.makeUnsafe("memory-turn"),
  assistantMessageId: MessageId.makeUnsafe("memory-message"),
  title: "Retry budget",
  text: "Added a bounded retry budget to the uploader and covered it with tests.",
  // Noon UTC keeps the rendered calendar date stable across test timezones.
  createdAt: "2026-01-02T12:00:00.000Z",
};

describe("EnvironmentProjectMemorySection", () => {
  afterEach(() => {
    document.body.innerHTML = "";
    harness.list.mockReset();
  });

  it("lists the newest project notes with their thread and recency", async () => {
    harness.list.mockResolvedValue({ entries: [entry] });
    await render(
      <EnvironmentProjectMemorySection
        projectId={ProjectId.makeUnsafe("memory-project")}
        enabled
      />,
    );

    await expect.element(page.getByText("Project memory")).toBeVisible();
    await expect.element(page.getByText("Retry budget", { exact: true })).toBeVisible();
    await expect.element(page.getByText(entry.text)).toBeVisible();
    // The row shows a readable date, not a raw ISO string.
    await expect.element(page.getByText("Jan 2, 2026")).toBeVisible();
    expect(harness.list).toHaveBeenCalledWith({
      projectId: ProjectId.makeUnsafe("memory-project"),
    });
  });

  it("stays hidden when the project has no notes or the panel is closed", async () => {
    harness.list.mockResolvedValue({ entries: [] });
    const screen = await render(
      <EnvironmentProjectMemorySection
        projectId={ProjectId.makeUnsafe("memory-project")}
        enabled
      />,
    );
    await vi.waitFor(() => expect(harness.list).toHaveBeenCalledTimes(1));
    expect(page.getByText("Project memory").query()).toBeNull();

    harness.list.mockClear();
    await screen.rerender(
      <EnvironmentProjectMemorySection
        projectId={ProjectId.makeUnsafe("memory-project")}
        enabled={false}
      />,
    );
    expect(harness.list).not.toHaveBeenCalled();
  });

  it("reports a failed read instead of rendering stale notes", async () => {
    harness.list.mockRejectedValue(new Error("read failed"));
    await render(
      <EnvironmentProjectMemorySection
        projectId={ProjectId.makeUnsafe("memory-project")}
        enabled
      />,
    );

    await expect.element(page.getByText("Could not load project memory.")).toBeVisible();
    expect(page.getByText(entry.text).query()).toBeNull();
  });
});
