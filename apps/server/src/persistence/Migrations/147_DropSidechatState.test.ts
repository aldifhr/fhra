import { assert, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import * as SqlClient from "effect/unstable/sql/SqlClient";

import { runMigrations } from "../Migrations.ts";
import * as NodeSqliteClient from "../NodeSqliteClient.ts";
import dropSidechatState from "./147_DropSidechatState.ts";

const layer = it.layer(Layer.mergeAll(NodeSqliteClient.layerMemory()));
const occurredAt = "2026-09-01T12:00:00.000Z";

layer("147_DropSidechatState", (it) => {
  it.effect(
    "scrubs side-chat events and drops the projection columns without losing the rest",
    () =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        yield* runMigrations({ toMigrationInclusive: 146 });

        yield* sql`
        INSERT INTO projection_threads (
          thread_id, project_id, title, created_at, updated_at,
          sidechat_source_thread_id, sidechat_context_json,
          sidechat_last_activity_at, sidechat_expired_at
        ) VALUES (
          'thread-1', 'project-1', 'Historical side chat', ${occurredAt}, ${occurredAt},
          'thread-0', '{"kind":"github"}', ${occurredAt}, ${occurredAt}
        )
      `;

        const events = [
          [
            "thread.sidechat-activity-recorded",
            JSON.stringify({
              threadId: "thread-1",
              sourceThreadId: "thread-0",
              lastActivityAt: "2026-09-01T12:01:00.000Z",
            }),
          ],
          [
            "thread.sidechat-expired",
            JSON.stringify({
              threadId: "thread-1",
              expiredAt: "2026-09-01T12:02:00.000Z",
            }),
          ],
          [
            "thread.created",
            JSON.stringify({
              threadId: "thread-1",
              projectId: "project-1",
              title: "Historical side chat",
              createdAt: occurredAt,
              sidechatSourceThreadId: "thread-0",
              sidechatContext: { kind: "github" },
              sidechatLastActivityAt: occurredAt,
              sidechatExpiredAt: occurredAt,
            }),
          ],
        ] as const;
        for (const [index, [type, payloadJson]] of events.entries()) {
          yield* sql`
          INSERT INTO orchestration_events (
            event_id, aggregate_kind, stream_id, stream_version, event_type,
            occurred_at, command_id, actor_kind, payload_json, metadata_json
          ) VALUES (${`event-${index}`}, 'thread', 'thread-1', ${index + 1}, ${type},
            ${occurredAt}, ${`command-${index}`}, 'user', ${payloadJson}, '{}')
        `;
        }
        const identities =
          yield* sql`SELECT sequence, event_id, stream_version, command_id FROM orchestration_events ORDER BY sequence`;

        yield* runMigrations();

        assert.deepStrictEqual(
          yield* sql`SELECT sequence, event_id, stream_version, command_id FROM orchestration_events ORDER BY sequence`,
          identities,
        );
        const scrubbedEvents = yield* sql<{ readonly type: string; readonly payloadJson: string }>`
        SELECT event_type AS type, payload_json AS "payloadJson"
        FROM orchestration_events ORDER BY sequence
      `;
        assert.deepStrictEqual(scrubbedEvents, [
          {
            type: "thread.meta-updated",
            payloadJson: JSON.stringify({
              threadId: "thread-1",
              updatedAt: "2026-09-01T12:01:00.000Z",
            }),
          },
          {
            type: "thread.meta-updated",
            payloadJson: JSON.stringify({
              threadId: "thread-1",
              updatedAt: "2026-09-01T12:02:00.000Z",
            }),
          },
          {
            type: "thread.created",
            payloadJson: JSON.stringify({
              threadId: "thread-1",
              projectId: "project-1",
              title: "Historical side chat",
              createdAt: occurredAt,
            }),
          },
        ]);

        const columns = yield* sql<{ readonly name: string }>`
        SELECT name FROM pragma_table_info('projection_threads')
      `;
        for (const column of [
          "sidechat_source_thread_id",
          "sidechat_context_json",
          "sidechat_last_activity_at",
          "sidechat_expired_at",
        ]) {
          assert.isFalse(columns.some((candidate) => candidate.name === column));
        }
        assert.deepStrictEqual(
          yield* sql`SELECT thread_id, project_id, title FROM projection_threads`,
          [{ thread_id: "thread-1", project_id: "project-1", title: "Historical side chat" }],
        );

        // A second pass must stay inert.
        yield* dropSidechatState;
        assert.deepStrictEqual(
          yield* sql`SELECT event_type AS type, payload_json AS "payloadJson"
          FROM orchestration_events ORDER BY sequence`,
          scrubbedEvents,
        );
      }),
  );
});
