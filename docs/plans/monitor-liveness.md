# Monitor board and thread liveness

**Status:** phases 1–4 implemented (shared rules, server read, Activity row
badges, and the Monitor route with its bounded tool/failure report). UI changes
were explicitly authorized.

## Summary

Loupe answers one question across many T3 agents: who is running, who is stuck,
who needs the user, and how full each context window is. Fhra already records
everything needed for that answer, and its Activity sidebar already ranks
waiting, unread, and working threads. What is missing is a live liveness signal
and a wide surface that shows every running agent and subagent at once.

Build it in two layers:

1. **Thread liveness** — one shared derivation with fixed thresholds, fed by the
   existing `projection_thread_sessions.last_progress_at` and
   `projection_thread_active_tools` rows. Add the badges to Activity first.
2. **Monitor** — a full-width route that reuses the Activity thread model and
   row helpers, adds context meters, and reports live counts at the top. Opened
   from Activity and the command palette; no new rail item in the first release.

No migration is required. No new recovery behavior is introduced.

## Goals

- Show quiet, stalled, slow-tool, delegating, and waiting states for every
  running thread, including provider-native subagents.
- Let the user reach the next thread that needs an answer without hunting the
  sidebar.
- Show context pressure per row, using the existing context-window derivation.
- Degrade honestly: a missing timestamp is not "stalled", and a failed poll is
  not zero agents.

## Non-goals

- No automatic nudges, interrupts, or re-dispatch. The existing managed-worker
  health ladder in `apps/server/src/projectAgent/workerHealth.ts` stays the only
  component allowed to intervene.
- No tool-call rate, tokens-today, or failed-call tiles in the first release.
  Those need durable tool aggregation and are a separate report.
- No remote-workspace fan-out in the first release. Remote rows keep their shell
  status and say that live data is unavailable.
- No new persistence, no new tables, no schema change.

## Current state

| Capability         | Existing implementation                                                                        | Gap                                       |
| ------------------ | ---------------------------------------------------------------------------------------------- | ----------------------------------------- |
| Status per thread  | `ThreadStatusPill` and `resolveThreadStatusPill` in `apps/web/src/components/Sidebar.logic.ts` | No time-based liveness                    |
| Priority ranking   | `apps/web/src/components/SidebarActivityView.logic.ts`                                         | No quiet/stalled tiers                    |
| Subagent families  | `groupSidebarThreadFamilies`, `groupActivityChildFamilies`, `SidebarChildThreadsChip`          | No all-agents view                        |
| Context meter      | `apps/web/src/lib/contextWindow.ts`, `ContextWindowMeter.tsx`                                  | Only on thread detail                     |
| Progress timestamp | `OrchestrationSession.lastProgressAt`, written by `ProviderRuntimeIngestion`                   | Mapped and polled; badges ship in Phase 3 |
| In-flight tools    | `projection_thread_active_tools`                                                               | Exposed by the liveness RPC, not shell    |
| Pending requests   | `projection_threads.pending_approval_count`, `pending_user_input_count`                        | Shown per row, no aggregate               |
| Existing recovery  | `workerHealth.ts` (quiet 10m, tool 45m, waiting 5m)                                            | Presentation only; do not duplicate       |

The Activity surface already covers most of Loupe's list behavior: scopes, child
families, folding, priority, and a "next needing attention" action. The Monitor
must extend that model, not fork it.

## Product design

### Surfaces

| Release | Surface                          | Entry                                                        |
| ------- | -------------------------------- | ------------------------------------------------------------ |
| 1       | Liveness badges on Activity rows | Existing Activity view, no new control                       |
| 2       | Monitor route                    | "Live" button in the Activity header and the command palette |

Monitor route: `apps/web/src/routes/_chat.monitor.tsx`, path `/monitor`; let the
route generator update `routeTree.gen.ts` rather than editing it by hand. Do not
add a rail item until the surface has usage; the rail already carries 14
destinations. Do not register a default keyboard shortcut in the first release;
expose an "Open Monitor" command only.

### Header

Four compact tiles, reusing `StatTileGrid` from `@fhra/profile-ui/sections`:

