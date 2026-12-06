# Role-based hub orchestrator

Status: **Implemented: routing, chat bot mentions, gateway enforcement, one bot roster, and bot badges. The roster is presented as the Hub's bots; `roleId` remains the wire field.**
Scope: the Hub's bots (CTO, Frontend, Backend, Designer, QA defaults) on top of Hubs.
Non-goal: replacing Hubs, goals, automations, or provider adapters.

## Implementation status (2026-12-05)

Shipped in this change:

- `HubRole` / `HubRoleRoster` contracts and `ProjectAgentWorkerRouting.roles`;
- built-in `DEFAULT_HUB_ROLES` roster (opt-in seed, never reseeded automatically);
- `roleId` on the thread creation spec, Hub work record and Hub work item;
- server-side roster validation, repository-scope validation, and frozen-role replay;
- coordinator roster section and worker role-brief section in the context packet;
- `roleId` on `fhra_create_thread` / `fhra_create_threads`;
- `readOnly` / `allowedCapabilities` on `HubRole`, frozen per task as
  `HubWorkRecord.roleCapabilities`, and enforced at the gateway request boundary;
- frozen `roleLabel` per task so cards render without the current roster;
- Hub settings → General → **Roles** editor (label, id, kind, brief, read-only, add/remove,
  use defaults) with client validation mirroring the server roster rules;
- role label on Hub task cards and on Hub worker thread rows;
- coordinator-chat `@role` mentions (`@Frontend ...`) become a host-policy routing
  directive in the next coordinator packet; the coordinator still creates the card;
- the coordinator composer autocompletes the Hub's worker roster after `@` and inserts the
  literal `@Role` text the server parser expects;
- the Designer role answers layout requests with exactly three concrete options in one
  `fhra_show_visual` `design-options` block (A/B/C wireframe variants), and repeats the
  recommendation in its result summary;
- a worker's published visuals are mirrored onto its Hub task card
  (`HubWorkItem.visuals`), and a card choice sends the selection to that worker
  thread with the thread's own model and modes.

Not shipped yet (still per the sections below):

- role default model/approval mode;
- dependency-gated QA handoffs.

## 1. Summary

Today a Hub has one coordinator and N ad-hoc worker threads. A worker's "role" exists only
as prose in its brief; nothing durable records it, nothing validates it, and nothing scopes
it. This spec makes role a first-class, server-owned policy profile:

- one **coordinator role** (CTO) bound to the existing coordinator thread;
- a fixed roster of **worker roles** (Frontend, Backend, Designer, QA) configured per Hub;
- every delegated task carries an optional `roleId` frozen with the task decision;
- the role changes the worker's context packet, default model/effort, and **maximum**
  capability — never beyond what the user already authorized.

The backend shipped first; the Roles editor and role badges in §9 now ship with it under the
user's explicit UI authorization.

## 2. Current model (verified)

| Piece                | Location                                                  | Fact                                                                                          |
| -------------------- | --------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Thread creation spec | `packages/contracts/src/agentGateway.ts`                  | `FhraCreateThreadSpec` has `taskKey`, `routingReason`, no role                                |
| Hub work record      | `packages/contracts/src/hubWork.ts`                       | `creationSpec` spreads the thread spec; JSON stored in `project_agent_work_items.record_json` |
| Hub config           | `packages/contracts/src/projectAgent.ts`                  | `ProjectAgentConfig.workerRouting` persists in `worker_routing_json`                          |
| Routing              | `apps/server/src/projectAgent/hubWorkService.ts`          | freezes `taskKey` + fingerprint, rejects plan drift                                           |
| Context packet       | `apps/server/src/projectAgent/hubContextPacket.ts`        | only `coordinator` / `worker` / `group-member` roles                                          |
| Playbook             | `apps/server/src/projectAgent/projectBotPlaybook.ts`      | coordinator behavior is fixed prose                                                           |
| Principal            | `apps/server/src/projectAgent/principal.ts`               | `coordinator` / `worker` / `group-member` / `unmanaged`                                       |
| Coordinator flow     | `docs/hubs.md`                                            | monitoring, queue, retries already server-owned                                               |
| Goal dependencies    | `109_ProjectAgent.ts` (`project_agent_task_dependencies`) | dependency table exists for goal tasks, **not wired to Hub work items**                       |

