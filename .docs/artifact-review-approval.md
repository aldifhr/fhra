# Artifact review & approval

Status: implementation spec. No code written.
Scope: review state, comments, and an approval gate for files in a hub's Library.
Out of scope: public publishing (P0), task board, client accounts.

## 1. Why this exists

Orca already owns agent-item approvals (`Needs you`, one-tap approve, Activity inbox).
Fhra cannot compete there. The gap is artifact-level approval: a specific file
revision is either approved or not, and only an approved revision may leave the
studio.

The Library is already a git repository per hub
(`apps/server/src/projectAgent/libraryGit.ts`, one commit per mutation). That
gives us an immutable revision identifier for free. Approval binds to the git
blob SHA of a path, not to a filename and not to a whole commit.

## 2. Current state (verified)

| Concern            | Where                                                                    | Today                                                                                      |
| ------------------ | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| Library contract   | `packages/contracts/src/projectAgent.ts:941`                             | `LibraryEntry`, `LibraryCommit`, list/add/mkdir/rename/delete/history/restore              |
| Library RPC        | `packages/contracts/src/ws.ts:581`, `packages/contracts/src/rpc.ts:2508` | `projectAgent.library.*`                                                                   |
| Library writes     | `apps/server/src/wsRpc.ts:3300+`                                         | serialized by `withLibraryQueue`, committed by `commitLibraryChange`, pushed in background |
| Library root lock  | `apps/server/src/projectAgent/libraryGit.ts`                             | `withLibraryQueue`, `withLibraryRootLock`                                                  |
| Library UI         | `apps/web/src/components/chat/group/LibraryPanel.tsx`                    | list/grid, history, restore, rename, delete, preview                                       |
| Agent access       | `apps/server/src/agentGateway/projectAgentTools.ts:320+`                 | `fhra_project_library_list`, `fhra_project_library_add`                                    |
| Persistence        | `apps/server/src/persistence/Migrations/` (latest `147`)                 | SQLite via Effect SQL, migrations registered in `Migrations.ts`                            |
| Existing approvals | `packages/contracts/src/orchestration.ts:1064`                           | provider tool approval (`approval`, `userInput`) — unrelated, do not reuse                 |

Permissions: every library mutation currently requires
`requireWsOwnerSession`. Review decisions must keep that guard.

## 3. Goals

1. A user can request review of one Library file at its current revision.
2. A reviewer can approve it or request changes, with comments.
3. Any new write to that path invalidates the approval automatically.
4. Agents can see review state and comments, address them, and re-request review.
5. Agents can never approve. Only the owner (later: an authorized client) can.
6. A stable server-side `assertApproved` check exists for the future publish path.

Non-goals: diff-style inline comments for code, notifications across devices,
review of files outside the Library, replacing git history.

## 4. Model

Review unit: `(project_id, relative_path, blob_sha)`.

- `blob_sha` = `git rev-parse <commit_sha>:<relative_path>` at the commit that
  produced the revision. Two different commits that leave a file untouched keep
  the same blob SHA, so unrelated writes do not invalidate approval.
- One _current_ review row per `(project_id, relative_path)`; append-only events
  table records transitions.
- If no row exists the artifact is `draft`. UI shows `Request review`.
- Deleting the path closes the current review (`superseded`); restoring an old
  revision creates a new review row for that blob.

State machine:

```
draft --request--> needs_review
needs_review --approve--> approved
needs_review --request_changes--> changes_requested
changes_requested --request--> needs_review        (new or same blob)
approved --new_blob--> needs_review                (automatic)
changes_requested --new_blob--> needs_review      (automatic, keeps comments)
any --delete--> superseded
```

Invariants:

- `approved` requires `blob_sha` equal to the path's current blob.
- `decided_by` must not equal the requester when the requester is an agent.
  Agent-authored artifacts cannot be self-approved even if an agent session is
  acting with full access.
- A decision is rejected if the current blob differs from the reviewed blob
  (stale approval attempt), returning `stale_review`.

## 5. Persistence

