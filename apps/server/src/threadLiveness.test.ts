// FILE: threadLiveness.test.ts
// Purpose: Focused coverage for the pollable thread-liveness read against the
//          migrated SQLite schema: session/tool/pending signals, context-tail
//          ordering, payload stripping, and summary caps.
// Layer: Server read tests

import * as NodeServices from "@effect/platform-node/NodeServices";
import { type ThreadId } from "@fhra/contracts";
import { Effect, Layer } from "effect";
import * as SqlClient from "effect/unstable/sql/SqlClient";
import { describe, expect, it } from "vitest";

import { SqlitePersistenceMemory } from "./persistence/Layers/Sqlite";
import { makeThreadLivenessQuery, ThreadLivenessQuery } from "./threadLiveness";

const NOW = Date.parse("2026-12-06T12:00:00.000Z");
const LONG_SUMMARY = "s".repeat(200);

const threadId = (id: string): ThreadId => id as ThreadId;

function runLivenessTest<A, E>(
  effect: Effect.Effect<A, E, ThreadLivenessQuery | SqlClient.SqlClient>,
) {
  const layer = Layer.effect(ThreadLivenessQuery, makeThreadLivenessQuery({ now: () => NOW })).pipe(
    Layer.provideMerge(SqlitePersistenceMemory),
    Layer.provide(NodeServices.layer),
  );
  return Effect.provide(effect, layer).pipe(Effect.scoped, Effect.runPromise);
}

