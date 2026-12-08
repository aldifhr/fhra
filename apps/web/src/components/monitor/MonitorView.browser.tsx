// FILE: MonitorView.browser.tsx
// Purpose: Browser regressions for the Monitor board: liveness ordering, subagent
//          folding, needs-you keyboard navigation, stale/unavailable headers, the
//          empty state, and the tool report.
// Layer: Monitor UI test

import "../../index.css";

import {
  ProjectId,
  SpaceId,
  ThreadId,
  type OrchestrationGetToolReportResult,
  type OrchestrationThreadLivenessRow,
} from "@fhra/contracts";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { page, userEvent } from "vitest/browser";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";

import type { Project, SidebarThreadSummary } from "~/types";
import { useStore } from "~/store";

const FIXED_NOW = Date.parse("2026-12-06T12:00:00.000Z");

const fixture = vi.hoisted(() => ({
  navigate: vi.fn(),
  search: {} as { projectId?: string },
  activity: vi.fn(),
  liveness: vi.fn(),
  report: null as OrchestrationGetToolReportResult | null,
}));

vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  useNavigate: () => fixture.navigate,
  useSearch: () => fixture.search,
}));
vi.mock("~/appSettings", () => ({
  useAppSettings: () => ({ settings: { showAutomationRunThreads: false } }),
}));
vi.mock("~/hooks/useActivityThreads", () => ({ useActivityThreads: fixture.activity }));
vi.mock("~/hooks/useThreadLiveness", () => ({
  useThreadLiveness: () => new Map(),
  useThreadLivenessState: fixture.liveness,
}));
vi.mock("~/hooks/useNowMs", () => ({
  useNowMs: () => Date.parse("2026-12-06T12:00:00.000Z"),
}));
vi.mock("~/lib/serverReactQuery", async (importOriginal) => ({
  ...(await importOriginal<typeof import("~/lib/serverReactQuery")>()),
  serverToolReportQueryOptions: (window: unknown) => ({
    queryKey: ["monitor-tool-report", window],
    queryFn: async () => fixture.report,
  }),
}));
vi.mock("../RouteInsetSurface", () => ({
  RouteInsetSurface: ({ children }: { children: import("react").ReactNode }) => (
    <div>{children}</div>
  ),
}));
vi.mock("../RouteSurface", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../RouteSurface")>()),
  RouteSurfaceHeader: () => null,
}));

import MonitorView from "./MonitorView";

const PROJECT_ID = ProjectId.makeUnsafe("monitor-project");
const SPACE_ID = SpaceId.makeUnsafe("monitor-space");

const project = {
  id: PROJECT_ID,
  kind: "local",
  name: "Fhra",
  remoteName: "fhra",
  folderName: "fhra",
  localName: null,
  cwd: "/tmp/fhra",
  defaultModelSelection: null,
  expanded: true,
  spaceId: SPACE_ID,
  scripts: [],
} as unknown as Project;

function makeThread(
  id: string,
  overrides: Partial<SidebarThreadSummary> = {},
): SidebarThreadSummary {
  return {
    id: ThreadId.makeUnsafe(id),
    projectId: PROJECT_ID,
    title: id,
    modelSelection: { provider: "codex", model: "gpt-5" },
    interactionMode: "default",
    branch: null,
    worktreePath: null,
    session: null,
    createdAt: "2026-12-06T08:00:00.000Z",
    updatedAt: "2026-12-06T08:00:00.000Z",
    latestTurn: null,
    latestUserMessageAt: null,
    latestHumanMessageAt: null,
    hasPendingApprovals: false,
    hasPendingUserInput: false,
    hasActionableProposedPlan: false,
    hasLiveTailWork: false,
    pendingBackgroundWorkCount: 0,
    ...overrides,
  };
}

function runningThread(
  id: string,
  overrides: Partial<SidebarThreadSummary> = {},
): SidebarThreadSummary {
  return makeThread(id, {
    session: {
      provider: "codex",
      status: "running",
      orchestrationStatus: "running",
      createdAt: "2026-12-06T08:00:00.000Z",
      updatedAt: "2026-12-06T11:59:00.000Z",
    },
    ...overrides,
  });
}

function livenessRow(
  id: string,
  overrides: Partial<OrchestrationThreadLivenessRow> = {},
): OrchestrationThreadLivenessRow {
  return {
    threadId: ThreadId.makeUnsafe(id),
    sessionStatus: "running",
    lastActivityAt: "2026-12-06T11:59:00.000Z",
    lastProgressAt: "2026-12-06T11:59:00.000Z",
    activeToolStartedAt: null,
    activeToolCount: 0,
    pendingApprovalCount: 0,
    pendingUserInputCount: 0,
    runningChildCount: 0,
    contextActivities: [],
    latestActivity: null,
    ...overrides,
  };
}

function livenessState(overrides: {
  rows?: ReadonlyMap<ThreadId, OrchestrationThreadLivenessRow>;
  isError?: boolean;
  failureCount?: number;
  isFetching?: boolean;
  dataUpdatedAt?: number;
}) {
  return {
    rows: overrides.rows ?? new Map(),
    isError: overrides.isError ?? false,
    failureCount: overrides.failureCount ?? 0,
    isFetching: overrides.isFetching ?? false,
    dataUpdatedAt: overrides.dataUpdatedAt ?? FIXED_NOW,
  };
}

async function renderMonitor() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = await render(
    <QueryClientProvider client={client}>
      <MonitorView />
    </QueryClientProvider>,
  );
  return { client, view };
}

