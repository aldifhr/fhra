// FILE: MonitorView.tsx
// Purpose: Full-width Monitor board: live liveness for every running agent and
//          subagent, context pressure, needs-you navigation, and a bounded
//          tool/failure report. Presentation only; recovery stays in workerHealth.
// Layer: Monitor route surface
// Exports: MonitorView (default)

import type { OrchestrationThreadLivenessRow, ProjectId, ThreadId } from "@fhra/contracts";
import { StatTileGrid } from "@fhra/profile-ui/sections";
import { useQuery } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { useAppSettings } from "~/appSettings";
import { FilterPillGroup } from "~/components/FilterPillGroup";
import { ProviderIcon } from "~/components/ProviderIcon";
import { RouteInsetSurface } from "~/components/RouteInsetSurface";
import { RouteSurfaceHeader } from "~/components/RouteSurface";
import { ThreadRunningSpinner } from "~/components/ThreadRunningSpinner";
import { ComposerPickerMenuPopup } from "~/components/chat/ComposerPickerMenuPopup";
import { resolveThreadStatusPill } from "~/components/Sidebar.logic";
import { DisclosureChevron } from "~/components/ui/DisclosureChevron";
import { Menu, MenuGroup, MenuRadioGroup, MenuRadioItem, MenuTrigger } from "~/components/ui/menu";
import { useActivityThreads } from "~/hooks/useActivityThreads";
import { useNowMs } from "~/hooks/useNowMs";
import { useThreadLivenessState } from "~/hooks/useThreadLiveness";
import { deriveLatestContextWindowState } from "~/lib/contextWindow";
import { isThreadLivenessPollCandidate } from "~/lib/threadLiveness";
import { cn } from "~/lib/utils";
import { useStore } from "~/store";
import type { SidebarThreadSummary } from "~/types";

import {
  buildMonitorTiles,
  deriveThreadLiveness,
  filterMonitorThreads,
  foldMonitorChildren,
  isWaitingThread,
  orderMonitorRows,
  readMonitorScope,
  resolveMonitorLiveness,
  type MonitorScope,
  writeMonitorScope,
} from "./monitorView.logic";
import { MonitorToolReport } from "./MonitorToolReport";

const MONITOR_TICK_MS = 15_000;

interface MonitorRow {
  readonly thread: SidebarThreadSummary;
  readonly depth: number;
  readonly orphanSubagent: boolean;
}

interface FoldRowEntry {
  readonly kind: "fold";
  readonly rootId: ThreadId;
  readonly count: number;
  readonly failedCount: number;
  readonly expanded: boolean;
}

type MonitorEntry = { readonly kind: "thread"; readonly row: MonitorRow } | FoldRowEntry;

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

function formatPeakContext(value: number | null): string | null {
  return value === null ? null : `${Math.round(value)}%`;
}

function contextToneClass(percent: number | null): string {
  if (percent === null) return "text-[var(--color-text-foreground-tertiary)]";
  if (percent >= 90) return "text-red-600 dark:text-red-400";
  if (percent >= 75) return "text-amber-600 dark:text-amber-400";
  return "text-muted-foreground";
}

function livenessToneClass(state: string | undefined): string {
  switch (state) {
    case "waiting":
      return "text-amber-600 dark:text-amber-300/90";
    case "stalled":
    case "slow-tool":
      return "text-amber-600 dark:text-amber-400";
    case "quiet":
    case "delegating":
      return "text-[var(--color-text-foreground-tertiary)]";
    default:
      return "text-muted-foreground";
  }
}

function threadStatusLabel(
  thread: SidebarThreadSummary,
  hasPendingApprovals: boolean,
  hasPendingUserInput: boolean,
): { label: string; className: string; pulse: boolean } | null {
  const pill = resolveThreadStatusPill({
    thread,
    hasPendingApprovals,
    hasPendingUserInput,
  });
  return pill ? { label: pill.label, className: pill.colorClass, pulse: pill.pulse } : null;
}

