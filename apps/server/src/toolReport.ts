// FILE: toolReport.ts
// Purpose: Bounded tool-call and failure report over the durable activity
//          journal: how often tools ran, where they failed, and which threads
//          were involved. No prompt text, command lines, file contents, or raw
//          command output is read or returned.
// Layer: server read service (SqlClient) over the projection DB. Read-only.
//
// The report projects the same `tool.completed` activity rows the transcript
// shows, so it needs no separate ingestion path and stays replay-safe. Provider
// exit codes are intentionally omitted: they are provider-specific and only
// reliably available in raw output, which reports never carry.

import {
  type OrchestrationGetToolReportInput,
  type OrchestrationGetToolReportResult,
  ThreadId,
  TOOL_REPORT_MAX_TOOLS,
  TOOL_REPORT_MAX_WINDOW_MS,
  WsRpcError,
} from "@fhra/contracts";
import { Effect, Layer, ServiceMap } from "effect";
import * as SqlClient from "effect/unstable/sql/SqlClient";

const DEFAULT_FAILURE_LIMIT = 20;

interface ToolReportTotalsRow {
  readonly calls: number | null;
  readonly failed: number | null;
  readonly declined: number | null;
}

interface ToolReportToolRow {
  readonly itemType: string;
  readonly calls: number;
  readonly failed: number;
  readonly lastUsedAt: string;
}

interface ToolReportFailureRow {
  readonly threadId: string;
  readonly activityId: string;
  readonly itemType: string;
  readonly status: string;
  readonly createdAt: string;
}

export interface ToolReportQueryShape {
  readonly getToolReport: (
    input: OrchestrationGetToolReportInput,
  ) => Effect.Effect<OrchestrationGetToolReportResult, unknown>;
}

export class ToolReportQuery extends ServiceMap.Service<ToolReportQuery, ToolReportQueryShape>()(
  "fhra/toolReport/ToolReportQuery",
) {}

const invalidInput = (message: string) =>
  new WsRpcError({ message, code: "INVALID_INPUT", retryable: false });

export const makeToolReportQuery = (options: { readonly now?: () => number } = {}) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const now = options.now ?? Date.now;

    const getToolReport = (input: OrchestrationGetToolReportInput) =>
      Effect.gen(function* () {
        const fromMs = Date.parse(input.from);
        const toMs = Date.parse(input.to);
        if (!Number.isFinite(fromMs) || !Number.isFinite(toMs)) {
          return yield* Effect.fail(invalidInput("The report window is not a valid date range."));
        }
        if (toMs <= fromMs) {
          return yield* Effect.fail(invalidInput("The report window must end after it starts."));
        }
        if (toMs - fromMs > TOOL_REPORT_MAX_WINDOW_MS) {
          return yield* Effect.fail(invalidInput("The report window cannot exceed 7 days."));
        }

        const from = new Date(fromMs).toISOString();
        const to = new Date(toMs).toISOString();
        const generatedAt = new Date(now()).toISOString();
        const failureLimit = input.limit ?? DEFAULT_FAILURE_LIMIT;
        const projectId = input.projectId ?? null;
        const projectFilter = projectId === null ? sql`` : sql`AND t.project_id = ${projectId}`;
        // Every count reads the same bounded slice, so totals and breakdowns
        // cannot disagree about which rows were in scope.
        const baseRows = sql`
          FROM projection_thread_activities AS a
          JOIN projection_threads AS t ON t.thread_id = a.thread_id
          WHERE a.kind = 'tool.completed'
            AND a.created_at >= ${from}
            AND a.created_at <= ${to}
            ${projectFilter}
        `;

        const totalsRows = yield* sql<ToolReportTotalsRow>`
          SELECT
            COUNT(*) AS "calls",
            COALESCE(SUM(CASE WHEN json_extract(a.payload_json, '$.status') = 'failed' THEN 1 ELSE 0 END), 0) AS "failed",
            COALESCE(SUM(CASE WHEN json_extract(a.payload_json, '$.status') = 'declined' THEN 1 ELSE 0 END), 0) AS "declined"
          ${baseRows}
        `;

        const toolRows = yield* sql<ToolReportToolRow>`
          SELECT
            json_extract(a.payload_json, '$.itemType') AS "itemType",
            COUNT(*) AS "calls",
            COALESCE(SUM(CASE WHEN json_extract(a.payload_json, '$.status') = 'failed' THEN 1 ELSE 0 END), 0) AS "failed",
            MAX(a.created_at) AS "lastUsedAt"
          ${baseRows}
            AND json_extract(a.payload_json, '$.itemType') IS NOT NULL
            AND json_extract(a.payload_json, '$.itemType') <> ''
          GROUP BY json_extract(a.payload_json, '$.itemType')
          ORDER BY "calls" DESC, "lastUsedAt" DESC, "itemType" ASC
          LIMIT ${TOOL_REPORT_MAX_TOOLS}
        `;

        const failureRows = yield* sql<ToolReportFailureRow>`
          SELECT
            a.thread_id AS "threadId",
            a.activity_id AS "activityId",
            json_extract(a.payload_json, '$.itemType') AS "itemType",
            json_extract(a.payload_json, '$.status') AS "status",
            a.created_at AS "createdAt"
          ${baseRows}
            AND json_extract(a.payload_json, '$.status') IN ('failed', 'declined')
            AND json_extract(a.payload_json, '$.itemType') IS NOT NULL
          ORDER BY a.created_at DESC, a.activity_id DESC
          LIMIT ${failureLimit}
        `;

        const totals = totalsRows[0];
        return {
          generatedAt,
          from,
          to,
          totals: {
            calls: Number(totals?.calls ?? 0),
            failed: Number(totals?.failed ?? 0),
            declined: Number(totals?.declined ?? 0),
          },
          tools: toolRows.map((row) => ({
            itemType: row.itemType,
            calls: Number(row.calls),
            failed: Number(row.failed),
            lastUsedAt: row.lastUsedAt,
          })),
          failures: failureRows.map((row) => ({
            threadId: ThreadId.makeUnsafe(row.threadId),
            activityId: row.activityId,
            itemType: row.itemType,
            status: row.status,
            createdAt: row.createdAt,
          })),
        } satisfies OrchestrationGetToolReportResult;
      });

    return { getToolReport } satisfies ToolReportQueryShape;
  });

export const ToolReportQueryLive = Layer.effect(ToolReportQuery, makeToolReportQuery());
