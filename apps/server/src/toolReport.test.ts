// FILE: toolReport.test.ts
// Purpose: Focused coverage for the bounded tool/failure report over the
//          durable activity journal: totals, per-tool breakdown, failure
//          ordering, project scoping, window validation, and empty data.
// Layer: Server read tests

import * as NodeServices from "@effect/platform-node/NodeServices";
import { ProjectId } from "@fhra/contracts";
import { Effect, Layer } from "effect";
import * as SqlClient from "effect/unstable/sql/SqlClient";
import { describe, expect, it } from "vitest";

import { SqlitePersistenceMemory } from "./persistence/Layers/Sqlite";
import { makeToolReportQuery, ToolReportQuery } from "./toolReport";

const FROM = "2026-12-06T00:00:00.000Z";
const TO = "2026-12-06T12:00:00.000Z";
const NOW = Date.parse("2026-12-06T12:00:00.000Z");

function runReportTest<A, E>(effect: Effect.Effect<A, E, ToolReportQuery | SqlClient.SqlClient>) {
  const layer = Layer.effect(ToolReportQuery, makeToolReportQuery({ now: () => NOW })).pipe(
    Layer.provideMerge(SqlitePersistenceMemory),
    Layer.provide(NodeServices.layer),
  );
  return Effect.provide(effect, layer).pipe(Effect.scoped, Effect.runPromise);
}

const seed = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    INSERT INTO projection_threads (thread_id, project_id, title, model_selection_json, created_at, updated_at)
    VALUES
      ('thread-a', 'project-1', 'A', '{}', '2026-12-05T00:00:00.000Z', '2026-12-06T00:00:00.000Z'),
      ('thread-b', 'project-2', 'B', '{}', '2026-12-05T00:00:00.000Z', '2026-12-06T00:00:00.000Z')
  `;
  yield* sql`
    INSERT INTO projection_thread_activities (
      activity_id, thread_id, turn_id, tone, kind, summary, payload_json, sequence, created_at
    )
    VALUES
      ('call-ok-1', 'thread-a', 'turn-1', 'tool', 'tool.completed', 'Ran command',
        '{"itemType":"command_execution","status":"completed"}', 1, '2026-12-06T01:00:00.000Z'),
      ('call-ok-2', 'thread-a', 'turn-1', 'tool', 'tool.completed', 'Ran command',
        '{"itemType":"command_execution","status":"completed"}', 2, '2026-12-06T02:00:00.000Z'),
      ('call-fail', 'thread-a', 'turn-1', 'tool', 'tool.completed', 'Ran command',
        '{"itemType":"command_execution","status":"failed"}', 3, '2026-12-06T03:00:00.000Z'),
      ('call-declined', 'thread-b', 'turn-2', 'tool', 'tool.completed', 'Edited file',
        '{"itemType":"file_change","status":"declined"}', 1, '2026-12-06T04:00:00.000Z'),
      ('call-other-project', 'thread-b', 'turn-2', 'tool', 'tool.completed', 'Searched web',
        '{"itemType":"web_search","status":"failed"}', 2, '2026-12-06T05:00:00.000Z'),
      ('call-outside-window', 'thread-a', 'turn-1', 'tool', 'tool.completed', 'Ran command',
        '{"itemType":"command_execution","status":"failed"}', 4, '2026-12-07T00:00:00.000Z'),
      ('not-completed', 'thread-a', 'turn-1', 'tool', 'tool.started', 'Command started',
        '{"itemType":"command_execution","status":"inProgress"}', 5, '2026-12-06T06:00:00.000Z')
  `;
});

describe("getToolReport", () => {
  it("aggregates completed calls, failures, and per-tool totals for the window", async () => {
    const result = await runReportTest(
      Effect.gen(function* () {
        yield* seed;
        const query = yield* ToolReportQuery;
        return yield* query.getToolReport({ from: FROM, to: TO });
      }),
    );

    expect(result).toMatchObject({
      generatedAt: "2026-12-06T12:00:00.000Z",
      from: FROM,
      to: TO,
    });
    expect(result.totals).toEqual({ calls: 5, failed: 2, declined: 1 });
    expect(result.tools).toEqual([
      {
        itemType: "command_execution",
        calls: 3,
        failed: 1,
        lastUsedAt: "2026-12-06T03:00:00.000Z",
      },
      {
        itemType: "web_search",
        calls: 1,
        failed: 1,
        lastUsedAt: "2026-12-06T05:00:00.000Z",
      },
      {
        itemType: "file_change",
        calls: 1,
        failed: 0,
        lastUsedAt: "2026-12-06T04:00:00.000Z",
      },
    ]);
    expect(result.failures.map((failure) => failure.activityId)).toEqual([
      "call-other-project",
      "call-declined",
      "call-fail",
    ]);
    expect(result.failures[0]).toEqual({
      threadId: "thread-b",
      activityId: "call-other-project",
      itemType: "web_search",
      status: "failed",
      createdAt: "2026-12-06T05:00:00.000Z",
    });
  });

  it("scopes totals and failures to one project", async () => {
    const result = await runReportTest(
      Effect.gen(function* () {
        yield* seed;
        const query = yield* ToolReportQuery;
        return yield* query.getToolReport({
          from: FROM,
          to: TO,
          projectId: ProjectId.makeUnsafe("project-1"),
        });
      }),
    );

    expect(result.totals).toEqual({ calls: 3, failed: 1, declined: 0 });
    expect(result.tools.map((tool) => tool.itemType)).toEqual(["command_execution"]);
    expect(result.failures.map((failure) => failure.activityId)).toEqual(["call-fail"]);
  });

  it("caps the returned failure rows", async () => {
    const result = await runReportTest(
      Effect.gen(function* () {
        yield* seed;
        const query = yield* ToolReportQuery;
        return yield* query.getToolReport({ from: FROM, to: TO, limit: 1 });
      }),
    );

    expect(result.failures.map((failure) => failure.activityId)).toEqual(["call-other-project"]);
  });

  it("returns an empty report when nothing ran in the window", async () => {
    const result = await runReportTest(
      Effect.gen(function* () {
        yield* seed;
        const query = yield* ToolReportQuery;
        return yield* query.getToolReport({
          from: "2026-12-01T00:00:00.000Z",
          to: "2026-12-01T01:00:00.000Z",
        });
      }),
    );

    expect(result.totals).toEqual({ calls: 0, failed: 0, declined: 0 });
    expect(result.tools).toEqual([]);
    expect(result.failures).toEqual([]);
  });

  it("rejects an inverted or oversized window without querying", async () => {
    const errors = await runReportTest(
      Effect.gen(function* () {
        yield* seed;
        const query = yield* ToolReportQuery;
        const inverted = yield* query.getToolReport({ from: TO, to: FROM }).pipe(Effect.flip);
        const oversized = yield* query
          .getToolReport({
            from: "2026-11-01T00:00:00.000Z",
            to: "2026-12-01T00:00:00.000Z",
          })
          .pipe(Effect.flip);
        return [inverted, oversized];
      }),
    );

    expect(errors.map((error) => (error as { code?: string }).code)).toEqual([
      "INVALID_INPUT",
      "INVALID_INPUT",
    ]);
  });
});