| Tile            | Value                                               |
| --------------- | --------------------------------------------------- |
| Active          | Sessions in `starting` or `running`                 |
| Waiting on you  | Rows with pending approvals or pending user input   |
| Quiet / stalled | Rows in those liveness states                       |
| Peak context    | Highest `usedPercentage` among visible running rows |

Zero values stay visually secondary. A missing value shows `—` with the reason,
not `0%`. A failed poll keeps the last values and adds `stale 6s`; three
consecutive failures make the whole header read `Live data unavailable`.

### Scopes and ordering

Scopes are a compact segmented control plus a project menu:

| Scope            | Contents                                                                          |
| ---------------- | --------------------------------------------------------------------------------- |
| Active (default) | Running, starting, waiting, quiet, and stalled threads; children of those threads |
| Waiting          | Threads with a pending approval or user input                                     |
| All              | Every non-archived thread in the Activity model, including settled rows           |

An optional project filter uses the existing project list and `Menu`. Scope
choice is session storage under `fhra:monitor:scope:v1`; do not add an app
setting in the first release.

Ordering is deterministic:

1. Waiting, oldest pending first.
2. Stalled, longest quiet first.
3. Quiet, longest quiet first.
4. Slow tool, oldest tool first.
5. Running, most recent progress first.
6. Starting.
7. Inactive rows by existing Activity recency.

Ties break on thread id, matching the existing Activity comparators.

### Rows

Each top-level thread is one row; subagents indent under it. Reuse the existing
status pill, provider icon, project label, and PR chips. Add only the trailing
liveness cell and a compact context meter.

| Column  | Content                                                                  |
| ------- | ------------------------------------------------------------------------ |
| Status  | Existing pill plus liveness glyph and duration                           |
| Agent   | Provider icon, title, subagent nickname or role                          |
| Now     | Latest activity summary for active rows, truncated to 160 characters     |
| Context | `deriveContextWindowMeterDisplay` compact label, warm at 75%, hot at 90% |
| Waiting | Pending count and oldest wait when available                             |

Rows that are not running keep their existing status and show `—` for Now and
Context unless a recent context snapshot exists.

### Liveness states

| State      | Condition                                               | Row text                         |
| ---------- | ------------------------------------------------------- | -------------------------------- |
| waiting    | Pending approval or user input                          | `◆ Needs you · 4m`               |
| slow-tool  | Running with an in-flight tool for ≥ 5m                 | `△ Tool · 6m`                    |
| delegating | Running with a running child or pending background work | `⋯ 2 subagents`                  |
| stalled    | Running, no in-flight tool, no progress for ≥ 8m        | `◌ Stalled · 8m`                 |
| quiet      | Running, no in-flight tool, no progress for ≥ 2m        | `◌ Quiet · 4m`                   |
| working    | Running with progress inside the quiet window           | `Running · 2m`                   |
| starting   | Session is starting                                     | `Starting`                       |
| inactive   | Any non-running session status                          | Existing pill, no liveness glyph |

Precedence is top to bottom. An in-flight tool counts as activity for as long as
it runs, so a 12-minute test suite never reads as quiet. An agent waiting on its
own subagents is delegating, not stalled. A pending request always wins.

Thresholds live in one module and are not user-configurable in the first
release:

```ts
export const AGENT_LIVENESS_QUIET_MS = 2 * 60_000;
export const AGENT_LIVENESS_STALLED_MS = 8 * 60_000;
export const AGENT_LIVENESS_SLOW_TOOL_MS = 5 * 60_000;
```

These are informational. `WORKER_STUCK_RUNNING_QUIET_MS` (10m) and
`WORKER_TOOL_OVERTIME_MS` (45m) remain authoritative for recovery. Do not import
the recovery thresholds into the badge or change recovery timing to make the two
agree.

`lastProgressAt` is written at most once per thread per 15 seconds, so every
duration has ±15s granularity. If the field is absent (an older server), the row
shows `Running` with no duration and is never marked quiet or stalled.

### Subagents and folding

- Keep running children, waiting children, and the three latest finishes from the
  last 3 hours visible.
- Fold the rest into one row: `27 earlier · 2 failed`; expanding shows them in
  place. Reuse `splitActivityFamilyChildren` and the existing disclosure motion.
