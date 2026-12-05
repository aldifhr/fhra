/**
 * Public contracts for the Fhra agent-control gateway.
 *
 * New gateway tools decode these schemas before doing any work. Keeping the
 * limits here ensures the MCP surface, server implementation, and tests share
 * the same definition of an exact creation/wait plan.
 */
import { Schema } from "effect";

import { EnvironmentId, ProjectId, ThreadId, TurnId } from "./baseSchemas";
import { HubRoleId } from "./hubRoles";
import { ModelSelection, ProviderKind, RuntimeMode } from "./orchestration";
import { ProviderModelDescriptor } from "./providerDiscovery";
import { ProviderInstanceId } from "./providerInstance";
import { ServerProviderAuthStatus } from "./server";

export const FHRA_GATEWAY_MAX_THREADS_PER_OPERATION = 20;
export const FHRA_GATEWAY_MAX_THREADS_PER_TURN = 20;
export const FHRA_GATEWAY_MAX_REQUEST_ID_LENGTH = 256;
export const FHRA_GATEWAY_MAX_WAIT_MS = 60_000;

export const FhraGatewayErrorCode = Schema.Literals([
  "caller_session_inactive",
  "caller_turn_inactive",
  "capability_denied",
  "provider_unavailable",
  "model_unavailable",
  "model_option_unavailable",
  "runtime_mode_unavailable",
  "idempotency_conflict",
  "creation_plan_locked",
  "creation_limit_exceeded",
  "thread_not_found",
  "wait_timed_out",
  "operation_failed",
  "remote_unavailable",
]);
export type FhraGatewayErrorCode = typeof FhraGatewayErrorCode.Type;

export const FhraGatewayError = Schema.Struct({
  code: FhraGatewayErrorCode,
  message: Schema.String,
  details: Schema.optional(Schema.Unknown),
});
export type FhraGatewayError = typeof FhraGatewayError.Type;

export const FhraGatewayErrorResult = Schema.Struct({
  error: FhraGatewayError,
});
export type FhraGatewayErrorResult = typeof FhraGatewayErrorResult.Type;

export const FhraContextResult = Schema.Struct({
  environmentId: Schema.optional(EnvironmentId),
  harness: Schema.Struct({
    name: Schema.Literal("Fhra"),
    policyVersion: Schema.String,
  }),
  caller: Schema.Struct({
    environmentId: Schema.optional(EnvironmentId),
    threadId: ThreadId,
    turnId: Schema.NullOr(TurnId),
    provider: ProviderKind,
    projectId: ProjectId,
  }),
  capabilities: Schema.Struct({
    threadRead: Schema.Boolean,
    threadCreate: Schema.Boolean,
    threadWait: Schema.Boolean,
    automations: Schema.Boolean,
  }),
});
export type FhraContextResult = typeof FhraContextResult.Type;

export const FhraCreateThreadSpec = Schema.Struct({
  prompt: Schema.String.check(Schema.isNonEmpty()),
  contextMessageIds: Schema.optional(
    Schema.Array(Schema.String.check(Schema.isNonEmpty())).check(Schema.isMaxLength(16)),
  ),
  notifyCreatorOnComplete: Schema.optional(Schema.Boolean),
  title: Schema.optional(Schema.String.check(Schema.isNonEmpty())),
  target: ModelSelection,
  projectId: Schema.optional(ProjectId),
  environment: Schema.optional(Schema.Literals(["local", "worktree"])),
  baseRef: Schema.optional(Schema.String.check(Schema.isNonEmpty())),
  // Legacy inputs remain decodable for replay/backward compatibility, but the
  // MCP catalog no longer advertises branch-backed worktree creation.
  baseBranch: Schema.optional(Schema.String.check(Schema.isNonEmpty())),
  branchName: Schema.optional(Schema.String.check(Schema.isNonEmpty())),
  runtimeMode: Schema.optional(Schema.Literals(["approval-required", "full-access"])),
  // External integrations need the "computer:control" scope; provider sessions
  // cannot delegate computer control to created threads.
  enableComputerControl: Schema.optional(Schema.Boolean),
  // Proposed identity of one task inside a Hub request. The coordinator may
  // propose it; the Hub routing service freezes the normalized key at the first
  // persisted decision, so a retry reuses the same worker instead of creating a
  // second one. Ignored outside Hubs.
  taskKey: Schema.optional(Schema.String.check(Schema.isNonEmpty()).check(Schema.isMaxLength(128))),
  // Stable identity of the role this task runs as. The coordinator proposes it;
  // the Hub validates it against the configured roster and freezes it with the
  // task decision. Ignored outside Hubs.
  roleId: Schema.optional(HubRoleId),
  // Short reason recorded with the routing decision and shown on the task card.
  // It authorizes nothing and is not part of task identity.
  routingReason: Schema.optional(Schema.String.check(Schema.isMaxLength(500))),
});
export type FhraCreateThreadSpec = typeof FhraCreateThreadSpec.Type;