export default function MonitorView() {
  const navigate = useNavigate();
  const { settings } = useAppSettings();
  const search = useSearch({ strict: false }) as { projectId?: ProjectId };
  const scopedProjectId = search.projectId ?? null;
  const projects = useStore((store) => store.projects);
  const threadsHydrated = useStore((store) => store.threadsHydrated);
  const { activityNonGroupThreads } = useActivityThreads({
    hideAutomationRunThreads: !settings.showAutomationRunThreads,
  });
  const [scope, setScope] = useState<MonitorScope>(readMonitorScope);
  const [expandedFolds, setExpandedFolds] = useState<ReadonlySet<ThreadId>>(new Set());
  const [selectedId, setSelectedId] = useState<ThreadId | null>(null);
  const nowMs = useNowMs(true, MONITOR_TICK_MS);

  const projectById = useMemo(
    () => new Map(projects.map((project) => [project.id, project] as const)),
    [projects],
  );
  const threadById = useMemo(
    () => new Map(activityNonGroupThreads.map((thread) => [thread.id, thread] as const)),
    [activityNonGroupThreads],
  );

  const scopedThreads = useMemo(
    () =>
      scopedProjectId === null
        ? activityNonGroupThreads
        : activityNonGroupThreads.filter((thread) => thread.projectId === scopedProjectId),
    [activityNonGroupThreads, scopedProjectId],
  );

  const pollIds = useMemo(
    () =>
      scopedThreads
        .filter((thread) => isThreadLivenessPollCandidate(thread))
        .map((thread) => thread.id),
    [scopedThreads],
  );
  const livenessState = useThreadLivenessState(pollIds, pollIds.length > 0);

  const livenessById = useMemo(() => {
    const map = new Map<ThreadId, ReturnType<typeof deriveThreadLiveness>>();
    for (const thread of scopedThreads) {
      map.set(thread.id, deriveThreadLiveness(thread, livenessState.rows.get(thread.id), nowMs));
    }
    return map;
  }, [livenessState.rows, nowMs, scopedThreads]);

  const contextPercentById = useMemo(() => {
    const map = new Map<ThreadId, number>();
    for (const [threadId, row] of livenessState.rows) {
      const percent = readContextPercent(row);
      if (percent !== null) map.set(threadId, percent);
    }
    return map;
  }, [livenessState.rows]);

  const filteredThreads = useMemo(
    () => filterMonitorThreads({ threads: scopedThreads, scope, livenessById }),
    [livenessById, scope, scopedThreads],
  );
  const orderedRoots = useMemo(() => {
    const ordered = orderMonitorRows(filteredThreads, livenessById);
    const present = new Set(ordered.map((thread) => thread.id));
    return ordered.filter(
      (thread) => !thread.parentThreadId || !present.has(thread.parentThreadId),
    );
  }, [filteredThreads, livenessById]);
  const childrenByRoot = useMemo(() => {
    const present = new Set(filteredThreads.map((thread) => thread.id));
    const map = new Map<ThreadId, SidebarThreadSummary[]>();
    for (const thread of orderMonitorRows(filteredThreads, livenessById)) {
      const parentId = thread.parentThreadId ?? null;
      if (parentId === null || !present.has(parentId)) continue;
      const siblings = map.get(parentId);
      if (siblings) siblings.push(thread);
      else map.set(parentId, [thread]);
    }
    return map;
  }, [filteredThreads, livenessById]);

  const tiles = useMemo(
    () =>
      buildMonitorTiles({
        threads: scopedThreads,
        livenessById,
        contextPercentById,
      }),
    [contextPercentById, livenessById, scopedThreads],
  );

  const entries = useMemo(() => {
    const rows: MonitorEntry[] = [];
    for (const root of orderedRoots) {
      rows.push({ kind: "thread", row: { thread: root, depth: 0, orphanSubagent: false } });
      const children = childrenByRoot.get(root.id) ?? [];
      if (children.length === 0) continue;
      const fold = foldMonitorChildren({ children, livenessById, nowMs });
      const expanded = expandedFolds.has(root.id);
      for (const child of fold.visible) {
        rows.push({
          kind: "thread",
          row: { thread: child, depth: 1, orphanSubagent: false },
        });
      }
      if (fold.folded.length > 0) {
        rows.push({
          kind: "fold",
          rootId: root.id,
          count: fold.folded.length,
          failedCount: fold.foldedFailedCount,
          expanded,
        });
        if (expanded) {
          for (const child of fold.folded) {
            rows.push({
              kind: "thread",
              row: { thread: child, depth: 1, orphanSubagent: false },
            });
          }
        }
      }
    }
    // A child whose parent is outside the scope renders as a root with a label.
    for (const root of orderedRoots) {
      if (!root.parentThreadId) continue;
      const row = rows.find((entry) => entry.kind === "thread" && entry.row.thread.id === root.id);
      if (row && row.kind === "thread") {
        rows[rows.indexOf(row)] = {
          kind: "thread",
          row: { thread: root, depth: 0, orphanSubagent: true },
        };
      }
    }
    return rows;
  }, [childrenByRoot, expandedFolds, livenessById, nowMs, orderedRoots]);

  const selectableRows = useMemo(
    () => entries.flatMap((entry) => (entry.kind === "thread" ? [entry.row] : [])),
    [entries],
  );
  const waitingRows = useMemo(
    () => selectableRows.filter((row) => isWaitingThread(row.thread)),
    [selectableRows],
  );
  const waitingCount = waitingRows.length;

  const announcementRef = useRef(waitingCount);
  const [announcement, setAnnouncement] = useState("");
  useEffect(() => {
    if (announcementRef.current === waitingCount) return;
    announcementRef.current = waitingCount;
    setAnnouncement(
      waitingCount === 0
        ? "No agent is waiting on you"
        : `${waitingCount} ${waitingCount === 1 ? "agent needs" : "agents need"} you`,
    );
  }, [waitingCount]);

  const openThread = (threadId: ThreadId) => {
    void navigate({ to: "/chat/$chatId", params: { chatId: threadId } });
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (isEditableTarget(event.target)) return;
      const index =
        selectedId === null ? -1 : selectableRows.findIndex((row) => row.thread.id === selectedId);
      if (event.key === "n") {
        if (waitingRows.length === 0) return;
        event.preventDefault();
        const currentWaiting = waitingRows.findIndex((row) => row.thread.id === selectedId);
        const next = waitingRows[(currentWaiting + 1) % waitingRows.length];
        if (next) setSelectedId(next.thread.id);
        return;
      }
      if (event.key === "j" || event.key === "k") {
        if (selectableRows.length === 0) return;
        event.preventDefault();
        const delta = event.key === "j" ? 1 : -1;
        const base = index < 0 ? (delta > 0 ? -1 : 0) : index;
        const nextIndex = (base + delta + selectableRows.length) % selectableRows.length;
        const next = selectableRows[nextIndex];
        if (next) setSelectedId(next.thread.id);
        return;
      }
      if (event.key === "Enter" && selectedId !== null) {
        event.preventDefault();
        openThread(selectedId);
        return;
      }
      if (event.key === "Escape") {
        setSelectedId(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  useEffect(() => {
    setExpandedFolds((current) => {
      let changed = false;
      const next = new Set<ThreadId>();
      for (const id of current) {
        if (childrenByRoot.has(id)) next.add(id);
        else changed = true;
      }
      return changed ? next : current;
    });
  }, [childrenByRoot]);

  const scopes: ReadonlyArray<{ value: MonitorScope; label: string }> = [
    { value: "active", label: "Active" },
    { value: "waiting", label: "Waiting" },
    { value: "all", label: "All" },
  ];
  const staleSeconds =
    livenessState.isError && livenessState.dataUpdatedAt > 0
      ? Math.max(0, Math.round((nowMs - livenessState.dataUpdatedAt) / 1_000))
      : null;
  const livenessUnavailable = livenessState.failureCount >= 3 && livenessState.isError;

  return (
    <RouteInsetSurface>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <RouteSurfaceHeader divider={false} className="shrink-0" rowClassName="sm:gap-2">
          <span className="text-ui font-medium text-foreground">Monitor</span>
          <div className="ms-auto flex items-center gap-2">
            <ScopeMenu
              scopedProjectId={scopedProjectId}
              projectById={projectById}
              onChangeProject={(projectId) =>
                void navigate({
                  to: "/monitor",
                  search: projectId === null ? {} : { projectId },
                })
              }
            />
          </div>
        </RouteSurfaceHeader>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-5 p-5 sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex min-w-0 flex-col gap-1">
                <h1 className="text-2xl font-medium tracking-tight text-foreground">Monitor</h1>
                <p className="text-ui text-muted-foreground">
                  {livenessUnavailable
                    ? "Live data unavailable"
                    : staleSeconds !== null
                      ? `Live data stale ${staleSeconds}s`
                      : "Live agent state across the workspace"}
                </p>
              </div>
              <FilterPillGroup
                value={scope}
                options={scopes}
                ariaLabel="Monitor scope"
                onChange={(next) => {
                  setScope(next);
                  writeMonitorScope(next);
                  setSelectedId(null);
                }}
              />
            </div>

            <section className="overflow-hidden rounded-lg bg-muted">
              <StatTileGrid
                tiles={[
                  { label: "Active", value: String(tiles.active) },
                  { label: "Waiting on you", value: String(tiles.waiting) },
                  { label: "Quiet / stalled", value: String(tiles.quietOrStalled) },
                  {
                    label: "Peak context",
                    value: formatPeakContext(tiles.peakContextPercent),
                    ...(tiles.peakContextPercent === null
                      ? { detail: "No live context data" }
                      : {}),
                  },
                ]}
              />
            </section>

            <div aria-live="polite" className="sr-only">
              {announcement}
            </div>

            <section className="overflow-hidden rounded-lg bg-muted">
              {!threadsHydrated ? (
                <MonitorEmpty message="Loading threads…" />
              ) : entries.length === 0 ? (
                <MonitorEmpty
                  message={
                    scope === "waiting"
                      ? "No agent is waiting on you."
                      : scopedProjectId !== null
                        ? "Nothing is running in this project."
                        : "Nothing is running. Idle threads are under All."
                  }
                  action={
                    scope === "active" ? (
                      <button
                        type="button"
                        className="text-ui font-medium text-foreground underline-offset-4 hover:underline"
                        onClick={() => {
                          setScope("all");
                          writeMonitorScope("all");
                        }}
                      >
                        Show all threads
                      </button>
                    ) : null
                  }
                />
              ) : (
                <div className="flex flex-col">
                  <div className="hidden gap-3 border-b border-[color:var(--color-border-light)] px-4 py-2 text-ui-sm text-[var(--color-text-foreground-tertiary)] md:grid md:grid-cols-[minmax(0,2.2fr)_minmax(0,1.4fr)_5rem_6rem]">
                    <span>Agent</span>
                    <span>Now</span>
                    <span className="text-right">Context</span>
                    <span className="text-right">Live</span>
                  </div>
                  {entries.map((entry) =>
                    entry.kind === "fold" ? (
                      <FoldRow
                        key={`fold:${entry.rootId}`}
                        entry={entry}
                        onToggle={() =>
                          setExpandedFolds((current) => {
                            const next = new Set(current);
                            if (next.has(entry.rootId)) next.delete(entry.rootId);
                            else next.add(entry.rootId);
                            return next;
                          })
                        }
                      />
                    ) : (
                      <MonitorThreadRow
                        key={entry.row.thread.id}
                        row={entry.row}
                        projectById={projectById}
                        threadById={threadById}
                        livenessRow={livenessState.rows.get(entry.row.thread.id)}
                        liveness={livenessById.get(entry.row.thread.id)}
                        contextPercent={contextPercentById.get(entry.row.thread.id) ?? null}
                        selected={selectedId === entry.row.thread.id}
                        onSelect={() => setSelectedId(entry.row.thread.id)}
                        onOpen={() => openThread(entry.row.thread.id)}
                      />
                    ),
                  )}
                </div>
              )}
            </section>

            <MonitorToolReport
              projectId={scopedProjectId}
              threadById={threadById}
              onOpenThread={openThread}
            />
          </div>
        </div>
      </div>
    </RouteInsetSurface>
  );
}

function readContextPercent(row: OrchestrationThreadLivenessRow): number | null {
  if (row.contextActivities.length === 0) return null;
  const state = deriveLatestContextWindowState(row.contextActivities);
  return state.snapshot?.usedPercentage ?? null;
}

function MonitorEmpty({ message, action }: { message: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-14 text-center">
      <p className="text-ui text-muted-foreground">{message}</p>
      {action}
    </div>
  );
}

function FoldRow({ entry, onToggle }: { entry: FoldRowEntry; onToggle: () => void }) {
  const label = `${entry.count} earlier${entry.failedCount > 0 ? ` · ${entry.failedCount} failed` : ""}`;
  return (
    <button
      type="button"
      className="flex items-center gap-2 border-b border-[color:var(--color-border-light)] px-4 py-2 text-left text-ui-sm text-[var(--color-text-foreground-tertiary)] last:border-b-0 hover:text-foreground"
      aria-expanded={entry.expanded}
      onClick={onToggle}
    >
      <DisclosureChevron open={entry.expanded} />
      <span>{label}</span>
    </button>
  );
}

function MonitorThreadRow(input: {
  row: MonitorRow;
  projectById: ReadonlyMap<ProjectId, { name: string; folderName: string; kind?: string }>;
  threadById: ReadonlyMap<ThreadId, SidebarThreadSummary>;
  livenessRow: OrchestrationThreadLivenessRow | undefined;
  liveness: ReturnType<typeof deriveThreadLiveness> | undefined;
  contextPercent: number | null;
  selected: boolean;
  onSelect: () => void;
  onOpen: () => void;
}) {
  const { thread } = input.row;
  const liveness = input.liveness;
  const label = liveness && liveness.state !== "inactive" ? resolveMonitorLiveness(liveness) : null;
  const status = threadStatusLabel(
    thread,
    input.livenessRow ? input.livenessRow.pendingApprovalCount > 0 : thread.hasPendingApprovals,
    input.livenessRow ? input.livenessRow.pendingUserInputCount > 0 : thread.hasPendingUserInput,
  );
  const project = input.projectById.get(thread.projectId);
  const nowSummary = input.livenessRow?.latestActivity?.summary ?? null;
  const pendingCount =
    (input.livenessRow?.pendingApprovalCount ?? (thread.hasPendingApprovals ? 1 : 0)) +
    (input.livenessRow?.pendingUserInputCount ?? (thread.hasPendingUserInput ? 1 : 0));
  const parentTitle = input.row.orphanSubagent
    ? input.threadById.get(thread.parentThreadId ?? ("" as ThreadId))?.title
    : null;

  return (
    <div
      role="button"
      tabIndex={0}
      aria-current={input.selected}
      className={cn(
        "grid cursor-pointer grid-cols-1 items-center gap-1 border-b border-[color:var(--color-border-light)] px-4 py-2.5 text-left last:border-b-0 md:grid-cols-[minmax(0,2.2fr)_minmax(0,1.4fr)_5rem_6rem] md:gap-3",
        input.selected ? "bg-[var(--color-background-elevated-secondary)]" : "hover:bg-muted/60",
      )}
      style={input.row.depth > 0 ? { paddingLeft: 28 } : undefined}
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => {
        input.onSelect();
        input.onOpen();
      }}
      onFocus={input.onSelect}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          input.onOpen();
        }
      }}
    >
      <div className="flex min-w-0 items-center gap-2">
        {input.row.depth > 0 ? (
          <span
            aria-hidden="true"
            className="ms-1 h-3 w-3 shrink-0 rounded-bl-[3px] border-b border-l border-[color:var(--color-border-light)]"
          />
        ) : null}
        <ProviderIcon
          provider={thread.session?.provider ?? thread.modelSelection.provider}
          className="size-3.5 shrink-0"
        />
        <div className="flex min-w-0 flex-col">
          <span className="truncate text-ui text-foreground">{thread.title}</span>
          <span className="flex min-w-0 items-center gap-1.5 text-ui-xs text-[var(--color-text-foreground-tertiary)]">
            <span className="truncate">
              {project ? project.name || project.folderName : "Fhra"}
            </span>
            {parentTitle ? <span className="truncate">· subagent of {parentTitle}</span> : null}
            {pendingCount > 0 ? (
              <span className="shrink-0 text-amber-600 dark:text-amber-300/90">
                · {pendingCount} waiting
              </span>
            ) : null}
          </span>
        </div>
      </div>

      <div className="min-w-0 truncate text-ui-sm text-muted-foreground">{nowSummary ?? "—"}</div>

      <div
        className={cn("text-right text-ui-sm tabular-nums", contextToneClass(input.contextPercent))}
      >
        {input.contextPercent === null ? "—" : `${Math.round(input.contextPercent)}%`}
      </div>

      <div className="flex items-center justify-end gap-1.5 text-ui-sm">
        {status ? (
          <span className={cn("flex min-w-0 items-center gap-1", status.className)}>
            {status.pulse ? <ThreadRunningSpinner className="size-3" /> : null}
            <span className="truncate">{status.label}</span>
          </span>
        ) : null}
        {label ? (
          <span className={cn("flex shrink-0 items-center gap-1", livenessToneClass(label.state))}>
            <span aria-hidden="true">{livenessGlyph(label.state)}</span>
            <span className="truncate">{label.label}</span>
            {label.durationLabel ? (
              <span className="tabular-nums">· {label.durationLabel}</span>
            ) : null}
          </span>
        ) : liveness === undefined ? (
          <span className="text-[var(--color-text-foreground-tertiary)]">Unavailable</span>
        ) : (
          <span className="text-[var(--color-text-foreground-tertiary)]">—</span>
        )}
      </div>
    </div>
  );
}