Consequences:

- Adding `roleId` to `HubWorkRecord` needs **no SQL migration**: the record is `record_json`.
- Adding `roles` to `workerRouting` needs **no new column**: `worker_routing_json` already
  stores an arbitrary JSON object; the schema only gains an optional field.
- Anything that changes task admission or card rendering does touch shared behavior and
  must stay additive for records written before roles existed.

## 3. Role model

### 3.1 Contracts (`packages/contracts`)

```ts
export const HUB_ROLE_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,31}$/;
export const HUB_ROLES_MAX = 8;
export const HUB_ROLE_BRIEF_MAX = 2_000;

export const HubRoleKind = Schema.Literals(["coordinator", "worker"]);

export const HubRole = Schema.Struct({
  id: TrimmedNonEmptyString, // "cto" | "frontend" | "backend" | "designer" | "qa"
  label: TrimmedNonEmptyString, // "CTO", "Frontend"
  kind: HubRoleKind,
  brief: Schema.String, // role policy, injected as host policy
  defaultModelSelection: Schema.optional(ModelSelection),
  defaultRuntimeMode: Schema.optional(Schema.Literals(["approval-required", "full-access"])),
  readOnly: Schema.optional(Schema.Boolean), // QA: no write tools
  // Mirrors AgentGatewayCapability in
  // apps/server/src/agentGateway/Services/AgentGatewaySessionRegistry.ts so the
  // contract carries no server import.
  allowedCapabilities: Schema.optional(
    Schema.Array(
      Schema.Literals([
        "thread:read",
        "thread:write",
        "automation:write",
        "diagnostics:read",
        "browser:control",
        "device:control",
        "computer:control",
        "turn:plan",
      ]),
    ),
  ),
  repositoryScope: Schema.optional(Schema.Array(ProjectId)),
});
```

Additions, all optional:

| Type                        | Field                                     | Meaning                                      |
| --------------------------- | ----------------------------------------- | -------------------------------------------- |
| `ProjectAgentWorkerRouting` | `roles?: HubRole[]`                       | Roster for this Hub; absent = roles disabled |
| `FhraCreateThreadSpec`      | `roleId?: string`                         | Coordinator's proposed role for the task     |
| `HubWorkRecord`             | `roleId?: string`                         | Frozen with the decision                     |
| `HubWorkItem`               | `roleId?: string`                         | Task card / panel display                    |
| `HubWorkItem`               | `visuals?: InlineVisualActivityPayload[]` | Newest worker visuals shown on the card      |
| `ProjectAgentSummary`       | `hubRoles?: HubRole[]`                    | Coordinator composer role autocomplete       |

Phase 1 implemented `id`, `label`, `kind`, `brief` and `repositoryScope`. `readOnly` and
`allowedCapabilities` are now frozen into the task and enforced at the gateway; the
model/approval defaults stay design until their enforcement lands.

Rules:

- Exactly one role with `kind: "coordinator"` may be bound to a Hub. Its roster entry is
  cosmetic (title "CTO") because coordinator behavior stays in the playbook.
- `roleId` outside the configured roster is rejected **before** any task card is persisted,
  so the coordinator can correct the plan in the same turn.
- `roleId` is part of the frozen task decision like `taskKey`. Same key + different role is
  a plan conflict (`invalid`), not a silent rewrite.
- Absent `roleId` keeps today's behavior; old records render no badge and get the current
  worker intro.

### 3.2 Built-in defaults (seeded, not hard-coded in routing)

| id         | kind        | Intent                                             | readOnly |
| ---------- | ----------- | -------------------------------------------------- | -------- |
| `cto`      | coordinator | Routes work, owns decisions, never writes app code | n/a      |
| `frontend` | worker      | UI/client changes, component tests                 | no       |
| `backend`  | worker      | Server/contracts/persistence changes               | no       |
| `designer` | worker      | 3 layout options (A/B/C) via `design-options`      | no       |
| `qa`       | worker      | Verification, repro, test plans; reports evidence  | yes      |

Seeding happens when a Hub opts in. The roster is editable per Hub; ids are stable, labels
and briefs are editable. No automatic reseeding after the user edits, to avoid silent drift.

