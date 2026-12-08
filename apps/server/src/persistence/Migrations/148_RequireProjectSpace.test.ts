import {
  ProjectCreatedPayload,
  ProjectMetaUpdatedPayload,
  SpaceCreatedPayload,
  SpaceDeletedPayload,
} from "@fhra/contracts";
import { assert, it } from "@effect/vitest";
import { Effect, Layer, Schema } from "effect";
import * as SqlClient from "effect/unstable/sql/SqlClient";

import { runMigrations } from "../Migrations.ts";
import * as NodeSqliteClient from "../NodeSqliteClient.ts";
import requireProjectSpace from "./148_RequireProjectSpace.ts";

// Each scenario needs its own database: the fresh-workspace case only proves anything
// when no Space already exists.
const existingSpaceLayer = it.layer(Layer.mergeAll(NodeSqliteClient.layerMemory()));
const freshWorkspaceLayer = it.layer(Layer.mergeAll(NodeSqliteClient.layerMemory()));
const occurredAt = "2026-12-05T10:00:00.000Z";

const insertProject = (sql: SqlClient.SqlClient, projectId: string, spaceId: string | null) =>
  sql`
    INSERT INTO projection_projects (
      project_id, title, workspace_root, scripts_json, created_at, updated_at, space_id
    ) VALUES (${projectId}, ${projectId}, ${`/work/${projectId}`}, '[]', ${occurredAt},
      ${occurredAt}, ${spaceId})
  `;

const insertEvent = (
  sql: SqlClient.SqlClient,
  input: {
    readonly eventId: string;
    readonly streamId: string;
    readonly streamVersion: number;
    readonly type: string;
    readonly payload: unknown;
  },
) =>
  sql`
    INSERT INTO orchestration_events (
      event_id, aggregate_kind, stream_id, stream_version, event_type,
      occurred_at, command_id, actor_kind, payload_json, metadata_json
    ) VALUES (
      ${input.eventId}, ${input.type.startsWith("space.") ? "space" : "project"},
      ${input.streamId}, ${input.streamVersion}, ${input.type}, ${occurredAt},
      ${`command-${input.eventId}`}, 'user', ${JSON.stringify(input.payload)}, '{}'
    )
  `;