const FhraGatewayRequestId = Schema.String.check(Schema.isNonEmpty()).check(
  Schema.isMaxLength(FHRA_GATEWAY_MAX_REQUEST_ID_LENGTH),
);

export const FhraCreateThreadsInput = Schema.Struct({
  requestId: FhraGatewayRequestId,
  resumeCreatorOnComplete: Schema.optional(Schema.Boolean),
  threads: Schema.Array(FhraCreateThreadSpec)
    .check(Schema.isMinLength(1))
    .check(Schema.isMaxLength(FHRA_GATEWAY_MAX_THREADS_PER_OPERATION)),
}).annotate({ parseOptions: { onExcessProperty: "error" } });
export type FhraCreateThreadsInput = typeof FhraCreateThreadsInput.Type;

export const FhraProviderInstanceCatalog = Schema.Struct({
  instanceId: ProviderInstanceId,
  displayName: Schema.String.check(Schema.isNonEmpty()),
  isDefault: Schema.Boolean,
  enabled: Schema.Boolean,
  available: Schema.optional(Schema.Boolean),
  authStatus: Schema.optional(ServerProviderAuthStatus),
});
export type FhraProviderInstanceCatalog = typeof FhraProviderInstanceCatalog.Type;

export const FhraProviderCatalog = Schema.Struct({
  provider: ProviderKind,
  instanceId: Schema.optional(ProviderInstanceId),
  defaultModel: Schema.NullOr(Schema.String),
  models: Schema.Array(ProviderModelDescriptor),
  // Optional for older MCP clients that decode a capability response from a
  // server predating provider-instance discovery. Current servers always emit
  // the field, including an empty array when no extra instances are configured.
  instances: Schema.optional(Schema.Array(FhraProviderInstanceCatalog)),
  enabled: Schema.Boolean,
  available: Schema.Boolean,
  runtimeModes: Schema.optional(Schema.Array(RuntimeMode)),
  compatibleRuntimeModes: Schema.optional(Schema.Array(RuntimeMode)),
  authStatus: Schema.optional(ServerProviderAuthStatus),
  source: Schema.optional(Schema.String),
  error: Schema.optional(Schema.String),
});
export type FhraProviderCatalog = typeof FhraProviderCatalog.Type;

export const FhraGatewayTargetOptionValue = Schema.Union([
  Schema.String,
  Schema.Number,
  Schema.Boolean,
]);
export type FhraGatewayTargetOptionValue = typeof FhraGatewayTargetOptionValue.Type;

export const FhraGatewayTargetOptionRule = Schema.Struct({
  key: Schema.String,
  valueType: Schema.Literals(["string", "number", "boolean"]),
  allowedValues: Schema.Array(FhraGatewayTargetOptionValue),
  allowedValuesSource: Schema.Literals(["provider-contract", "model-discovery"]),
});
export type FhraGatewayTargetOptionRule = typeof FhraGatewayTargetOptionRule.Type;

export const FhraGatewayTargetConstruction = Schema.Struct({
  modelValueSource: Schema.Literal("providers[].models[].slug"),
  primaryOptionKey: Schema.String,
  alternativeOptionKeys: Schema.Array(Schema.String),
  optionSelectionRule: Schema.String,
  providerOptions: Schema.Array(FhraGatewayTargetOptionRule),
  optionsByModel: Schema.Record(Schema.String, Schema.Array(FhraGatewayTargetOptionRule)),
  exampleTarget: Schema.NullOr(ModelSelection),
});
export type FhraGatewayTargetConstruction = typeof FhraGatewayTargetConstruction.Type;

