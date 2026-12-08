// FILE: threadLiveness.ts
// Purpose: Narrow, pollable liveness read for the Activity badges and the Monitor
//          surface: session status, progress/last-activity timestamps, in-flight
//          tools, pending requests, and a small context/activity tail.
// Layer: server read service (SqlClient) over the projection DB. Read-only.
//
// This query never decides recovery. It reports the timestamps and counts that
// the shared `deriveAgentLiveness` rule turns into labels; managed-worker nudges
// stay in workerHealth.ts.

import {
  type OrchestrationGetThreadLivenessInput,
  type OrchestrationGetThreadLivenessResult,
  OrchestrationSessionStatus,
  OrchestrationThreadActivity,
  OrchestrationThreadActivityTone,
  OrchestrationThreadLivenessRow,
  THREAD_LIVENESS_MAX_CONTEXT_ACTIVITIES,
  THREAD_LIVENESS_SUMMARY_MAX_LENGTH,
} from "@fhra/contracts";
import { Effect, Layer, Schema, ServiceMap } from "effect";
import * as SqlClient from "effect/unstable/sql/SqlClient";

const CONTEXT_ACTIVITY_KINDS = [
  "context-window.updated",
  "context-window.configured",
  "context-compaction",
] as const;

const decodeSessionStatus = Schema.decodeUnknownOption(OrchestrationSessionStatus);
const decodeTone = Schema.decodeUnknownOption(OrchestrationThreadActivityTone);
const decodeActivity = Schema.decodeUnknownOption(OrchestrationThreadActivity);
const decodeRow = Schema.decodeUnknownOption(OrchestrationThreadLivenessRow);

interface ThreadLivenessSummaryRow {
  readonly threadId: string;
  readonly sessionStatus: string | null;
  readonly lastActivityAt: string | null;
  readonly lastProgressAt: string | null;
  readonly activeToolStartedAt: string | null;
  readonly activeToolCount: number;
  readonly pendingApprovalCount: number;
  readonly pendingUserInputCount: number;
  readonly runningChildCount: number;
}

interface ThreadLivenessActivityRow {
  readonly bucket: "latest" | "context";
  readonly threadId: string;
  readonly activityId: string;
  readonly turnId: string | null;
  readonly tone: string;
  readonly kind: string;
  readonly summary: string;
  readonly payloadJson: string;
  readonly createdAt: string;
}

/** Context payloads carry token counts and model names; drop the free-form fields. */
function stripActivityPayload(payloadJson: string): unknown {
  let parsed: unknown;
  try {
    parsed = JSON.parse(payloadJson);
  } catch {
    return null;
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    return parsed;
  }
  const { detail: _detail, data: _data, ...rest } = parsed as Record<string, unknown>;
  return rest;
}

function toneOf(raw: string): OrchestrationThreadActivityTone {
  const decoded = decodeTone(raw);
  return decoded._tag === "Some" ? decoded.value : "info";
}

function capSummary(summary: string): string {
  return summary.slice(0, THREAD_LIVENESS_SUMMARY_MAX_LENGTH);
}

export interface ThreadLivenessQueryShape {
  readonly getThreadLiveness: (
    input: OrchestrationGetThreadLivenessInput,
  ) => Effect.Effect<OrchestrationGetThreadLivenessResult, unknown>;
}

export class ThreadLivenessQuery extends ServiceMap.Service<
  ThreadLivenessQuery,
  ThreadLivenessQueryShape
>()("fhra/threadLiveness/ThreadLivenessQuery") {}