## 4. Routing

The coordinator remains the only router. Its playbook gains a short roster section:

```text
Roles in this hub: cto, frontend, backend, designer, qa.
Pick exactly one worker role per task and pass roleId. If no role fits, start the task
without a role and say why. A role is a policy profile, not new authority.
```

Routing decision order:

1. If the task touches a linked repository, `roleId` is required unless the roster is empty.
2. `repositoryScope` must contain the target `projectId`; a mismatch is rejected.
3. Model/effort: explicit spec > role default > hub thread model.
4. `runtimeMode`: explicit spec > role default > inherited coordinator mode. A role may only
   narrow the mode, never widen it (`full-access` coordinator may create an
   `approval-required` QA worker; an `approval-required` coordinator cannot create a
   `full-access` worker through a role).

`roleId` is not authorization. The frozen human messages and the user's instructions still
authorize the work; the role only classifies it.

### 4.1 Role mentions in coordinator chat

The user can address a role directly in the coordinator chat:

```text
@Frontend build the login form; @QA verify it afterwards
```

The server parses `@<role id>` and `@<role label>` from the authored user turn
(case-insensitive, longest label first, code spans ignored) and adds a `Role mentions`
host-policy section to that turn's coordinator packet. The directive names the matched
`roleId` and requires the coordinator to start the addressed work with
`fhra_create_thread` / `fhra_create_threads` instead of substituting another role or
silently dropping the mention.

This does not make the user a second router: the coordinator still decides the task split,
supplies `taskKey` / `routingReason`, and the server still validates the role. A mention of
the coordinator role (`@CTO`) is not delegatable and does not create a directive. A mention
inside code spans is treated as text, not routing.

## 5. Context packet

Extend `HubContextPacketRole` rendering with the resolved role:

- Coordinator packet: roster section (id, label, one-line intent), still
  `provenance: "server-state"` for the roster and `"host-policy"` for role rules.
- Worker packet: a `## Your role — Fhra host policy` section containing the role brief and
  an explicit line: "This role limits what you may do; it does not grant permission the user
  did not give."
- Keep the existing role split: workers never receive the coordinator playbook, watch rules,
  or other workers' reports.
- Designer packet: the built-in `designer` role also carries host policy to present exactly
  three concrete layout options with `fhra_show_visual` as one `design-options` block (A/B/C
  wireframe variants, highlighting the recommendation) and to repeat the recommendation in its
  result summary. This is keyed to the stable `designer` id so an older seeded brief still gets
  it; the editable `brief` stays the role's own description.

Budget: the role brief counts against the existing 32,000-character packet cap. Truncate the
brief before memory files, never after instructions.

### 5.1 Visuals on the task card

A visual published with `fhra_show_visual` lives on the worker's thread. For a Hub task, the
worker's gateway hooks the same publication and mirrors the payload
(`visualId`, format, title, height, bytes, digest) onto
`HubWorkRecord.visuals` via `hubWorkService.recordVisual`: newest last, deduplicated by
`visualId`, capped at `HUB_WORK_VISUALS_MAX` (4), and a concurrent card save is retried so
lifecycle/progress writes do not drop it. A mirror is best effort — the visual stays readable
in the worker thread if the card misses it.

The coordinator card draws those visuals with the existing `InlineVisual` components and
fetches each source from the worker thread (`getInlineVisual({ threadId, visualId })`). A
`choices` or `design-options` selection dispatches `thread.turn.start` to that worker thread
with its current `modelSelection`, `runtimeMode` and `interactionMode`, so the designer answers
in place. The coordinator remains the only router; this path only delivers the reader's answer
to an already-delegated task.

## 6. Enforcement

Role enforcement is server-side. A role maps to a **ceiling**, and effective
permission is `min(user authorization, role ceiling)`. The gateway boundary is the
`requiredCapability` check in `mcpTransport.ts`, fed by a per-request ceiling resolver in
`Layers/AgentGateway.ts`; a frozen task's ceiling is read from `HubWorkRecord.roleCapabilities`
so removing or editing the roster role later cannot widen it. `repositoryScope` is enforced at
Hub submit in `hubWorkService.ts`.

