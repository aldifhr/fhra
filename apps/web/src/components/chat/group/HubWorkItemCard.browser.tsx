import "../../../index.css";

import { ThreadId, type HubWorkItem, type NativeApi } from "@fhra/contracts";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-react";

import { useStore } from "../../../store";
import { makeState, makeThread } from "../../../storeTestFixtures";
import { HubWorkItemCard } from "./HubWorkItemCard";

const workerId = ThreadId.makeUnsafe("hub-designer");
const visualId = "vis_00000000000000000000000000000001";

const visual = {
  visualId,
  format: "components" as const,
  title: "Landing page options",
  height: 320,
  byteLength: 10,
  sha256: "a".repeat(64),
};

const item: HubWorkItem = {
  id: "hub-work-design",
  sourceThreadId: ThreadId.makeUnsafe("hub-coordinator"),
  sourceMessageId: null,
  title: "Landing page layout",
  workerThreadId: workerId,
  state: "waiting",
  queueReason: null,
  resultSummary: "Recommended: split hero",
  progress: null,
  revision: 2,
  createdAt: "2026-12-05T00:00:00.000Z",
  updatedAt: "2026-12-05T00:00:00.000Z",
  roleId: "designer",
  roleLabel: "Designer",
  visuals: [visual],
};

const harness = vi.hoisted(() => ({
  getInlineVisual: vi.fn(),
  dispatchCommand: vi.fn(),
}));

beforeEach(() => {
  harness.getInlineVisual.mockReset();
  harness.getInlineVisual.mockResolvedValue({
    visualId,
    html: JSON.stringify({
      blocks: [
        {
          type: "choices",
          prompt: "Pick a layout",
          options: [{ label: "Split hero", message: "Use the split hero" }],
        },
      ],
    }),
  });
  harness.dispatchCommand.mockReset();
  harness.dispatchCommand.mockResolvedValue(undefined);
  vi.stubGlobal("nativeApi", {
    orchestration: {
      getInlineVisual: harness.getInlineVisual,
      dispatchCommand: harness.dispatchCommand,
    },
  } as unknown as NativeApi);
  useStore.setState(makeState(makeThread({ id: workerId, title: "Designer" })));
});

afterEach(() => {
  useStore.setState(useStore.getInitialState(), true);
  vi.unstubAllGlobals();
});

describe("HubWorkItemCard visuals", () => {
  it("shows a worker's published options and sends a selection to that worker", async () => {
    const client = new QueryClient();
    const screen = await render(
      <QueryClientProvider client={client}>
        <HubWorkItemCard item={item} />
      </QueryClientProvider>,
    );
    try {
      await expect.element(page.getByText("Designer", { exact: true })).toBeInTheDocument();
      await expect.element(page.getByText("Pick a layout")).toBeInTheDocument();
      expect(harness.getInlineVisual).toHaveBeenCalledWith({ threadId: workerId, visualId });
      await page.getByRole("button", { name: /Split hero/ }).click();
      expect(harness.dispatchCommand).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "thread.turn.start",
          threadId: workerId,
          message: expect.objectContaining({ text: "Use the split hero" }),
        }),
      );
    } finally {
      await screen.unmount();
      client.clear();
    }
  });
});