- Top-level threads never fold.
- If a child is active but its parent is outside the current scope, show the
  child as a root with a small `subagent of …` label. Do not duplicate it under
  the parent when the parent is present.

### Needs-you navigation

- `n` selects the next waiting row, wrapping at the end; it never selects a
  quiet or stalled row.
- `Enter` opens the selected thread in the normal chat route and leaves Monitor.
- `j` / `k` move selection; `Escape` clears it.
- Ignore shortcuts while focus is in an input, textarea, or contenteditable.
- Announce the waiting count with `aria-live="polite"` only when the count
  changes, not on every timer tick.

### Empty, error, and stale states

| Case                 | Message                                                              |
| -------------------- | -------------------------------------------------------------------- |
| No active threads    | "Nothing is running. Idle threads are under All." with a link to All |
| No waiting threads   | Waiting scope: "No agent is waiting on you."                         |
| Liveness poll fails  | Keep last rows; `Live data stale 6s` in the header                   |
| Server lacks the RPC | Monitor still renders shell rows; liveness cells read `Unavailable`  |
| Remote workspace row | `Live data unavailable for this workspace`                           |

Never render a failed read as zero counts.

## Contracts and data

### Shared liveness derivation

New file: `packages/shared/src/agentLiveness.ts`, exported as
`@fhra/shared/agentLiveness` in `packages/shared/package.json`.

```ts
export interface AgentLivenessInput {
  readonly sessionStatus: OrchestrationSessionStatus | null;
  readonly lastProgressAt: string | null;
  readonly activeToolStartedAt: string | null;
  readonly pendingRequestCount: number;
  readonly runningChildCount: number;
  readonly pendingBackgroundWorkCount: number;
  readonly nowMs: number;
}

export interface AgentLiveness {
  readonly state:
    | "waiting"
    | "slow-tool"
    | "delegating"
    | "stalled"
    | "quiet"
    | "working"
    | "starting"
    | "inactive";
  readonly quietForMs: number | null;
  readonly toolForMs: number | null;
}

export function deriveAgentLiveness(input: AgentLivenessInput): AgentLiveness;
```

Rules:

- Clamp negative durations to zero.
- Treat unparseable timestamps as absent.
- `pendingRequestCount > 0` returns `waiting` before any clock rule.
- `runningChildCount > 0` or `pendingBackgroundWorkCount > 0` returns `delegating`
  before the quiet ladder.
- A non-running or null session returns `inactive` (or `starting`).
- Missing `lastProgressAt` returns `working` with `quietForMs: null`.

### RPC

New method: `orchestration.getThreadLiveness` in
`packages/contracts/src/orchestration.ts`, registered as
`WsOrchestrationGetThreadLivenessRpc` in `packages/contracts/src/rpc.ts`.
Schemas live beside the activity schemas in `packages/contracts/src/orchestration.ts`
so the session/activity literals stay in one module and no import cycle forms.

```ts
export const OrchestrationGetThreadLivenessInput = Schema.Struct({
  threadIds: Schema.Array(ThreadId).check(Schema.isMaxLength(200)),
});

export const OrchestrationThreadLivenessActivity = Schema.Struct({
  kind: TrimmedNonEmptyString,
  summary: TrimmedNonEmptyString.check(Schema.isMaxLength(160)),
  tone: OrchestrationThreadActivityTone,
  createdAt: IsoDateTime,
});

export const OrchestrationThreadLivenessRow = Schema.Struct({
  threadId: ThreadId,
  sessionStatus: Schema.NullOr(OrchestrationSessionStatus),
  lastActivityAt: Schema.NullOr(IsoDateTime),
  lastProgressAt: Schema.NullOr(IsoDateTime),
  activeToolStartedAt: Schema.NullOr(IsoDateTime),
  activeToolCount: NonNegativeInt,
  pendingApprovalCount: NonNegativeInt,
  pendingUserInputCount: NonNegativeInt,
  /** Children whose session is starting or running; a parent of one is delegating. */
  runningChildCount: NonNegativeInt,
  /** Newest 2 context-window or compaction activities, payload detail stripped. */
  contextActivities: Schema.Array(OrchestrationThreadActivity).check(Schema.isMaxLength(2)),
  /** Newest user-visible activity, for the Now column. */
  latestActivity: Schema.NullOr(OrchestrationThreadLivenessActivity),
});

export const OrchestrationGetThreadLivenessResult = Schema.Struct({
  generatedAt: IsoDateTime,
  rows: Schema.Array(OrchestrationThreadLivenessRow),
});
```