New migration `apps/server/src/persistence/Migrations/148_LibraryReviews.ts`,
registered in `apps/server/src/persistence/Migrations.ts` (import + entry).
Follow the existing `CREATE TABLE IF NOT EXISTS` style.

```sql
CREATE TABLE IF NOT EXISTS project_agent_library_reviews (
  review_id        TEXT PRIMARY KEY,
  project_id       TEXT NOT NULL,
  relative_path    TEXT NOT NULL,
  blob_sha         TEXT NOT NULL,
  status           TEXT NOT NULL CHECK (
    status IN ('needs_review', 'approved', 'changes_requested', 'superseded')
  ),
  requested_by_kind TEXT NOT NULL CHECK (requested_by_kind IN ('owner', 'agent', 'system')),
  requested_by_id   TEXT,
  decided_by_kind   TEXT CHECK (decided_by_kind IN ('owner', 'client', 'agent', 'system')),
  decided_by_id     TEXT,
  decided_at        TEXT,
  revision          INTEGER NOT NULL,
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL,
  UNIQUE (project_id, relative_path)
);

CREATE INDEX IF NOT EXISTS idx_library_reviews_status
ON project_agent_library_reviews (project_id, status, updated_at DESC);

CREATE TABLE IF NOT EXISTS project_agent_library_review_events (
  event_id     TEXT PRIMARY KEY,
  review_id    TEXT NOT NULL,
  project_id   TEXT NOT NULL,
  from_status  TEXT,
  to_status    TEXT NOT NULL,
  blob_sha     TEXT NOT NULL,
  actor_kind   TEXT NOT NULL,
  actor_id     TEXT,
  note         TEXT,
  created_at   TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_library_review_events_review
ON project_agent_library_review_events (review_id, created_at);

CREATE TABLE IF NOT EXISTS project_agent_library_review_comments (
  comment_id  TEXT PRIMARY KEY,
  review_id   TEXT NOT NULL,
  project_id  TEXT NOT NULL,
  blob_sha    TEXT NOT NULL,
  author_kind TEXT NOT NULL CHECK (author_kind IN ('owner', 'client', 'agent')),
  author_id   TEXT,
  body        TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 16000),
  anchor_json TEXT,
  resolved_at TEXT,
  created_at  TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_library_review_comments_review
ON project_agent_library_review_comments (review_id, created_at);
```

Repository additions in
`apps/server/src/persistence/Services/ProjectAgentRepository.ts` and
`apps/server/src/persistence/Layers/ProjectAgentRepository.ts`:

- `getLibraryReview(projectId, relativePath)`
- `listLibraryReviews(projectId, status?)`
- `upsertLibraryReview(row)` — compare-and-set on `revision`, mirroring the
  existing optimistic revision pattern.
- `appendLibraryReviewEvent(event)`
- `addLibraryReviewComment(comment)`
- `listLibraryReviewComments(reviewId)`
- `resolveLibraryComment(commentId, at)`

Never touch review rows outside the DB layer.

## 6. Contracts

Add near the Library section of `packages/contracts/src/projectAgent.ts`:

```ts
export const LibraryReviewStatus = Schema.Literals([
  "draft",
  "needs_review",
  "changes_requested",
  "approved",
  "superseded",
]);

export const LibraryReviewCommentAnchor = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("file") }),
  Schema.Struct({ kind: Schema.Literal("line"), start: NonNegativeInt, end: NonNegativeInt }),
  Schema.Struct({
    kind: Schema.Literal("region"),
    x: Schema.Number,
    y: Schema.Number,
    width: Schema.Number,
    height: Schema.Number,
  }),
]);

export const LibraryReviewId = makeEntityId("LibraryReviewId");

export const LibraryReviewComment = Schema.Struct({
  commentId: TrimmedNonEmptyString,
  reviewId: LibraryReviewId,
  blobSha: TrimmedNonEmptyString,
  authorKind: Schema.Literals(["owner", "client", "agent"]),
  body: TrimmedNonEmptyString.check(Schema.isMaxLength(16_000)),
  anchor: Schema.optional(LibraryReviewCommentAnchor),
  resolvedAt: Schema.NullOr(IsoDateTime),
  createdAt: IsoDateTime,
});

export const LibraryReview = Schema.Struct({
  reviewId: LibraryReviewId,
  projectId: ProjectId,
  relativePath: TrimmedNonEmptyString,
  blobSha: TrimmedNonEmptyString,
  status: LibraryReviewStatus,
  requestedByKind: Schema.Literals(["owner", "agent", "system"]),
  decidedByKind: Schema.NullOr(Schema.Literals(["owner", "client", "agent", "system"])),
  decidedAt: Schema.NullOr(IsoDateTime),
  commentCount: NonNegativeInt,
  revision: NonNegativeInt,
  createdAt: IsoDateTime,
  updatedAt: IsoDateTime,
});
```