function livenessGlyph(state: string): string {
  switch (state) {
    case "waiting":
      return "◆";
    case "slow-tool":
      return "△";
    case "delegating":
      return "⋯";
    case "stalled":
    case "quiet":
      return "◌";
    default:
      return "";
  }
}

function ScopeMenu(input: {
  scopedProjectId: ProjectId | null;
  projectById: ReadonlyMap<ProjectId, { name: string; folderName: string }>;
  onChangeProject: (projectId: ProjectId | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const label =
    input.scopedProjectId === null
      ? "All projects"
      : input.projectById.get(input.scopedProjectId)?.name ||
        input.projectById.get(input.scopedProjectId)?.folderName ||
        "Project";
  return (
    <Menu open={open} onOpenChange={setOpen}>
      <MenuTrigger
        render={
          <button
            type="button"
            className="flex h-8 items-center gap-1.5 rounded-md border border-[color:var(--color-border-light)] px-2.5 text-ui text-foreground hover:bg-muted"
            aria-label="Filter Monitor by project"
          />
        }
      >
        <span className="max-w-48 truncate">{label}</span>
        <DisclosureChevron open={open} />
      </MenuTrigger>
      <ComposerPickerMenuPopup align="end" side="bottom" className="min-w-48">
        <MenuGroup>
          <MenuRadioGroup
            value={input.scopedProjectId ?? "all"}
            onValueChange={(value) =>
              input.onChangeProject(value === "all" ? null : (value as ProjectId))
            }
          >
            <MenuRadioItem value="all" className="min-h-7 py-1 sm:text-ui leading-snug">
              All projects
            </MenuRadioItem>
            {[...input.projectById.entries()].map(([projectId, project]) => (
              <MenuRadioItem
                key={projectId}
                value={projectId}
                className="min-h-7 py-1 sm:text-ui leading-snug"
              >
                <span className="min-w-0 flex-1 truncate">
                  {project.name || project.folderName}
                </span>
              </MenuRadioItem>
            ))}
          </MenuRadioGroup>
        </MenuGroup>
      </ComposerPickerMenuPopup>
    </Menu>
  );
}
