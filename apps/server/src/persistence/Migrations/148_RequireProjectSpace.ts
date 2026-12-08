/**
 * Makes a Space mandatory for every project.
 *
 * Void used to be a virtual bucket: `projection_projects.space_id = NULL` meant
 * "unassigned". The read model now requires a real Space, so this migration gives every
 * unassigned project a home and makes the event journal agree:
 *
 * - reuses the first active Space, or creates the workspace's initial "General" Space
 *   (with a real `space.created` event so replay reproduces it);
 * - rewrites `project.created` / `project.meta-updated` payloads whose `spaceId` is
 *   missing or null to that Space;
 * - gives historical `space.deleted` payloads a `reassignSpaceId` so replay files their
 *   projects into a Space instead of clearing the assignment;
 * - backfills the projection rows directly, because the projectors' cursors are already
 *   past the rewritten events.
 *
 * Forward-only and re-runnable: the whole migration is a no-op once nothing is missing,
 * and it reuses a Space a partially completed run left behind instead of creating another.
 */
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/unstable/sql/SqlClient";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  const missing = yield* sql<{ readonly count: number }>`
    SELECT (
      (SELECT COUNT(*) FROM projection_projects WHERE space_id IS NULL) +
      (
        SELECT COUNT(*) FROM orchestration_events
        WHERE (
          event_type = 'project.created'
          AND (
            json_type(payload_json, '$.spaceId') IS NULL
            OR json_type(payload_json, '$.spaceId') = 'null'
          )
        ) OR (
          event_type = 'project.meta-updated'
          AND json_type(payload_json, '$.spaceId') = 'null'
        ) OR (
          event_type = 'space.deleted'
          AND json_type(payload_json, '$.reassignSpaceId') IS NULL
        )
      )
    ) AS count
  `;
  if ((missing[0]?.count ?? 0) === 0) {
    return;
  }

  const active = yield* sql<{ readonly spaceId: string }>`
    SELECT space_id AS "spaceId"
    FROM projection_spaces
    WHERE deleted_at IS NULL
    ORDER BY sort_order ASC, space_id ASC
    LIMIT 1
  `;
  let targetSpaceId = active[0]?.spaceId;

  if (targetSpaceId === undefined) {
    targetSpaceId = `space-${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    const nextSortOrder = yield* sql<{ readonly nextSortOrder: number }>`
      SELECT COALESCE(MAX(sort_order) + 1, 0) AS "nextSortOrder" FROM projection_spaces
    `;
    const sortOrder = nextSortOrder[0]?.nextSortOrder ?? 0;

    yield* sql`
      INSERT INTO projection_spaces (
        space_id, name, icon, sort_order, created_at, updated_at, deleted_at
      ) VALUES (
        ${targetSpaceId}, 'General', 'bag', ${sortOrder}, ${now}, ${now}, NULL
      )
    `;
    yield* sql`
      INSERT INTO orchestration_events (
        event_id,
        aggregate_kind,
        stream_id,
        stream_version,
        event_type,
        occurred_at,
        command_id,
        causation_event_id,
        correlation_id,
        actor_kind,
        payload_json,
        metadata_json
      ) VALUES (
        ${`space-created-${targetSpaceId}`},
        'space',
        ${targetSpaceId},
        1,
        'space.created',
        ${now},
        NULL,
        NULL,
        NULL,
        'server',
        json_object(
          'spaceId', ${targetSpaceId},
          'name', 'General',
          'icon', 'bag',
          'sortOrder', ${sortOrder},
          'createdAt', ${now},
          'updatedAt', ${now}
        ),
        json_object('persistedEventSchemaVersion', 1)
      )
    `;
  }

  yield* sql`
    UPDATE orchestration_events
    SET payload_json = json_set(payload_json, '$.spaceId', ${targetSpaceId})
    WHERE event_type = 'project.created'
      AND (
        json_type(payload_json, '$.spaceId') IS NULL
        OR json_type(payload_json, '$.spaceId') = 'null'
      )
  `;
  yield* sql`
    UPDATE orchestration_events
    SET payload_json = json_set(payload_json, '$.spaceId', ${targetSpaceId})
    WHERE event_type = 'project.meta-updated'
      AND json_type(payload_json, '$.spaceId') = 'null'
  `;
  yield* sql`
    UPDATE orchestration_events
    SET payload_json = json_set(payload_json, '$.reassignSpaceId', ${targetSpaceId})
    WHERE event_type = 'space.deleted'
      AND json_type(payload_json, '$.reassignSpaceId') IS NULL
  `;

  yield* sql`
    UPDATE projection_projects
    SET space_id = ${targetSpaceId}
    WHERE space_id IS NULL
  `;
});