`LibraryReviewId` belongs in `packages/contracts/src/baseSchemas.ts` beside
`ProjectTaskId` (`makeEntityId`), not in the schema block above.

RPCs, following the existing naming and `tagRequestBody` list:

| Method                                        | Input                                                           | Result                | Guard          |
| --------------------------------------------- | --------------------------------------------------------------- | --------------------- | -------------- |
| `projectAgent.library.review.list`            | `{ projectId }`                                                 | `{ reviews, counts }` | owner read     |
| `projectAgent.library.review.request`         | `{ projectId, relativePath, note? }`                            | `{ review }`          | owner or agent |
| `projectAgent.library.review.decide`          | `{ projectId, relativePath, expectedBlobSha, decision, note? }` | `{ review }`          | owner only     |
| `projectAgent.library.review.comment.add`     | `{ projectId, relativePath, body, anchor? }`                    | `{ comment }`         | owner or agent |
| `projectAgent.library.review.comment.resolve` | `{ projectId, commentId }`                                      | `{ ok }`              | owner only     |

`decision` is `"approve" | "request_changes"`. `expectedBlobSha` makes stale
approvals impossible without a separate read.

Add matching entries in `packages/contracts/src/ws.ts` (`WS_METHODS`,
`tagRequestBody`) and `packages/contracts/src/rpc.ts`.

## 7. Server flow

New helper in `apps/server/src/projectAgent/libraryGit.ts`:

```ts
export function libraryBlobSha(
  git: GitCoreShape,
  root: string,
  commitSha: string,
  relativePath: string,
): Effect.Effect<string, GitCommandError>;
// git rev-parse --verify `<commitSha>:<relativePath>`
```

Path validation is mandatory: reject absolute paths, `..` segments, and paths
outside the resolved library root. Reuse the existing canonicalization used by
`restoreLibraryEntry`.

Mutation hook, inside the same `withLibraryQueue` critical section that already
serializes writes (so a review cannot race a commit):

1. Commit the mutation, obtain `commitSha` and `blobSha`.
2. Call `syncReviewForBlob(projectId, relativePath, blobSha)`:
   - no row → create `needs_review` only if a request already exists for that
     path; otherwise leave `draft`.
   - row with same blob → no change.
   - row with different blob and status `approved` or `changes_requested` →
     set `needs_review`, keep `requested_by`, append event `invalidated`.
3. If the DB write fails, log and continue. The git commit is the source of
   truth; a later read reconciles status against the current blob.

`decide` handler:

- `requireWsOwnerSession`.
- Re-read current blob SHA; if it differs from `expectedBlobSha`, fail
  `stale_review` and refresh the row.
- Reject `approve` when `requested_by_kind === "agent"` and the acting owner
  is the same device principal that dispatched the agent turn. Record
  `decided_by_kind = "owner"`.
- Store `revision + 1`, `decided_at`, append event.

Enforcement hook, used by the future publish path (P0):

```ts
export function assertApprovedForPublish(
  projectId: ProjectId,
  relativePath: string,
  currentBlobSha: string,
): Effect.Effect<void, LibraryArtifactNotApproved>;
```

Also expose it internally as a WS method so the publish implementation cannot
skip it. It must be called server-side; UI state is not authority.

## 8. Agent integration