The RPC is a read. Classify it as `standard` in
`packages/shared/src/wsRequestClass.ts` (the default) and add it to the
admission test's cases if the classification ever changes.

### Query

New server service: `apps/server/src/threadLiveness.ts`, modeled on
`recapStats.ts` (`ServiceMap.Service`, `SqlClient`, a `Live` layer).

One transaction, two queries:

1. **Rows.** For the requested thread ids, join
   `projection_threads` (`pending_*_count`, `parent_thread_id`, `title`,
   `model_selection_json`) to `projection_thread_sessions`
   (`status`, `last_activity_at`, `last_progress_at`) and aggregate
   `projection_thread_active_tools` (`MIN(started_at)`, `COUNT(*)`).
2. **Activity tails.** For the same ids, a windowed query over
   `projection_thread_activities`:
   - newest 2 rows whose kind is `context-window.updated`,
     `context-window.configured`, or `context-compaction`;
   - newest row of any other kind for the Now column.

Strip `detail` and `data` from context payloads with `json_remove` before
serializing. The Now summary is already the user-visible activity summary; cap it
at 160 characters server-side.

Missing thread ids are omitted from the result, not returned as zero rows. The
client keeps its shell row and shows `Unavailable` for that thread.

Ordering is client-side so the poll stays a pure read and the comparator remains
one implementation.

### Polling

- Web hook: `apps/web/src/hooks/useThreadLiveness.ts`, backed by TanStack Query
  with key `["server", "threadLiveness", sortedThreadIds]`.
- Interval: 3000ms while the surface is visible and the document is not hidden;
  `refetchIntervalInBackground: false`.
- Do not poll when no visible row is running, starting, or waiting.
- Keep the last successful result on failure; a failed poll never renders as
  zero agents. The query is disabled for an empty id set.
- A separate 15s tick from `useNowMs` updates badge durations without re-querying.
- Request only rendered rows (after folding), not every thread in scope. Cap at
  200 ids; the list shows `200 more` beyond that.

### Mapping into the web model

`lastActivityAt` and `lastProgressAt` live on `ThreadSession` in
`apps/web/src/types.ts` and are carried through `normalizeThreadSession` in
`apps/web/src/storeNormalization.ts`. This is a shell-snapshot mapping change
only; it does not make the values live without the poll.

Activity badges read the polled RPC row directly. The session timestamps remain
available for the Monitor's context and Now columns, which can pass
`contextActivities` through `deriveLatestContextWindowState`; describe
them with a structural `ContextWindowActivity` type in
`apps/web/src/lib/contextWindow.ts` so the RPC payload can reuse the derivation
without constructing full `OrchestrationThreadActivity` objects.

## Implementation plan

### Phase 1: shared rules (implemented)

- `packages/shared/src/agentLiveness.ts` with the `@fhra/shared/agentLiveness`
  subpath export.
- `agentLiveness.test.ts` covers every state, precedence, exact thresholds,
  missing timestamps, future timestamps, and non-running sessions.
- No UI, no RPC.

### Phase 2: server read (implemented)

- Contract schemas and `orchestration.getThreadLiveness` live in
  `packages/contracts/src/orchestration.ts`; the RPC is registered in
  `packages/contracts/src/rpc.ts` and tagged in `packages/contracts/src/ws.ts`.
  The method is `standard` class by default (`classifyWsRequest`).
- `apps/server/src/threadLiveness.ts` is registered in
  `apps/server/src/serverLayers.ts` and handled in `apps/server/src/wsRpc.ts`.
- `threadLiveness.test.ts` covers rows, missing ids, null sessions, multiple
  active tools, pending counts, running children, context tail order, stripped
  payload detail, and Now summary truncation.
- The activity tail uses two index-bounded lookups per thread against
  `idx_projection_thread_activities_thread_created`; no migration was needed.
  `EXPLAIN QUERY PLAN` on a large seeded database is still worth a follow-up
  measurement as described above.