export const FhraCapabilitiesResult = Schema.Struct({
  environmentId: Schema.optional(EnvironmentId),
  targetConstruction: Schema.Record(Schema.String, FhraGatewayTargetConstruction),
  providers: Schema.Array(FhraProviderCatalog),
  limits: Schema.Struct({
    maxThreadsPerOperation: Schema.Int,
    maxWaitMs: Schema.Int,
    oneCreationPlanPerActiveTurn: Schema.Boolean,
    maxThreadsPerActiveTurn: Schema.optional(Schema.Int),
  }),
});
export type FhraCapabilitiesResult = typeof FhraCapabilitiesResult.Type;

export const FhraCreatedThreadResult = Schema.Struct({
  environmentId: Schema.optional(EnvironmentId),
  index: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  threadId: ThreadId,
  projectId: ProjectId,
  title: Schema.String,
  target: ModelSelection,
  provider: ProviderKind,
  model: Schema.String,
  runtimeMode: RuntimeMode,
  environment: Schema.Literals(["local", "worktree"]),
  branch: Schema.NullOr(Schema.String),
  worktreePath: Schema.NullOr(Schema.String),
  /** Ready-to-use markdown link target for the created thread
   * (`thread://<threadId>`) — renders as a clickable thread link. */
  link: Schema.optional(Schema.String),
  status: Schema.Literal("task_dispatched"),
});
export type FhraCreatedThreadResult = typeof FhraCreatedThreadResult.Type;

export const FhraCreateThreadsResult = Schema.Struct({
  environmentId: Schema.optional(EnvironmentId),
  operationId: Schema.String,
  requestId: FhraGatewayRequestId,
  requestedCount: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)),
  createdCount: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  threadIds: Schema.Array(ThreadId),
  threads: Schema.Array(FhraCreatedThreadResult),
  // How the creating thread gets the results. Absent for Hub work, external
  // integrations, and servers that predate default resume.
  completion: Schema.optional(
    Schema.Struct({ resumesCreator: Schema.Boolean, next: Schema.String }),
  ),
});
export type FhraCreateThreadsResult = typeof FhraCreateThreadsResult.Type;

export const FhraWaitForThreadsInput = Schema.Struct({
  threadIds: Schema.Array(ThreadId)
    .check(Schema.isMinLength(1))
    .check(Schema.isMaxLength(FHRA_GATEWAY_MAX_THREADS_PER_OPERATION)),
  runIds: Schema.optional(
    Schema.Array(Schema.NullOr(TurnId)).check(
      Schema.isMaxLength(FHRA_GATEWAY_MAX_THREADS_PER_OPERATION),
    ),
  ),
  timeoutMs: Schema.optional(
    Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)).check(
      Schema.isLessThanOrEqualTo(FHRA_GATEWAY_MAX_WAIT_MS),
    ),
  ),
}).annotate({ parseOptions: { onExcessProperty: "error" } });
export type FhraWaitForThreadsInput = typeof FhraWaitForThreadsInput.Type;

export const FhraWaitedThreadResult = Schema.Struct({
  environmentId: Schema.optional(EnvironmentId),
  threadId: ThreadId,
  runId: Schema.NullOr(TurnId),
  state: Schema.Literals(["idle", "pending", "running", "completed", "error", "interrupted"]),
  terminal: Schema.Boolean,
  timedOut: Schema.Boolean,
  summary: Schema.NullOr(Schema.String),
  summaryTruncated: Schema.Boolean,
  error: Schema.NullOr(Schema.String),
  readThread: Schema.Struct({
    tool: Schema.Literal("fhra_read_thread"),
    arguments: Schema.Struct({ threadId: ThreadId, environmentId: Schema.optional(EnvironmentId) }),
  }),
});
export type FhraWaitedThreadResult = typeof FhraWaitedThreadResult.Type;

export const FhraWaitForThreadsResult = Schema.Struct({
  environmentId: Schema.optional(EnvironmentId),
  callerThreadId: ThreadId,
  runIds: Schema.Array(Schema.NullOr(TurnId)),
  allTerminal: Schema.Boolean,
  timedOut: Schema.Boolean,
  threads: Schema.Array(FhraWaitedThreadResult),
});
export type FhraWaitForThreadsResult = typeof FhraWaitForThreadsResult.Type;