beforeEach(async () => {
  await page.viewport(1280, 800);
  useStore.setState(useStore.getInitialState(), true);
  useStore.setState({ projects: [project], threadsHydrated: true });
  window.sessionStorage.clear();
  fixture.navigate.mockReset();
  fixture.search = {};
  fixture.activity.mockReset();
  fixture.activity.mockReturnValue({ activityNonGroupThreads: [] });
  fixture.liveness.mockReset();
  fixture.liveness.mockReturnValue(livenessState({}));
  fixture.report = null;
});

describe("MonitorView", () => {
  it("orders by liveness and folds older subagents under their root", async () => {
    const waiting = makeThread("waiting", { hasPendingApprovals: true });
    const working = runningThread("working");
    const idle = makeThread("idle");
    const parent = runningThread("parent");
    const children = Array.from({ length: 5 }, (_, index) =>
      makeThread(`child-${index}`, {
        parentThreadId: parent.id,
        updatedAt: "2026-12-06T07:00:00.000Z",
      }),
    );
    fixture.activity.mockReturnValue({
      activityNonGroupThreads: [idle, working, waiting, parent, ...children],
    });
    fixture.liveness.mockReturnValue(
      livenessState({
        rows: new Map([
          [waiting.id, livenessRow("waiting", { pendingApprovalCount: 1 })],
          [working.id, livenessRow("working")],
          [parent.id, livenessRow("parent")],
        ]),
      }),
    );

    const { view, client } = await renderMonitor();
    try {
      await expect.element(view.getByText("waiting", { exact: true })).toBeVisible();
      await expect.element(view.getByText("5 earlier")).toBeVisible();
      await expect.element(view.getByText("idle", { exact: true })).not.toBeInTheDocument();

      const headings = page.getByRole("heading").elements();
      expect(headings.map((heading) => heading.textContent)).toContain("Monitor");

      // `n` selects the waiting agent and Enter opens it.
      await userEvent.keyboard("n");
      await userEvent.keyboard("{Enter}");
      expect(fixture.navigate).toHaveBeenCalledWith({
        to: "/chat/$chatId",
        params: { chatId: waiting.id },
      });
    } finally {
      await view.unmount();
      client.clear();
    }
  });

  it("shows a stale then unavailable liveness header", async () => {
    fixture.liveness.mockReturnValue(
      livenessState({ isError: true, failureCount: 1, dataUpdatedAt: FIXED_NOW - 30_000 }),
    );
    const stale = await renderMonitor();
    try {
      await expect.element(stale.view.getByText("Live data stale 30s")).toBeVisible();
    } finally {
      await stale.view.unmount();
      stale.client.clear();
    }

    fixture.liveness.mockReturnValue(
      livenessState({ isError: true, failureCount: 3, dataUpdatedAt: FIXED_NOW - 30_000 }),
    );
    const unavailable = await renderMonitor();
    try {
      await expect.element(unavailable.view.getByText("Live data unavailable")).toBeVisible();
    } finally {
      await unavailable.view.unmount();
      unavailable.client.clear();
    }
  });

  it("offers All from the empty Active state", async () => {
    const idle = makeThread("idle");
    fixture.activity.mockReturnValue({ activityNonGroupThreads: [idle] });

    const { view, client } = await renderMonitor();
    try {
      await expect
        .element(view.getByText("Nothing is running. Idle threads are under All."))
        .toBeVisible();
      await view.getByRole("button", { name: "Show all threads" }).click();
      await expect.element(view.getByText("idle", { exact: true })).toBeVisible();
    } finally {
      await view.unmount();
      client.clear();
    }
  });

  it("keeps the row readable at a narrow viewport", async () => {
    const thread = runningThread("narrow");
    fixture.activity.mockReturnValue({ activityNonGroupThreads: [thread] });
    fixture.liveness.mockReturnValue(
      livenessState({ rows: new Map([[thread.id, livenessRow("narrow")]]) }),
    );

    await page.viewport(390, 800);
    const { view, client } = await renderMonitor();
    try {
      await expect.element(view.getByText("narrow", { exact: true })).toBeVisible();
      await expect.element(view.getByText("Running")).toBeVisible();
    } finally {
      await view.unmount();
      client.clear();
      await page.viewport(1280, 800);
    }
  });

  it("renders the 24h tool report", async () => {
    const thread = runningThread("reported");
    fixture.activity.mockReturnValue({ activityNonGroupThreads: [thread] });
    fixture.liveness.mockReturnValue(
      livenessState({ rows: new Map([[thread.id, livenessRow("reported")]]) }),
    );
    fixture.report = {
      generatedAt: "2026-12-06T12:00:00.000Z",
      from: "2026-12-05T12:00:00.000Z",
      to: "2026-12-06T12:00:00.000Z",
      totals: { calls: 42, failed: 3, declined: 1 },
      tools: [
        {
          itemType: "command_execution",
          calls: 30,
          failed: 2,
          lastUsedAt: "2026-12-06T11:00:00.000Z",
        },
      ],
      failures: [
        {
          threadId: thread.id,
          activityId: "failure-1",
          itemType: "command_execution",
          status: "failed",
          createdAt: "2026-12-06T10:00:00.000Z",
        },
      ],
    };

    const { view, client } = await renderMonitor();
    try {
      await expect.element(view.getByText("Tools")).toBeVisible();
      await expect.element(view.getByText("Last 24 hours")).toBeVisible();
      await expect.element(view.getByText("42")).toBeVisible();
      await expect.element(view.getByText("Commands").first()).toBeVisible();
      await expect.element(view.getByText("Recent failures")).toBeVisible();
      await view.getByRole("button", { name: /Failed Commands reported/ }).click();
      expect(fixture.navigate).toHaveBeenCalledWith({
        to: "/chat/$chatId",
        params: { chatId: thread.id },
      });
    } finally {
      await view.unmount();
      client.clear();
    }
  });
});
