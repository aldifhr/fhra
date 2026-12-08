// FILE: MonitorToolReport.tsx
// Purpose: Bounded tool/failure report under the Monitor board: calls, failures,
//          and the most recent failed tools over the last 24 hours. Reads only
//          canonical activity/status data; never prompt text or command output.
// Layer: Monitor route surface
// Exports: MonitorToolReport

import type { OrchestrationToolReportFailure, ProjectId, ThreadId } from "@fhra/contracts";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";

import { useNowMs } from "~/hooks/useNowMs";
import { serverToolReportQueryOptions } from "~/lib/serverReactQuery";
import { cn } from "~/lib/utils";
import type { SidebarThreadSummary } from "~/types";

const HOUR_MS = 3_600_000;
const WINDOW_HOURS = 24;

const TOOL_LABELS: Readonly<Record<string, string>> = {
  command_execution: "Commands",
  file_change: "File edits",
  mcp_tool_call: "MCP tools",
  dynamic_tool_call: "Tools",
  collab_agent_tool_call: "Subagents",
  web_search: "Web searches",
  image_view: "Image views",
  image_generation: "Image generation",
};

function toolLabel(itemType: string): string {
  return TOOL_LABELS[itemType] ?? itemType;
}

function relativeTime(fromMs: number, nowMs: number): string {
  const minutes = Math.max(0, Math.floor((nowMs - fromMs) / 60_000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h ago`;
}

export function MonitorToolReport(props: {
  projectId: ProjectId | null;
  threadById: ReadonlyMap<ThreadId, SidebarThreadSummary>;
  onOpenThread: (threadId: ThreadId) => void;
}) {
  const nowMs = useNowMs(true, 60_000);
  // Align the window to the hour so a minute tick never churns the query key.
  const endMs = Math.ceil(nowMs / HOUR_MS) * HOUR_MS;
  const reportWindow = useMemo(
    () => ({
      from: new Date(endMs - WINDOW_HOURS * HOUR_MS).toISOString(),
      to: new Date(endMs).toISOString(),
      ...(props.projectId === null ? {} : { projectId: props.projectId }),
    }),
    [endMs, props.projectId],
  );
  const query = useQuery(serverToolReportQueryOptions(reportWindow));
  const report = query.data ?? null;

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-ui-lg font-medium text-foreground">Tools</h2>
        <span className="text-ui-sm text-muted-foreground">Last 24 hours</span>
      </div>
      <div className="overflow-hidden rounded-lg bg-muted">
        {report === null ? (
          <div className="px-4 py-8 text-center text-ui text-muted-foreground">
            {query.isLoading
              ? "Loading the tool report…"
              : query.isError
                ? "The tool report could not be loaded."
                : "This server does not report tool activity."}
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 border-b border-[color:var(--color-border-light)] px-4 py-3">
              <Summary figure={report.totals.calls} label="calls" />
              <Summary
                figure={report.totals.failed}
                label="failed"
                tone={report.totals.failed > 0 ? "danger" : "muted"}
              />
              {report.totals.declined > 0 ? (
                <Summary figure={report.totals.declined} label="declined" tone="muted" />
              ) : null}
              {query.isError ? (
                <span className="text-ui-sm text-[var(--color-text-foreground-tertiary)]">
                  Stale — the last read failed
                </span>
              ) : null}
            </div>

            {report.tools.length === 0 ? (
              <div className="px-4 py-8 text-center text-ui text-muted-foreground">
                No tool calls in the last 24 hours.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-px bg-[color:var(--color-border-light)] sm:grid-cols-2 lg:grid-cols-4">
                {report.tools.map((tool) => (
                  <div key={tool.itemType} className="flex flex-col gap-0.5 bg-muted px-4 py-3">
                    <span className="text-ui font-medium text-foreground">
                      {toolLabel(tool.itemType)}
                    </span>
                    <span className="text-ui-sm text-muted-foreground">
                      {tool.calls} {tool.calls === 1 ? "call" : "calls"}
                      {tool.failed > 0 ? (
                        <span className="text-amber-600 dark:text-amber-400">
                          {" "}
                          · {tool.failed} failed
                        </span>
                      ) : null}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {report.failures.length > 0 ? (
              <div className="border-t border-[color:var(--color-border-light)]">
                <div className="px-4 py-2 text-ui-sm text-[var(--color-text-foreground-tertiary)]">
                  Recent failures
                </div>
                {report.failures.map((failure) => (
                  <FailureRow
                    key={failure.activityId}
                    failure={failure}
                    nowMs={nowMs}
                    title={props.threadById.get(failure.threadId)?.title ?? null}
                    onOpen={() => props.onOpenThread(failure.threadId)}
                  />
                ))}
              </div>
            ) : null}
          </>
        )}
      </div>
    </section>
  );
}

function Summary({
  figure,
  label,
  tone = "default",
}: {
  figure: number;
  label: string;
  tone?: "default" | "muted" | "danger";
}) {
  return (
    <span className="flex items-baseline gap-1.5">
      <span
        className={cn(
          "text-ui-lg font-medium tabular-nums",
          tone === "danger"
            ? "text-amber-600 dark:text-amber-400"
            : tone === "muted"
              ? "text-muted-foreground"
              : "text-foreground",
        )}
      >
        {figure}
      </span>
      <span className="text-ui-sm text-muted-foreground">{label}</span>
    </span>
  );
}

function FailureRow({
  failure,
  nowMs,
  title,
  onOpen,
}: {
  failure: OrchestrationToolReportFailure;
  nowMs: number;
  title: string | null;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      className="flex w-full items-center gap-2 border-t border-[color:var(--color-border-light)] px-4 py-2 text-left text-ui-sm first:border-t-0 hover:bg-muted/60"
      onClick={onOpen}
    >
      <span className="shrink-0 text-ui-sm text-amber-600 dark:text-amber-400">
        {failure.status === "declined" ? "Declined" : "Failed"}
      </span>
      <span className="shrink-0 text-foreground">{toolLabel(failure.itemType)}</span>
      <span className="min-w-0 flex-1 truncate text-muted-foreground">{title ?? "Thread"}</span>
      <span className="shrink-0 text-[var(--color-text-foreground-tertiary)]">
        {relativeTime(Date.parse(failure.createdAt), nowMs)}
      </span>
    </button>
  );
}