Extend `apps/server/src/agentGateway/projectAgentTools.ts`:

- `fhra_project_library_review_status` — read-only, returns review status and
  open comments for a path.
- `fhra_project_library_request_review` — write, allowed for agents.
- No decision tool. Approval is human-only by design.

Extend `hubContextPacket.ts` so a worker's context includes open
`changes_requested` comments for artifacts it touched. This is what makes the
review loop actually close without the user relaying feedback.

## 9. UI

`LibraryPanel.tsx` and `useGroupLibrary.ts`:

- Row chip: `Draft`, `Needs review`, `Changes requested`, `Approved`.
- Header filter: `Needs review (n)`.
- Side drawer per file: history, status, comment thread, actions
  `Request review` / `Approve` / `Request changes`.
- Approve disabled when the loaded blob is stale; on click, re-read and show
  `This file changed since review`.
- Comments anchored to `file` in M1. Line/region anchors are M2.
- Keep all existing rename/delete/restore behavior. Delete closes the review.

`libraryPanel.logic.ts`: pure helpers for status label, action availability,
and grouping counts. Unit-test there, not in the component.

## 10. Tests

- Migration replay (`MigrationReplay.test.ts`) includes 148; re-run twice is
  idempotent.
- State machine table test: every transition in section 4, including
  invalidate-on-new-blob and stale decision.
- Blob SHA across unrelated commits: approving `a.md`, committing `b.md`,
  `a.md` stays `approved`.
- Rename: old path superseded, new path starts `draft`.
- Restore to an older blob: status is `needs_review`, not `approved`.
- Owner guard: agent principal calling `decide` is rejected.
- Agent self-approval: requester `agent`, decider same principal → rejected.
- Concurrency: request + write serialized by `withLibraryQueue`; no lost update.
- UI logic tests for chip and action availability.

## 11. Rollout

| Milestone | Content                                                                               | Estimate |
| --------- | ------------------------------------------------------------------------------------- | -------- |
| M1        | migration 148, repository, contracts, list/request/decide + gate helper, server tests | 4–5 days |
| M2        | LibraryPanel status chip, filter, review drawer, comments (file anchor)               | 4–5 days |
| M3        | agent status/request tools, hub context packet, end-to-end manual pass                | 2–3 days |

M1 is independently shippable: API + tests, no UI change.

## 12. Risks and open questions

- Publish (P0) does not exist yet. Until it does, the gate is enforced by an
  internal method and tests only. Do not ship a visible "Approved" badge that
  implies public safety before a publish path exists.
- Client-side reviewers are out of scope. The schema already allows
  `client` so a later client role does not need a migration.
- Folder-level approval is not modeled. If needed, derive it as "all files
  under prefix approved at their current blobs" and never store a folder row.
- Comment anchoring to a blob means stale comments are visible but clearly
  marked, never silently moved.
- Library push to a remote is best-effort; approval state is local DB only.
  If a team relies on a shared remote, review state does not travel with it
  yet. Decide before enabling multi-host review.

## 13. Touchpoints

```
packages/contracts/src/projectAgent.ts
packages/contracts/src/ws.ts
packages/contracts/src/rpc.ts
apps/server/src/persistence/Migrations.ts
apps/server/src/persistence/Migrations/148_LibraryReviews.ts
apps/server/src/persistence/Services/ProjectAgentRepository.ts
apps/server/src/persistence/Layers/ProjectAgentRepository.ts
apps/server/src/projectAgent/libraryGit.ts
apps/server/src/projectAgent/Services/ProjectAgentService.ts
apps/server/src/projectAgent/Layers/ProjectAgentService.ts
apps/server/src/wsRpc.ts
apps/server/src/agentGateway/projectAgentTools.ts
apps/server/src/projectAgent/hubContextPacket.ts
apps/web/src/components/chat/group/LibraryPanel.tsx
apps/web/src/components/chat/group/useGroupLibrary.ts
apps/web/src/components/chat/group/libraryPanel.logic.ts
apps/web/src/components/chat/group/libraryPanel.logic.test.ts
```