existingSpaceLayer("148_RequireProjectSpace with an active Space", (it) => {
  it.effect("files unassigned projects into the first active Space without losing data", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* runMigrations({ toMigrationInclusive: 147 });

      yield* sql`
        INSERT INTO projection_spaces (
          space_id, name, icon, sort_order, created_at, updated_at, deleted_at
        ) VALUES
          ('space-a', 'Work', 'bag', 0, ${occurredAt}, ${occurredAt}, NULL),
          ('space-b', 'Side', 'star', 1, ${occurredAt}, ${occurredAt}, NULL)
      `;
      yield* insertProject(sql, "project-unassigned", null);
      yield* insertProject(sql, "project-side", "space-b");
      yield* insertEvent(sql, {
        eventId: "event-created-unassigned",
        streamId: "project-unassigned",
        streamVersion: 1,
        type: "project.created",
        payload: {
          projectId: "project-unassigned",
          title: "project-unassigned",
          workspaceRoot: "/work/project-unassigned",
          defaultModelSelection: null,
          scripts: [],
          createdAt: occurredAt,
          updatedAt: occurredAt,
        },
      });
      yield* insertEvent(sql, {
        eventId: "event-created-side",
        streamId: "project-side",
        streamVersion: 1,
        type: "project.created",
        payload: {
          projectId: "project-side",
          title: "project-side",
          workspaceRoot: "/work/project-side",
          defaultModelSelection: null,
          scripts: [],
          spaceId: "space-b",
          createdAt: occurredAt,
          updatedAt: occurredAt,
        },
      });
      yield* insertEvent(sql, {
        eventId: "event-meta-null",
        streamId: "project-unassigned",
        streamVersion: 2,
        type: "project.meta-updated",
        payload: { projectId: "project-unassigned", spaceId: null, updatedAt: occurredAt },
      });
      yield* insertEvent(sql, {
        eventId: "event-space-deleted",
        streamId: "space-gone",
        streamVersion: 1,
        type: "space.deleted",
        payload: { spaceId: "space-gone", deletedAt: occurredAt },
      });

      yield* runMigrations();

      assert.deepStrictEqual(
        yield* sql`SELECT project_id, space_id FROM projection_projects ORDER BY project_id`,
        [
          { project_id: "project-side", space_id: "space-b" },
          { project_id: "project-unassigned", space_id: "space-a" },
        ],
      );
      assert.strictEqual(
        (yield* sql`SELECT COUNT(*) AS count FROM projection_spaces`)[0]?.count,
        2,
        "an existing active Space is reused instead of creating General",
      );

      const events = yield* sql<{
        eventId: string;
        type: string;
        payloadJson: string;
      }>`
        SELECT event_id AS "eventId", event_type AS type, payload_json AS "payloadJson"
        FROM orchestration_events
      `;
      const byId = new Map(events.map((event) => [event.eventId, event]));
      const created = yield* Schema.decodeUnknownEffect(ProjectCreatedPayload)(
        JSON.parse(byId.get("event-created-unassigned")!.payloadJson),
      );
      assert.strictEqual(created.spaceId, "space-a");
      const meta = yield* Schema.decodeUnknownEffect(ProjectMetaUpdatedPayload)(
        JSON.parse(byId.get("event-meta-null")!.payloadJson),
      );
      assert.strictEqual(meta.spaceId, "space-a");
      const deleted = yield* Schema.decodeUnknownEffect(SpaceDeletedPayload)(
        JSON.parse(byId.get("event-space-deleted")!.payloadJson),
      );
      assert.strictEqual(deleted.spaceId, "space-gone", "the payload keeps the original spaceId");
      assert.strictEqual(
        (
          JSON.parse(byId.get("event-space-deleted")!.payloadJson) as {
            readonly reassignSpaceId?: string;
          }
        ).reassignSpaceId,
        "space-a",
        "replay files the deleted Space's projects into a real Space",
      );

      // Re-running the migration is a no-op once nothing is missing.
      const before =
        yield* sql`SELECT sequence, event_id FROM orchestration_events ORDER BY sequence`;
      yield* requireProjectSpace;
      assert.deepStrictEqual(
        yield* sql`SELECT sequence, event_id FROM orchestration_events ORDER BY sequence`,
        before,
      );
    }),
  );
});

freshWorkspaceLayer("148_RequireProjectSpace without any Space", (it) => {
  it.effect("creates a replayable General Space when the workspace has none", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* runMigrations({ toMigrationInclusive: 147 });

      yield* insertProject(sql, "project-first", null);
      yield* insertEvent(sql, {
        eventId: "event-first-created",
        streamId: "project-first",
        streamVersion: 1,
        type: "project.created",
        payload: {
          projectId: "project-first",
          title: "project-first",
          workspaceRoot: "/work/project-first",
          defaultModelSelection: null,
          scripts: [],
          createdAt: occurredAt,
          updatedAt: occurredAt,
        },
      });

      yield* runMigrations();

      const spaces = yield* sql<{
        spaceId: string;
        name: string;
      }>`SELECT space_id AS "spaceId", name FROM projection_spaces`;
      assert.strictEqual(spaces.length, 1);
      assert.strictEqual(spaces[0]!.name, "General");

      const spaceEvents = yield* sql<{ payloadJson: string }>`
        SELECT payload_json AS "payloadJson"
        FROM orchestration_events
        WHERE event_type = 'space.created'
      `;
      assert.strictEqual(spaceEvents.length, 1);
      const space = yield* Schema.decodeUnknownEffect(SpaceCreatedPayload)(
        JSON.parse(spaceEvents[0]!.payloadJson),
      );
      assert.strictEqual(space.spaceId, spaces[0]!.spaceId);
      assert.strictEqual(space.name, "General");

      const project = yield* sql<{ spaceId: string }>`
        SELECT space_id AS "spaceId" FROM projection_projects WHERE project_id = 'project-first'
      `;
      assert.strictEqual(project[0]?.spaceId, space.spaceId);
      const created = yield* Schema.decodeUnknownEffect(ProjectCreatedPayload)(
        JSON.parse(
          (yield* sql<{ payloadJson: string }>`
              SELECT payload_json AS "payloadJson"
              FROM orchestration_events
              WHERE event_id = 'event-first-created'
            `)[0]!.payloadJson,
        ),
      );
      assert.strictEqual(created.spaceId, space.spaceId);
    }),
  );
});