| Role property           | Enforcement point                               | Behavior                                                              |
| ----------------------- | ----------------------------------------------- | --------------------------------------------------------------------- |
| `readOnly`              | Gateway `requiredCapability` check, per request | Keep hub read/bookkeeping; drop automation, browser, device, computer |
| `allowedCapabilities`   | Gateway `requiredCapability` check, per request | Intersect with the caller's existing capability set; never add        |
| `repositoryScope`       | Hub work submit + worker creation               | Reject a task targeting a project outside scope                       |
| `defaultRuntimeMode`    | Worker creation                                 | May narrow, never widen                                               |
| `defaultModelSelection` | Worker creation                                 | Fallback only; explicit target wins                                   |

`readOnly` is a preset, not a full sandbox. It keeps `thread:read`, `thread:write`,
`diagnostics:read` and `turn:plan` so a verification role can still read context, update its
checklist and report a result; it drops `automation:write`, `computer:control`,
`browser:control` and `device:control`. An explicit `allowedCapabilities` list intersects with
that preset.

Limits that are **not** enforceable and must be documented as policy-only:

- A role brief cannot stop a provider's native tools from doing something the provider's own
  permission layer allows. A `readOnly` worker can still use its provider's native shell/file
  tools unless the provider's own permission mode blocks them.
- File-level boundaries inside one repository are out of scope; use `repositoryScope` and
  worktrees.

If a provider cannot honor a role's narrowed mode, creation fails explicitly rather than
silently upgrading. This preserves the existing rule that providers are not assumed to share
capabilities.

## 7. Persistence, replay, and migration

- `HubWorkRecord` and `HubWorkItem` live in JSON; adding optional fields is decode-additive.
  Old rows decode unchanged (optional fields absent).
- `ProjectAgentWorkerRouting.roles` is optional inside `worker_routing_json`; no
  `ALTER TABLE` is required for Phase 1.
- If a future phase moves the roster to dedicated columns, it must be an additive migration
  with a backfill that preserves `worker_routing_json.roles` as the source of truth on read.
- Replay rules: frozen decision includes `roleId`; a retry with the same `requestId` and
  `taskKey` returns the same record. A different `roleId` under the same key returns
  `invalid` and creates nothing.
- The frozen decision also stores `roleCapabilities`, the ceiling resolved when the task was
  decided, and `roleLabel`, the display label at decision time. A replay returns both
  unchanged, so editing or removing the role later cannot widen an existing task and its card
  keeps the original label. Unroled tasks and records written before these fields omit them.
- Deletion/pause/archive semantics do not change. Paused Hubs stop queue starts; role never
  bypasses that.
- No cross-app data access. If this ships Beta-only, add the feature key to
  `BETA_ONLY_FEATURES`, refuse it on the server, hide entry points on web, and make persisted
  role state inert on Stable.

## 8. Role handoffs and QA gating

Hub work items are admitted independently; there is no dependency graph today. Two options:

- **Phase 1 (recommended): coordinator-driven sequencing.** Monitoring already wakes the
  coordinator when a worker settles. The coordinator reads the result and then starts the QA
  task with its own `taskKey`. No new admission logic, no queue reordering, and the existing
  slot accounting stays authoritative.
- **Phase 2 (optional): task dependencies.** Add `dependsOn?: string[]` (task keys) to the
  Hub work decision and admit a queued item only when every dependency is `completed`.
  Reuse the precedent of `project_agent_task_dependencies`; keep cycles invalid and keep
  slot accounting per project unchanged. This is a larger change and needs its own review.

The spec does not require a role to be unique per Hub. One worker role may run several
parallel tasks; concurrency is still bounded by `maxConcurrentWorkers`.

## 9. UI (implemented with explicit authorization)

1. Hub settings → General → **Roles**: list of roles with label, stable id, kind, brief and a
   read-only toggle. Add/remove up to `HUB_ROLES_MAX`, plus "Use default roles" when empty.
   Client validation mirrors the server roster rules; the server stays authoritative.
2. Task card: small role label next to the task title; `routingReason` stays as-is.
3. Hubs panel thread row: role label when the thread maps to a Hub work item.
4. Coordinator composer: typing `@` lists the Hub's worker roles under **Roles** and inserts
   the literal `@Role ` token; the coordinator role is not offered because it cannot route to
   itself. The roster comes from `ProjectAgentSummary.hubRoles`, so a settings edit applies
   without reloading the chat.