### Phase 3: Activity badges (implemented)

- `lastProgressAt` / `lastActivityAt` are on the web session model and survive
  `normalizeThreadSession` equality checks.
- `apps/web/src/lib/threadLiveness.ts` maps a server row to a compact badge:
  `Needs you`, `Tool · Nm`, `Delegating`, `Stalled · Nm`, `Quiet · Nm`. The row
  already shows running/starting, so those states render no badge; a row with no
  progress timestamp also renders no badge.
- The poll is gated by `isThreadLivenessPollCandidate`: running/starting
  sessions, pending approvals or input, and live tail work. `SidebarActivityView`
  requests only rendered, non-external candidate ids, keeps the last successful
  result on failure, and uses one 15s `useNowMs` tick for durations.
- No new Priority tier: Priority keeps waiting/unread/working. Quiet and stalled
  are row labels, not a ranking change.
- Browser test: quiet, stalled, slow-tool, waiting, and no-timestamp rows, plus
  the request-id assertion that only candidates are polled.

### Phase 4: Monitor route

- Add `apps/web/src/routes/_chat.monitor.tsx` and the route component.
  ✅ Implemented in `apps/web/src/components/monitor/MonitorView.tsx`.
- Reuse `buildActivityViewModel`, `groupSidebarThreadFamilies`,
  `splitActivityFamilyChildren`, `resolveThreadStatusPill`,
  `ContextWindowMeter`, `ThreadRunningSpinner`, `ProviderIcon`, `StatTileGrid`,
  and the disclosure motion. ✅ Extracted the pure model into
  `monitorView.logic.ts` (`filterMonitorThreads`, `orderMonitorRows`,
  `foldMonitorChildren`, `buildMonitorTiles`).
- Add the "Live" header action in Activity and the command-palette entry.
  ✅ Activity header opens Monitor; command palette has an "Open Monitor" action.
- Add browser tests for scope, ordering, folding, `n` / `Enter`, stale header,
  unavailable liveness, empty states, and narrow viewport. ✅ Covered by
  `monitorView.logic.test.ts` and `MonitorView.browser.tsx` (including a 390px
  viewport case).
- Bounded tool/failure report over durable `tool.completed` activities
  (`apps/server/src/toolReport.ts`, shown on `/monitor` for the last 24h).
- No new rail item, no default shortcut.

Run the focused web suite while iterating, then `bun run fmt:check`,
`bun run lint`, `bun run typecheck`, and the affected Vitest files. Add the server
suite for Phase 2.

## Performance and correctness

| Risk                 | Mitigation                                                                   |
| -------------------- | ---------------------------------------------------------------------------- |
| Poll load            | 3s, visible only, idle short-circuit, max 200 ids, one transaction           |
| Payload size         | 2 context rows, one Now summary, payload detail stripped; hard cap 128 KiB   |
| Activity table scan  | Existing `(thread_id, created_at)` index; verify plan before adding an index |
| Stale timestamps     | 15s write throttle documented in the UI copy; absent timestamp means unknown |
| Double counting      | Children are rendered once, under the parent when present                    |
| Remote hosts         | Local only in v1; explicit unavailable label                                 |
| Provider differences | No exit-code or failure inference; only session/tool/pending signals         |
| Recovery coupling    | No imports from `workerHealth.ts`; no commands dispatched                    |

## Privacy

- No prompt, message text, file content, or command output is added to the RPC.
- `latestActivity.summary` is already shown in the transcript; cap it and keep it
  out of logs.
- Context payloads carry token counts and model names only; `detail` and `data`
  are removed.
- Monitor data is user-visible local state. It is never included in Beta
  diagnostics, which remain allowlist-only and Beta-only.

## Open decisions

- Default scope: recommended **Active**. "All" keeps settled history one click
  away.
- Entry: recommended **Activity header + command palette**, not a rail item.
- Thresholds: recommended **2m / 8m / 5m**. They are informational and sit below
  the existing 10m recovery nudge, so the badge warns before the coordinator
  acts.
- If the full page proves redundant with Activity, stop after Phase 3. The shared
  rules and RPC remain useful for the sidebar and future reports.