export const makeThreadLivenessQuery = (options: { readonly now?: () => number } = {}) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const now = options.now ?? Date.now;

    const getThreadLiveness = (input: OrchestrationGetThreadLivenessInput) =>
      Effect.gen(function* () {
        const generatedAt = new Date(now()).toISOString();
        const threadIds = [...new Set(input.threadIds)];
        if (threadIds.length === 0) {
          return { generatedAt, rows: [] };
        }

        const summaryRows = yield* sql<ThreadLivenessSummaryRow>`
          SELECT
            t.thread_id AS "threadId",
            s.status AS "sessionStatus",
            s.last_activity_at AS "lastActivityAt",
            s.last_progress_at AS "lastProgressAt",
            tools.oldest_started_at AS "activeToolStartedAt",
            COALESCE(tools.active_tool_count, 0) AS "activeToolCount",
            t.pending_approval_count AS "pendingApprovalCount",
            t.pending_user_input_count AS "pendingUserInputCount",
            (
              SELECT COUNT(*)
              FROM projection_threads AS child
              JOIN projection_thread_sessions AS child_session
                ON child_session.thread_id = child.thread_id
              WHERE child.parent_thread_id = t.thread_id
                AND child.deleted_at IS NULL
                AND child.archived_at IS NULL
                AND child_session.status IN ('running', 'starting')
            ) AS "runningChildCount"
          FROM projection_threads AS t
          LEFT JOIN projection_thread_sessions AS s
            ON s.thread_id = t.thread_id
          LEFT JOIN (
            SELECT
              thread_id,
              MIN(started_at) AS oldest_started_at,
              COUNT(*) AS active_tool_count
            FROM projection_thread_active_tools
            WHERE thread_id IN ${sql.in(threadIds)}
            GROUP BY thread_id
          ) AS tools
            ON tools.thread_id = t.thread_id
          WHERE t.thread_id IN ${sql.in(threadIds)}
        `;

        if (summaryRows.length === 0) {
          return { generatedAt, rows: [] };
        }

        // Two index-bounded lookups per thread (newest overall, newest two
        // context rows) instead of a window scan over every activity row.
        const targetIds = summaryRows.map((row) => row.threadId);
        const contextKinds = sql.in(CONTEXT_ACTIVITY_KINDS);
        const activityRows = yield* sql<ThreadLivenessActivityRow>`
          WITH target(thread_id) AS (
            VALUES ${sql.join(", ", false)(targetIds.map((id) => sql`(${id})`))}
          ),
          picked(thread_id, activity_id, bucket) AS (
            SELECT
              t.thread_id,
              (
                SELECT a.activity_id
                FROM projection_thread_activities AS a
                WHERE a.thread_id = t.thread_id
                ORDER BY a.created_at DESC, a.activity_id DESC
                LIMIT 1
              ),
              'latest'
            FROM target AS t
            UNION ALL
            SELECT
              t.thread_id,
              (
                SELECT a.activity_id
                FROM projection_thread_activities AS a
                WHERE a.thread_id = t.thread_id
                  AND a.kind IN ${contextKinds}
                ORDER BY a.created_at DESC, a.activity_id DESC
                LIMIT 1 OFFSET 0
              ),
              'context'
            FROM target AS t
            UNION ALL
            SELECT
              t.thread_id,
              (
                SELECT a.activity_id
                FROM projection_thread_activities AS a
                WHERE a.thread_id = t.thread_id
                  AND a.kind IN ${contextKinds}
                ORDER BY a.created_at DESC, a.activity_id DESC
                LIMIT 1 OFFSET 1
              ),
              'context'
            FROM target AS t
          )
          SELECT
            p.bucket AS "bucket",
            a.thread_id AS "threadId",
            a.activity_id AS "activityId",
            a.turn_id AS "turnId",
            a.tone AS "tone",
            a.kind AS "kind",
            a.summary AS "summary",
            a.payload_json AS "payloadJson",
            a.created_at AS "createdAt"
          FROM picked AS p
          JOIN projection_thread_activities AS a
            ON a.thread_id = p.thread_id AND a.activity_id = p.activity_id
          ORDER BY a.thread_id ASC, p.bucket ASC, a.created_at ASC, a.activity_id ASC
        `;

        const activitiesByThread = new Map<
          string,
          {
            readonly context: ThreadLivenessActivityRow[];
            latest: ThreadLivenessActivityRow | null;
          }
        >();
        for (const activity of activityRows) {
          let entry = activitiesByThread.get(activity.threadId);
          if (!entry) {
            entry = { context: [], latest: null };
            activitiesByThread.set(activity.threadId, entry);
          }
          if (activity.bucket === "context") {
            if (entry.context.length < THREAD_LIVENESS_MAX_CONTEXT_ACTIVITIES) {
              entry.context.push(activity);
            }
          } else {
            entry.latest = activity;
          }
        }

        const rows: OrchestrationThreadLivenessRow[] = [];
        for (const summary of summaryRows) {
          const entry = activitiesByThread.get(summary.threadId);
          const contextActivities = (entry?.context ?? []).flatMap((activity) => {
            const decoded = decodeActivity({
              id: activity.activityId,
              tone: toneOf(activity.tone),
              kind: activity.kind,
              summary: capSummary(activity.summary),
              payload: stripActivityPayload(activity.payloadJson),
              turnId: activity.turnId,
              createdAt: activity.createdAt,
            });
            return decoded._tag === "Some" ? [decoded.value] : [];
          });
          const latest = entry?.latest ?? null;
          const sessionStatus = summary.sessionStatus
            ? decodeSessionStatus(summary.sessionStatus)
            : null;
          const decoded = decodeRow({
            threadId: summary.threadId,
            sessionStatus: sessionStatus?._tag === "Some" ? sessionStatus.value : null,
            lastActivityAt: summary.lastActivityAt,
            lastProgressAt: summary.lastProgressAt,
            activeToolStartedAt: summary.activeToolStartedAt,
            activeToolCount: Number(summary.activeToolCount),
            pendingApprovalCount: Number(summary.pendingApprovalCount),
            pendingUserInputCount: Number(summary.pendingUserInputCount),
            runningChildCount: Number(summary.runningChildCount),
            contextActivities,
            latestActivity: latest
              ? {
                  kind: latest.kind,
                  summary: capSummary(latest.summary),
                  tone: toneOf(latest.tone),
                  createdAt: latest.createdAt,
                }
              : null,
          });
          if (decoded._tag === "Some") {
            rows.push(decoded.value);
          }
        }

        return { generatedAt, rows };
      });

    return { getThreadLiveness } satisfies ThreadLivenessQueryShape;
  });

export const ThreadLivenessQueryLive = Layer.effect(ThreadLivenessQuery, makeThreadLivenessQuery());