const seed = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    INSERT INTO projection_threads (
      thread_id, project_id, title, model_selection_json,
      pending_approval_count, pending_user_input_count, created_at, updated_at
    )
    VALUES
      ('thread-busy', 'project-app', 'Busy', '{"provider":"codex","model":"gpt-5-codex"}',
        1, 1, '2026-12-06T09:00:00.000Z', '2026-12-06T11:59:00.000Z'),
      ('thread-idle', 'project-app', 'Idle', '{"provider":"codex","model":"gpt-5-codex"}',
        0, 0, '2026-12-06T08:00:00.000Z', '2026-12-06T10:00:00.000Z'),
      ('thread-bare', 'project-app', 'Bare', '{"provider":"codex","model":"gpt-5-codex"}',
        0, 0, '2026-12-06T07:00:00.000Z', '2026-12-06T07:00:00.000Z'),
      ('thread-child', 'project-app', 'Child', '{"provider":"codex","model":"gpt-5-codex"}',
        0, 0, '2026-12-06T09:30:00.000Z', '2026-12-06T11:58:00.000Z'),
      ('thread-child-archived', 'project-app', 'Archived child', '{"provider":"codex","model":"gpt-5-codex"}',
        0, 0, '2026-12-06T09:30:00.000Z', '2026-12-06T11:57:00.000Z')
  `;
  yield* sql`
    UPDATE projection_threads
    SET parent_thread_id = 'thread-busy'
    WHERE thread_id IN ('thread-child', 'thread-child-archived')
  `;
  yield* sql`
    UPDATE projection_threads
    SET archived_at = '2026-12-06T11:00:00.000Z'
    WHERE thread_id = 'thread-child-archived'
  `;
  yield* sql`
    INSERT INTO projection_thread_sessions (
      thread_id, status, provider_name, last_activity_at, last_progress_at, updated_at
    )
    VALUES
      ('thread-busy', 'running', 'codex',
        '2026-12-06T11:58:00.000Z', '2026-12-06T11:45:00.000Z', '2026-12-06T11:59:00.000Z'),
      ('thread-idle', 'idle', 'codex',
        '2026-12-06T10:00:00.000Z', '2026-12-06T10:00:00.000Z', '2026-12-06T10:00:00.000Z'),
      ('thread-child', 'running', 'codex',
        '2026-12-06T11:58:00.000Z', '2026-12-06T11:58:00.000Z', '2026-12-06T11:58:00.000Z'),
      ('thread-child-archived', 'running', 'codex',
        '2026-12-06T11:57:00.000Z', '2026-12-06T11:57:00.000Z', '2026-12-06T11:57:00.000Z')
  `;
  yield* sql`
    INSERT INTO projection_thread_active_tools (
      thread_id, item_id, turn_id, started_at, started_event_id
    )
    VALUES
      ('thread-busy', 'tool-old', 'turn-1', '2026-12-06T11:54:00.000Z', 'event-1'),
      ('thread-busy', 'tool-new', 'turn-1', '2026-12-06T11:59:00.000Z', 'event-2')
  `;
  yield* sql`
    INSERT INTO projection_thread_activities (
      activity_id, thread_id, turn_id, tone, kind, summary, payload_json, sequence, created_at
    )
    VALUES
      ('activity-old', 'thread-busy', 'turn-1', 'info', 'context-window.updated', 'Context window updated',
        '{"usedTokens":1000,"maxTokens":200000,"detail":"secret detail","data":{"raw":"x"}}',
        1, '2026-12-06T10:00:00.000Z'),
      ('activity-tool', 'thread-busy', 'turn-1', 'tool', 'tool.updated', 'Ran the test suite',
        '{"itemId":"tool-1"}', 2, '2026-12-06T10:05:00.000Z'),
      ('activity-new', 'thread-busy', 'turn-1', 'info', 'context-window.updated', 'Context window updated',
        '{"usedTokens":2000,"maxTokens":200000,"detail":"newer detail"}',
        3, '2026-12-06T10:10:00.000Z'),
      ('activity-latest', 'thread-busy', 'turn-1', 'info', 'context-compaction', 'Compacting context',
        '{}', 4, '2026-12-06T10:12:00.000Z'),
      ('activity-long', 'thread-idle', NULL, 'info', 'runtime.notice', ${LONG_SUMMARY},
        '{}', 5, '2026-12-06T10:00:00.000Z')
  `;
});

describe("getThreadLiveness", () => {
  it("returns requested threads only, with session, tool, and pending signals", async () => {
    const result = await runLivenessTest(
      Effect.gen(function* () {
        yield* seed;
        const query = yield* ThreadLivenessQuery;
        return yield* query.getThreadLiveness({
          threadIds: ["thread-busy", "thread-idle", "thread-bare", "thread-missing"].map(threadId),
        });
      }),
    );

    expect(result.generatedAt).toBe("2026-12-06T12:00:00.000Z");
    const byId = new Map(result.rows.map((row) => [row.threadId, row]));
    expect([...byId.keys()].toSorted()).toEqual(["thread-bare", "thread-busy", "thread-idle"]);
    expect(byId.has(threadId("thread-missing"))).toBe(false);

    const busy = byId.get(threadId("thread-busy"));
    expect(busy).toMatchObject({
      sessionStatus: "running",
      lastActivityAt: "2026-12-06T11:58:00.000Z",
      lastProgressAt: "2026-12-06T11:45:00.000Z",
      activeToolStartedAt: "2026-12-06T11:54:00.000Z",
      activeToolCount: 2,
      pendingApprovalCount: 1,
      pendingUserInputCount: 1,
      runningChildCount: 1,
    });

    expect(byId.get(threadId("thread-bare"))).toMatchObject({
      sessionStatus: null,
      lastProgressAt: null,
      activeToolStartedAt: null,
      activeToolCount: 0,
      contextActivities: [],
      latestActivity: null,
    });
  });

  it("returns the newest two context activities ascending and strips payload detail", async () => {
    const result = await runLivenessTest(
      Effect.gen(function* () {
        yield* seed;
        const query = yield* ThreadLivenessQuery;
        return yield* query.getThreadLiveness({ threadIds: ["thread-busy"].map(threadId) });
      }),
    );

    const busy = result.rows[0];
    expect(busy?.contextActivities.map((activity) => activity.id)).toEqual([
      "activity-new",
      "activity-latest",
    ]);
    expect(busy?.contextActivities[0]?.payload).toEqual({
      usedTokens: 2000,
      maxTokens: 200000,
    });
    expect(busy?.contextActivities[1]?.payload).toEqual({});
    expect(busy?.latestActivity).toEqual({
      kind: "context-compaction",
      summary: "Compacting context",
      tone: "info",
      createdAt: "2026-12-06T10:12:00.000Z",
    });
  });

  it("caps the Now summary at 160 characters", async () => {
    const result = await runLivenessTest(
      Effect.gen(function* () {
        yield* seed;
        const query = yield* ThreadLivenessQuery;
        return yield* query.getThreadLiveness({ threadIds: ["thread-idle"].map(threadId) });
      }),
    );

    expect(result.rows[0]?.latestActivity?.summary).toBe(LONG_SUMMARY.slice(0, 160));
  });

  it("returns no rows and a timestamp for an empty request", async () => {
    const result = await runLivenessTest(
      Effect.gen(function* () {
        const query = yield* ThreadLivenessQuery;
        return yield* query.getThreadLiveness({ threadIds: [] });
      }),
    );

    expect(result).toEqual({
      generatedAt: "2026-12-06T12:00:00.000Z",
      rows: [],
    });
  });
});