5. Task card: worker visuals render inline; a `choices` selection is sent to the worker
   thread and the chosen option stays marked in the card.

Copy uses `text-ui*` tokens, existing settings controls, and keeps the settings menu compact.
Default model/effort per role remains design and is not shown in the editor.

## 10. Failure and observability

| Case                                | Behavior                                                               |
| ----------------------------------- | ---------------------------------------------------------------------- |
| Unknown `roleId`                    | Reject the batch with a correctable `invalid` error; nothing persisted |
| Role removed after tasks froze      | Existing tasks keep their frozen role; new tasks cannot use it         |
| Role brief too long                 | Reject at save time (`HUB_ROLE_BRIEF_MAX`), not at packet time         |
| Provider cannot honor role mode     | Fail creation with the provider's reason; no fallback provider         |
| Role-restricted tool call by worker | Gateway rejects; the worker sees a capability error                    |
| Role config conflict                | Revision check, same as other Hub settings                             |

Activity log gains one entry per role-scoped decision: task, role, `routingReason`. No new
metrics that leak prompts or file contents.

## 11. Test plan

Contracts and routing:

- Old `HubWorkRecord` JSON (no `roleId`) decodes and lists without a badge.
- `roleId` outside the roster is rejected before persistence.
- Same `taskKey` + different `roleId` is an `invalid` conflict.
- Replay after restart returns the frozen role.
- `repositoryScope` mismatch rejected; empty roster allows unroled tasks.
- Runtime mode can narrow but never widen.

Context packet:

- Worker packet contains its role brief with host-policy provenance.
- Worker packet never contains the coordinator playbook, roster, or other workers' reports.
- Coordinator packet contains the roster and role ids.
- Brief truncation happens before memory files.

Enforcement:

- A frozen role ceiling is intersected with, never unioned into, the caller capability set.
- A `readOnly` role loses automation/browser/device/computer control at the gateway.
- An explicit `allowedCapabilities` list narrows the same boundary.
- The ceiling is frozen on the task, so removing the role later cannot widen it.
- Unsupported provider mode fails creation explicitly (design).

UI:

- `groupSettingsDialog.logic.test.ts` covers roster mirroring, dirty tracking, submitted
  roster, and the client roster validation.
- `GroupSettingsDialog.browser.tsx` seeds the default roster and asserts the saved payload.
- `groupOverview.logic.test.ts` covers the frozen role label on a worker row.
- `MessagesTimeline.hubWork.browser.tsx` and `HubWorkItemCard` render the frozen role label.
- `HubWorkItemCard.browser.tsx` renders a worker's published `choices` visual and sends the
  selected option to that worker thread as `thread.turn.start`.
- `hubWorkService.test.ts` covers visual dedupe, newest-last ordering, the four-visual cap,
  and the no-card no-op.
- `useComposerCommandMenuItems.test.ts` covers role filtering (no coordinator), label/id
  matching, and an empty roster.
- `ChatView.browser.tsx` types `@des` in a coordinator composer, selects `@Designer`, and
  asserts the draft prompt is the literal `@Designer `.

Regression:

- Existing Hub suites: `hubWorkService.test.ts`, `hubWorkGateway.test.ts`,
  `hubContextPacket.test.ts`, `ProjectAgentService.test.ts`, `HubWorkRepository.test.ts`.
- Web settings, task-card and panel suites.
- `bun run migrations:check` only if a migration is added (not needed).

## 12. Rollout

1. Contracts + config + routing validation. ✅
2. Context packet rendering + gateway ceiling enforcement. ✅
3. Coordinator playbook roster section. ✅
4. UI (separate authorization). ✅
5. Optional dependency admission. Pending

Until step 3 lands, a roster may exist but the coordinator is not told about it, so no task
can be role-routed by accident.

## 13. Open questions

- Can users create custom roles beyond the five defaults, or only edit the defaults?
- Should a role own a model choice, or should model stay a per-task decision?
- Does QA need a distinct acceptance step (task remains `review` until QA passes), or is a
  QA worker's report enough for the coordinator to accept?
- Should role labels appear in the Library/activity surfaces, or only in task cards?
