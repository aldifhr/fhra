# Beta and Remote diagnostics

Beta and Remote use the same content-exclusion boundary. No automatic telemetry
includes prompts, replies, chat or file contents, credentials, project names,
paths, error prose, function/file names, log excerpts or raw process memory.
Regex redaction alone is not sufficient to enforce this rule.

Stable never constructs the release-diagnostics sender. Beta release diagnostics
remain automatic. Remote release diagnostics follow **Share usage and
diagnostics** in Settings → General → Privacy. Turning sharing off aborts pending
requests where possible and removes unsent diagnostics and local context.
Beta/Remote homes and their random installation identities remain separate.

## Technical fields

| Event                                                                                       | Retained metadata                                                                                                             |
| ------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `app.start`, `app.exit`                                                                     | Lifecycle duration; startup OS major/minor and language category                                                              |
| `app.error`                                                                                 | Main/renderer source, built-in error type and at most 30 numeric source positions; no original message, file or function name |
| `app.renderer-crash`, `app.child-process-crash`                                             | Fixed process/reason categories; backend exit reasons accept only numeric exit codes and fixed signal names                   |
| `update.check`, `update.available`, `update.downloaded`, `update.installed`, `update.error` | Check/download/install stage, outcome, bounded duration, release version and fixed failure reason; no failure message         |
| `usage.daily`                                                                               | Project and active-thread health counts only; no provider, model, execution or token fields                                   |
| `beta.installed`, `beta.left`                                                               | Fixed import/fresh-install or keep/trash outcome                                                                              |

Every envelope has an event UUID, random installation UUID, build flavor,
platform/architecture category, release version and normalized timestamp. Payload
kind must match its event. Unknown properties are discarded.

Handled failures reuse `app.error` with the fixed `DesktopDiagnosticIssue`
code/reason allowlist in `packages/contracts/src/ipc.ts` and optional bounded
numeric duration. Git, voice, cache/compaction, startup and event-loop issues
never attach exception text, operation arguments or identifiers. These reports
are observations, not proof of a root cause.

Error grouping is derived only from technical metadata. Changes to work content
or external addresses cannot change its fingerprint. Main/renderer reports of
the same handled code/reason share a group; duration is not a grouping field.
Identical groups are throttled for ten minutes with a 30-error hourly session
cap. An existing diagnostic ID is an event UUID, not a chat or user identifier;
upload acknowledgement does not mean a maintainer has reviewed it.

Recent fixed activity and numeric memory samples remain local to the process;
they are not serialized into error stacks or crash logs. Resize and error
listeners do not change application exception or recovery behavior. The
server-owned health snapshot remains a rolling observation. Product analytics was
retired: provider/model/effort, execution outcomes and token counters are no longer
collected through this path, and both the diagnostics sender and receiver drop
these retired fields from legacy clients. Historical provider/turn samples remain
clearly labelled as legacy rolling samples until their existing retention removes
them.

## Queue, ingestion and historical records

The flavor-specific `diagnostics/events.jsonl` queue is bounded to 1 MiB and
trimmed to its newest 512 KiB. HTTPS uploads use fixed NDJSON envelopes, timeouts
and event-UUID deduplication. Before every upload, all legacy envelopes are
reconstructed and the local queue is atomically replaced with technical-only
records. Invalid or cross-flavor rows are discarded. Failed network requests
therefore leave no legacy prose in the retained queue. Startup, sharing revocation
and flush cleanup also remove only regular files matching this queue's interrupted
`.trim-PID`, `.flush-PID` and `.sanitize-PID` writes. Symlinks and unrelated files
are preserved.

The Cloudflare Worker independently applies the same technical boundary to
Beta, Remote, old clients and handcrafted requests. D1 stores only reconstructed
fields. Dashboard reads sanitize historical error text and keys while storage
cleanup is pending. Historical categorical metadata and release versions are
normalized before facets, grouping and limits, with issue detail using the same
canonical grouping key. Raw dump uploads, downloads and legacy forwarding return
HTTP 410 without consuming dump bodies or accessing R2. No flavor starts
Electron's raw crash uploader.

Older installed clients used broader diagnostics, including text and raw crash
memory. Source changes do not prove that clients have updated, the receiver is
deployed, or historical data has been deleted. Migration `0009` records a bounded
cleanup checkpoint; it does not read or erase the historical dataset during
schema migration. A separately authorized operator enables the cleanup job to
scrub legacy D1 text/content-derived grouping and triage keys and delete indexed
and orphan R2 dumps.
No production cleanup is performed by checking out or testing this code.

Diagnostic usage rows expire after 90 days in capped scheduled batches. Other
diagnostic records currently have no automatic expiry; the historical content
scrub is distinct from retention.

## Anonymous reliability reports

The desktop can also send fixed reliability categories. In Beta this lane is
automatic; in Remote it follows the same **Share usage and diagnostics** choice as
the release-diagnostics sender. Stable still does not construct the
release-diagnostics sender.

Reports contain only an independent random receipt UUID, UTC day, fixed issue
code, release version, channel and platform. They contain no installation,
account, session or thread identifiers, precise times, stack traces, error text,
paths, prompts or chat content. Backend reports travel over local child IPC to
the desktop; the server does not independently upload them. Browser-only and
headless CLI installations do not use this sender.

Categories cover unexpected backend exits before/after readiness, renderer/main
failures, automatic crash continuation accepted/skipped/failed, shutdown event
drain timeouts, restart reconciliation failures, uncertain chat delivery, account
renewal failures, revoked device enrollment, billing redirects, migration startup
blocks/recovery failures, provider turn-start failures, and event retries/quarantine.
They also include handled remote-ingress/tunnel socket errors and event-loop stalls.
With explicit consent, Desktop Beta also reports refused remote admissions, failed host
authorization reads (outage, ownership denial or missing subscription), failed tunnel
provisioning and unexpected tunnel connector exits. The sender and receiver restrict
those six codes to Beta. Peer-driven socket and admission reports are limited to one
per category per thirty seconds in each backend, and authorization, provisioning and
connector reports to one per category per ten minutes, so connection churn and retry
loops cannot flood desktop IPC or its durable spool.
Stall observations use the existing monitor's two-second threshold and thirty-second
reporting limit; they do not identify a slow query or upload its text.
Each producer uses a fixed code at the owning operation, never parses free-form log text.
An accepted continuation means the command was accepted, not that a provider
completed the work. Reports count observations, not distinct users or incidents;
multiple categories may describe the same underlying failure.

The primary desktop process owns the flavor-local
`diagnostics/reliability.json` spool. It retains at most 500 records for
seven UTC days and removes expired records during flush even while offline.
It retries batches of at most 50 records/64 KiB and
removes only receipt IDs acknowledged by `/v1/reliability-events` after durable
storage. An older receiver, offline network or missing acknowledgment keeps
receipts for retry. The receiver deduplicates identical receipts. Opt-out aborts
uploads where possible and removes pending data; explicit re-enablement must
replace the old spool before consent is saved. An old upload response cannot
modify a new consent epoch. This bounded queue cannot guarantee capture through
an immediate process kill, disk failure, prolonged outage or sustained overflow.

Cloudflare exposes authenticated aggregate reads at `/api/reliability`, grouped
by day/version/platform/channel/code. Receipts expire after 14 days and totals
after 90 days in bounded cleanup batches. No account lookup or customer-specific
incident reconstruction is available from these anonymous aggregates.
