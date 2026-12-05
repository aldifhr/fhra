/**
 * Retires the side-chat feature from the event journal and projection schema.
 *
 * The two side-chat-only events become timestamp-preserving metadata events so replay,
 * stream versions, and reconnect cursors keep their original shape. Thread identity fields
 * are removed from every payload before their projection columns are dropped. Historical
 * side-chat conversations remain ordinary threads.
 *
 * Forward-only and re-runnable: every step checks whether it still applies.
 */
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/unstable/sql/SqlClient";

import { columnExists } from "./schemaHelpers.ts";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  yield* sql`
    UPDATE orchestration_events
    SET event_type = 'thread.meta-updated',
        payload_json = json_object(
          'threadId', stream_id,
          'updatedAt', COALESCE(
            json_extract(payload_json, '$.lastActivityAt'),
            json_extract(payload_json, '$.expiredAt'),
            occurred_at
          )
        )
    WHERE event_type IN ('thread.sidechat-activity-recorded', 'thread.sidechat-expired')
  `;

  yield* sql`
    UPDATE orchestration_events
    SET payload_json = json_remove(
      payload_json,
      '$.sidechatSourceThreadId',
      '$.sidechatContext',
      '$.sidechatLastActivityAt',
      '$.sidechatExpiredAt'
    )
    WHERE event_type = 'thread.created'
      AND json_valid(payload_json)
      AND (
        json_type(payload_json, '$.sidechatSourceThreadId') IS NOT NULL
        OR json_type(payload_json, '$.sidechatContext') IS NOT NULL
        OR json_type(payload_json, '$.sidechatLastActivityAt') IS NOT NULL
        OR json_type(payload_json, '$.sidechatExpiredAt') IS NOT NULL
      )
  `;

  if (yield* columnExists(sql, "projection_threads", "sidechat_source_thread_id")) {
    yield* sql`ALTER TABLE projection_threads DROP COLUMN sidechat_source_thread_id`;
  }
  if (yield* columnExists(sql, "projection_threads", "sidechat_context_json")) {
    yield* sql`ALTER TABLE projection_threads DROP COLUMN sidechat_context_json`;
  }
  if (yield* columnExists(sql, "projection_threads", "sidechat_last_activity_at")) {
    yield* sql`ALTER TABLE projection_threads DROP COLUMN sidechat_last_activity_at`;
  }
  if (yield* columnExists(sql, "projection_threads", "sidechat_expired_at")) {
    yield* sql`ALTER TABLE projection_threads DROP COLUMN sidechat_expired_at`;
  }
});
