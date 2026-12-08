import {
  CommandId,
  DEFAULT_PROJECT_AGENT_LIMITS,
  HUB_WORK_VISUALS_MAX,
  HubWorkProgress,
  HubWorkRecord,
  hubWorkItem,
  type HubRoleCapability,
  type HubWorkItem,
  type HubWorkProgressStep,
  type HubWorkSourceMessage,
  type HubWorkState,
  type InlineVisualActivityPayload,
  type ModelSelection,
  type ProjectId,
  type ThreadId,
  type TurnId,
} from "@fhra/contracts";
import { Effect, Option, Schema } from "effect";

import { stableGatewayDigest } from "../agentGateway/creationUtils";
import {
  hubWorkLogicalTaskKey,
  hubWorkPositionalTaskKey,
  hubWorkRequestFingerprint,
  hubWorkTaskFingerprint,
  hubWorkWorkItemId,
  normalizeHubTaskKey,
} from "../agentGateway/hubWorkRouting";
import type { ProjectionSnapshotQueryShape } from "../orchestration/Services/ProjectionSnapshotQuery";
import type { OrchestrationCommandReceiptRepositoryShape } from "../persistence/Services/OrchestrationCommandReceipts";
import type { ProjectionThreadMessageRepositoryShape } from "../persistence/Services/ProjectionThreadMessages";
import type { QueuedTurnPromotionRepositoryShape } from "../persistence/Services/QueuedTurnPromotions";
import {
  HubWorkRepositoryError,
  type HubWorkRepositoryShape,
} from "../persistence/Services/HubWorkRepository";
import type { ProjectAgentRepositoryShape } from "../persistence/Services/ProjectAgentRepository";
import { ProjectAgentServiceError } from "./Errors";
import { resolveHubWorkLifecycle } from "./hubWorkLifecycle";
import { hubRoleCapabilityCeiling, resolveHubRoleForTask } from "./hubRoleRouting";
import { GROUPS_BETA_ONLY_MESSAGE, isServerGroupsEnabled } from "./groupsBetaGate";
import type { ProjectAgentPrincipal } from "./principal";
import type { ProjectAgentServiceShape } from "./Services/ProjectAgentService";

type HubWorkDependencies = {
  readonly repository: HubWorkRepositoryShape;
  readonly projectAgentService: Pick<
    ProjectAgentServiceShape,
    "resolvePrincipalForThread" | "assertCallerMayCreateThreadInProject" | "notifyWorkItemChanged"
  >;
  readonly projectAgentRepository: ProjectAgentRepositoryShape;
  readonly messages?: Pick<ProjectionThreadMessageRepositoryShape, "getByThreadAndMessageId">;
  readonly commandReceipts?: Pick<OrchestrationCommandReceiptRepositoryShape, "getByCommandId">;
  readonly snapshotQuery?: Pick<ProjectionSnapshotQueryShape, "getThreadShellsByIds">;
  readonly queuedTurnPromotions?: Pick<QueuedTurnPromotionRepositoryShape, "listPendingThreadIds">;
};

export interface HubWorkSubmitInput {
  readonly callerThreadId: ThreadId;
  readonly callerTurnId?: TurnId;
  readonly requestId: string;
  readonly sourceMessages: readonly HubWorkSourceMessage[];
  readonly tasks: readonly {
    readonly spec: HubWorkRecord["creationSpec"];
    readonly title?: string;
  }[];
}

export interface HubWorkService {
  readonly submit: (
    input: HubWorkSubmitInput,
  ) => Effect.Effect<
    { readonly items: readonly HubWorkRecord[]; readonly replayed: boolean },
    ProjectAgentServiceError
  >;
  readonly claimNext: (
    projectId: ProjectId,
  ) => Effect.Effect<HubWorkRecord | null, ProjectAgentServiceError>;
  readonly reconcile: (projectId: ProjectId) => Effect.Effect<void, ProjectAgentServiceError>;
  readonly admitFollowup: (input: {
    readonly threadId: ThreadId;
    readonly commandId: string;
    readonly messageId: string;
  }) => Effect.Effect<HubWorkRecord | null, ProjectAgentServiceError>;
  readonly releaseFailedFollowup: (input: {
    readonly workItemId: string;
    readonly admittedAt: string | null;
    readonly expectedRevision: number;
    readonly commandId: string;
  }) => Effect.Effect<void, ProjectAgentServiceError>;
  readonly recoverFollowupAdmissions: (
    projectId: ProjectId,
  ) => Effect.Effect<void, ProjectAgentServiceError>;
  readonly attachWorker: (input: {
    readonly workItemId: string;
    readonly workerThreadId: ThreadId;
  }) => Effect.Effect<HubWorkRecord, ProjectAgentServiceError>;
  readonly setState: (input: {
    readonly workItemId: string;
    readonly state: HubWorkState;
    readonly resultSummary?: string | null;
  }) => Effect.Effect<HubWorkRecord, ProjectAgentServiceError>;
  readonly updateProgress: (input: {
    readonly callerThreadId: ThreadId;
    readonly workItemId: string;
    readonly expectedRevision: number;
    readonly steps: readonly HubWorkProgressStep[];
    readonly summary?: string;
  }) => Effect.Effect<HubWorkRecord, ProjectAgentServiceError>;
  /**
   * Mirrors a visual a task's worker published onto its durable card. Called by
   * the worker's own gateway after the visual is recorded on its thread.
   */
  readonly recordVisual: (input: {
    readonly callerThreadId: ThreadId;
    readonly visual: InlineVisualActivityPayload;
  }) => Effect.Effect<void, ProjectAgentServiceError>;
  readonly cancel: (
    input: { readonly workItemId: string },
    principal: ProjectAgentPrincipal,
  ) => Effect.Effect<HubWorkRecord, ProjectAgentServiceError>;
  readonly list: (
    projectId: ProjectId,
    principal: ProjectAgentPrincipal,
  ) => Effect.Effect<readonly HubWorkItem[], ProjectAgentServiceError>;
}

const fail = (message: string, code: ProjectAgentServiceError["code"] = "forbidden") =>
  new ProjectAgentServiceError({ message, code });
const serviceError = (cause: unknown) =>
  cause instanceof ProjectAgentServiceError
    ? cause
    : new ProjectAgentServiceError({
        message: cause instanceof Error ? cause.message : "Could not update hub work.",
        code:
          cause instanceof HubWorkRepositoryError && cause.code === "conflict"
            ? "conflict"
            : undefined,
        cause,
      });
const inactiveStates = new Set<HubWorkState>([
  "queued",
  "idle",
  "completed",
  "failed",
  "cancelled",
]);

export function makeHubWorkService(dependencies: HubWorkDependencies): HubWorkService {
  const { repository, projectAgentService, projectAgentRepository } = dependencies;

  const requireConfig = (projectId: ProjectId) =>
    Effect.gen(function* () {
      if (!isServerGroupsEnabled()) return yield* Effect.fail(fail(GROUPS_BETA_ONLY_MESSAGE));
      const config = yield* projectAgentRepository
        .getConfig(projectId)
        .pipe(Effect.mapError(serviceError));
      if (Option.isNone(config)) return yield* Effect.fail(fail("Hub was not found.", "not-found"));
      return config.value;
    });

  const requireRecord = (id: string) =>
    Effect.gen(function* () {
      const record = yield* repository.get(id).pipe(Effect.mapError(serviceError));
      if (!record) return yield* Effect.fail(fail("Hub work was not found.", "not-found"));
      yield* requireConfig(record.projectId);
      return record;
    });

  const notify = (record: HubWorkRecord) =>
    (
      projectAgentService.notifyWorkItemChanged?.({
        projectId: record.projectId,
        workItemId: record.id,
      }) ?? Effect.void
    ).pipe(
      Effect.catch((error) =>
        Effect.logWarning("Hub work notification failed after persistence", {
          workItemId: record.id,
          error,
        }),
      ),
    );

  const save = (record: HubWorkRecord, update: Partial<HubWorkRecord>) =>
    repository
      .save({
        record: {
          ...record,
          ...update,
          revision: record.revision + 1,
          updatedAt: new Date().toISOString(),
        },
        expectedRevision: record.revision,
      })
      .pipe(Effect.mapError(serviceError), Effect.tap(notify));

  const restoreFollowupAdmission = (record: HubWorkRecord) =>
    save(record, {
      state: record.admissionPreviousState ?? "idle",
      slotHeld: record.admissionPreviousSlotHeld,
      admittedAt: null,
      admissionCommandId: null,
      admissionMessageId: null,
      admissionPreviousState: null,
      admissionPreviousSlotHeld: false,
    });

  const assertProject = (projectId: ProjectId, principal: ProjectAgentPrincipal) => {
    if (principal.kind !== "user" && principal.projectId !== projectId)
      return Effect.fail(fail("Cross-hub access is blocked."));
    return Effect.void;
  };

  return {
    submit: (input) =>
      Effect.gen(function* () {
        const principal = yield* projectAgentService.resolvePrincipalForThread(
          input.callerThreadId,
        );
        if (principal.kind !== "coordinator")
          return yield* Effect.fail(fail("Only the hub coordinator can submit work."));
        const config = yield* requireConfig(principal.projectId);
        if (!config.enabled || config.pausedAt !== null || config.archivedAt !== null)
          return yield* Effect.fail(fail("Resume this hub before starting work.", "conflict"));
        if (input.tasks.length === 0)
          return yield* Effect.fail(fail("The hub work plan has no tasks.", "invalid"));
        if (
          input.sourceMessages.length === 0 ||
          input.sourceMessages.some((message) => message.threadId !== config.coordinatorThreadId)
        ) {
          return yield* Effect.fail(
            fail("Hub work requires original messages from this coordinator conversation."),
          );
        }
        const orderedSources = input.sourceMessages.toSorted((left, right) =>
          left.messageId < right.messageId ? -1 : left.messageId > right.messageId ? 1 : 0,
        );
        const scopeKey = `source:${stableGatewayDigest(orderedSources, 64)}`;
        const sourceById = new Map<string, HubWorkSourceMessage>(
          input.sourceMessages.map((source) => [source.messageId, source]),
        );
        // The scope is the frozen set of original human messages this request was
        // decided from. Task keys address individual tasks inside it, so a retry
        // replays the same workers instead of forking new ones.
        const frozen = yield* repository
          .listByScope(principal.projectId, scopeKey)
          .pipe(Effect.mapError(serviceError));
        const frozenByKey = new Map(
          frozen.map((record) => [hubWorkLogicalTaskKey(record), record]),
        );
        // Records persisted before keyed routing carry the whole-plan digest of the
        // time. Replays of those still compare against that frozen plan.
        const legacyPlanFingerprint = frozen.some((record) => record.taskFingerprint === undefined)
          ? stableGatewayDigest({ sourceMessages: input.sourceMessages, tasks: input.tasks }, 64)
          : null;
        const decisions: Array<{
          readonly taskKey: string;
          readonly fingerprint: string;
          readonly spec: HubWorkRecord["creationSpec"];
          readonly task: (typeof input.tasks)[number];
          readonly taskSources: readonly HubWorkSourceMessage[];
          readonly targetProjectId: ProjectId;
          readonly routingReason: string | undefined;
          readonly roleId: string | undefined;
          readonly roleLabel: string | undefined;
          readonly roleCapabilities: readonly HubRoleCapability[] | undefined;
        }> = [];
        const claimedKeys = new Set<string>();
        for (const [position, task] of input.tasks.entries()) {
          const sourceIds = task.spec.contextMessageIds;
          const taskSources = sourceIds
            ? sourceIds.flatMap((id) => {
                const source = sourceById.get(id);
                return source ? [source] : [];
              })
            : input.sourceMessages;
          if (
            taskSources.length === 0 ||
            (sourceIds &&
              (new Set(sourceIds).size !== sourceIds.length ||
                sourceIds.length !== taskSources.length))
          )
            return yield* Effect.fail(
              fail("Task context references must belong to this frozen source request.", "invalid"),
            );
          const targetProjectId = task.spec.projectId ?? principal.projectId;
          yield* projectAgentService.assertCallerMayCreateThreadInProject({
            callerThreadId: input.callerThreadId,
            targetProjectId,
          });
          const taskKey =
            task.spec.taskKey === undefined
              ? hubWorkPositionalTaskKey(position)
              : normalizeHubTaskKey(task.spec.taskKey);
          if (taskKey === null)
            return yield* Effect.fail(
              fail(
                'taskKey must be 1-128 characters of lowercase letters, digits, ".", "_", ":" or "-".',
                "invalid",
              ),
            );
          if (claimedKeys.has(taskKey))
            return yield* Effect.fail(
              fail(`Task key '${taskKey}' appears twice in one hub work plan.`, "invalid"),
            );
          claimedKeys.add(taskKey);
          // The frozen key belongs to the plan, so a retry that proposes the same key
          // differently still addresses the same decision. The routing reason
          // annotates that decision and is not part of its identity. A bot's pinned
          // model is applied below, after the proposal is fingerprinted, so it never
          // changes what the coordinator's plan is compared against.
          const proposedSpec = { ...task.spec, taskKey };
          const { routingReason, ...decisionSpec } = proposedSpec;
          const fingerprint = hubWorkTaskFingerprint({
            sourceMessages: taskSources,
            spec: decisionSpec,
            title: task.title,
          });
          const existing = frozenByKey.get(taskKey);
          if (
            existing &&
            (existing.taskFingerprint === undefined
              ? existing.fingerprint !== legacyPlanFingerprint
              : existing.taskFingerprint !== fingerprint)
          ) {
            return yield* Effect.fail(
              fail(
                `Task key '${taskKey}' already names a different task in this hub request. Keep the frozen plan, or use a new taskKey for new work.`,
                "conflict",
              ),
            );
          }
          // A frozen task replays even if its role was removed from the roster.
          // Only a genuinely new decision is validated against today's config.
          const roleId = task.spec.roleId;
          let roleLabel: string | undefined;
          let roleCapabilities: readonly HubRoleCapability[] | undefined;
          let pinnedModel: ModelSelection | undefined;
          if (!existing) {
            const resolution = resolveHubRoleForTask({
              roles: config.workerRouting?.roles,
              roleId,
              targetProjectId,
            });
            if (resolution.kind === "invalid")
              return yield* Effect.fail(fail(resolution.message, "invalid"));
            if (resolution.kind === "role") {
              roleLabel = resolution.role.label;
              // A bot that names a model owns its worker's model: overriding here
              // keeps the task on the bot's model even if the coordinator passed
              // another target or never knew the pin.
              pinnedModel = resolution.role.modelSelection;
              const ceiling = hubRoleCapabilityCeiling(resolution.role);
              if (ceiling !== null) roleCapabilities = ceiling;
            }
          }
          decisions.push({
            taskKey,
            fingerprint,
            spec: pinnedModel ? { ...proposedSpec, target: pinnedModel } : proposedSpec,
            task,
            taskSources,
            targetProjectId,
            routingReason: routingReason?.trim().slice(0, 500) || undefined,
            roleId,
            roleLabel,
            roleCapabilities,
          });
        }
        const fresh = decisions.filter((decision) => !frozenByKey.has(decision.taskKey));
        // Replay is settled above, so a per-turn cap only ever refuses work that is
        // genuinely new instead of failing an already persisted request.
        if (
          fresh.length >
          Math.min(
            config.limits.maxNewWorkersPerTurn,
            DEFAULT_PROJECT_AGENT_LIMITS.maxNewWorkersPerTurn,
          )
        ) {
          return yield* Effect.fail(
            fail("The hub work plan exceeds the per-turn task limit.", "limit"),
          );
        }
        const fingerprint = hubWorkRequestFingerprint({
          sourceMessages: orderedSources,
          taskKeys: decisions.map((decision) => decision.taskKey),
        });
        const now = new Date().toISOString();
        let taskIndex = frozen.reduce((highest, record) => Math.max(highest, record.taskIndex), -1);
        const records: HubWorkRecord[] = [];
        for (const decision of fresh) {
          taskIndex += 1;
          const spec = decision.spec;
          const record = yield* Schema.decodeUnknownEffect(HubWorkRecord)({
            id: hubWorkWorkItemId({
              projectId: principal.projectId,
              scopeKey,
              taskKey: decision.taskKey,
            }),
            projectId: principal.projectId,
            ...(input.callerTurnId ? { delegationTurnId: input.callerTurnId } : {}),
            targetProjectId: decision.targetProjectId,
            requestId: input.requestId,
            scopeKey,
            fingerprint,
            taskIndex,
            taskKey: decision.taskKey,
            taskFingerprint: decision.fingerprint,
            ...(decision.routingReason === undefined
              ? {}
              : { routingReason: decision.routingReason }),
            ...(decision.roleId === undefined ? {} : { roleId: decision.roleId }),
            ...(decision.roleLabel === undefined ? {} : { roleLabel: decision.roleLabel }),
            ...(decision.roleCapabilities === undefined
              ? {}
              : { roleCapabilities: decision.roleCapabilities }),
            sourceThreadId: config.coordinatorThreadId,
            sourceMessageId: decision.taskSources[0]!.messageId,
            sourceMessages: decision.taskSources,
            creationSpec: spec,
            title:
              (
                decision.task.title ??
                decision.task.spec.title ??
                decision.task.spec.prompt.split("\n")[0] ??
                "Task"
              )
                .trim()
                .slice(0, 240) || "Task",
            workerThreadId: null,
            state: "queued",
            queueReason: "Waiting for an available worker slot",
            resultSummary: null,
            progress: null,
            slotHeld: false,
            admittedAt: null,
            admissionCommandId: null,
            admissionMessageId: null,
            admissionPreviousState: null,
            admissionPreviousSlotHeld: false,
            revision: 0,
            createdAt: now,
            updatedAt: now,
          }).pipe(Effect.mapError(serviceError));
          records.push(record);
        }
        const result = yield* repository
          .submit({
            projectId: principal.projectId,
            requestId: input.requestId,
            scopeKey,
            fingerprint,
            ...(legacyPlanFingerprint === null ? {} : { legacyFingerprint: legacyPlanFingerprint }),
            records,
          })
          .pipe(Effect.mapError(serviceError));
        const items = result.items.filter((record) =>
          claimedKeys.has(hubWorkLogicalTaskKey(record)),
        );
        yield* Effect.forEach(items, notify, { discard: true });
        return { ...result, items };
      }),

    claimNext: (projectId) =>
      Effect.gen(function* () {
        if (!isServerGroupsEnabled()) return null;
        yield* requireConfig(projectId);
        const claimed = yield* repository.claimNext(projectId).pipe(Effect.mapError(serviceError));
        if (claimed) yield* notify(claimed);
        return claimed;
      }),

    admitFollowup: (input) =>
      Effect.gen(function* () {
        const record = yield* repository
          .findByWorker(input.threadId)
          .pipe(Effect.mapError(serviceError));
        if (!record) return null;
        const config = yield* requireConfig(record.projectId);
        if (!config.enabled || config.pausedAt !== null || config.archivedAt !== null)
          return yield* Effect.fail(fail("Resume this hub before starting work.", "conflict"));
        if (record.state === "cancelled")
          return yield* Effect.fail(fail("This hub task was cancelled.", "conflict"));
        yield* projectAgentService.assertCallerMayCreateThreadInProject({
          callerThreadId: config.coordinatorThreadId,
          targetProjectId: record.targetProjectId,
        });
        if (record.admissionCommandId === input.commandId) return record;
        const admitted = yield* repository.reserveWorker(input).pipe(Effect.mapError(serviceError));
        if (!admitted) {
          const current = yield* repository.get(record.id).pipe(Effect.mapError(serviceError));
          if (current?.admissionCommandId === input.commandId) return current;
          return yield* Effect.fail(
            fail("All hub worker slots are busy. Try again when a worker finishes.", "limit"),
          );
        }
        yield* notify(admitted);
        return admitted;
      }),

    releaseFailedFollowup: (input) =>
      Effect.gen(function* () {
        const record = yield* requireRecord(input.workItemId);
        if (
          record.state !== "starting" ||
          record.admissionCommandId !== input.commandId ||
          record.admittedAt !== input.admittedAt
        )
          return;
        if (dependencies.commandReceipts) {
          const receipt = yield* dependencies.commandReceipts
            .getByCommandId({ commandId: CommandId.makeUnsafe(input.commandId) })
            .pipe(Effect.mapError(serviceError));
          if (Option.isSome(receipt) && receipt.value.status === "accepted") return;
        }
        yield* restoreFollowupAdmission(record);
      }),

    recoverFollowupAdmissions: (projectId) =>
      Effect.gen(function* () {
        if (!isServerGroupsEnabled() || !dependencies.commandReceipts) return;
        yield* requireConfig(projectId);
        const records = yield* repository.list(projectId).pipe(Effect.mapError(serviceError));
        for (const record of records) {
          if (record.state !== "starting" || !record.workerThreadId || !record.admissionCommandId)
            continue;
          const receipt = yield* dependencies.commandReceipts
            .getByCommandId({ commandId: CommandId.makeUnsafe(record.admissionCommandId) })
            .pipe(Effect.mapError(serviceError));
          if (Option.isNone(receipt) || receipt.value.status === "rejected") {
            yield* restoreFollowupAdmission(record);
          }
        }
      }),

    reconcile: (projectId) =>
      Effect.gen(function* () {
        if (!isServerGroupsEnabled()) return;
        const config = yield* requireConfig(projectId);
        const records = yield* repository.list(projectId).pipe(Effect.mapError(serviceError));
        const queued = records.filter((record) => record.state === "queued");
        if (queued.length) {
          const linkedIds = new Set(
            yield* projectAgentRepository
              .listLinkedProjectIds(projectId)
              .pipe(Effect.mapError(serviceError)),
          );
          for (const record of queued) {
            const queueReason =
              !config.enabled || config.pausedAt !== null || config.archivedAt !== null
                ? "Resume this hub before starting work"
                : record.targetProjectId !== projectId && !linkedIds.has(record.targetProjectId)
                  ? "Link this repository before starting"
                  : "Waiting for an available worker slot";
            if (record.queueReason !== queueReason)
              yield* save(record, { queueReason }).pipe(
                Effect.catchIf(
                  (error) => error.code === "conflict",
                  () => Effect.void,
                ),
              );
          }
        }
        if (!dependencies.snapshotQuery || !dependencies.queuedTurnPromotions) return;
        const mapped = records.filter((record) => record.workerThreadId !== null);
        if (mapped.length === 0) return;
        const shells = yield* dependencies.snapshotQuery
          .getThreadShellsByIds(mapped.map((record) => record.workerThreadId!))
          .pipe(Effect.mapError(serviceError));
        const pending = new Set(
          yield* dependencies.queuedTurnPromotions.listPendingThreadIds.pipe(
            Effect.mapError(serviceError),
          ),
        );
        const workers = yield* projectAgentRepository
          .listManagedWorkers(projectId)
          .pipe(Effect.mapError(serviceError));
        const shellById = new Map(shells.map((shell) => [shell.id, shell]));
        const workerById = new Map(workers.map((worker) => [worker.threadId, worker]));
        for (const record of mapped) {
          if (
            record.state !== "cancelled" &&
            record.admissionCommandId &&
            dependencies.commandReceipts
          ) {
            const receipt = yield* dependencies.commandReceipts
              .getByCommandId({ commandId: CommandId.makeUnsafe(record.admissionCommandId) })
              .pipe(Effect.mapError(serviceError));
            if (Option.isNone(receipt)) continue;
            if (receipt.value.status === "rejected") {
              yield* restoreFollowupAdmission(record);
              continue;
            }
          }
          const admissionMessage =
            record.admissionMessageId && dependencies.messages
              ? yield* dependencies.messages
                  .getByThreadAndMessageId({
                    threadId: record.workerThreadId!,
                    messageId: record.admissionMessageId,
                  })
                  .pipe(Effect.mapError(serviceError), Effect.map(Option.getOrNull))
              : null;
          const update = resolveHubWorkLifecycle({
            record,
            shell: shellById.get(record.workerThreadId!) ?? null,
            worker: workerById.get(record.workerThreadId!) ?? null,
            hasPendingTurn: pending.has(record.workerThreadId!),
            admissionMessage,
          });
          if (
            update &&
            Object.entries(update).some(
              ([key, value]) => record[key as keyof HubWorkRecord] !== value,
            )
          ) {
            yield* save(record, update).pipe(
              Effect.catchIf(
                (error) => error.code === "conflict",
                () => Effect.void,
              ),
            );
          }
        }
      }),

    attachWorker: (input) =>
      Effect.gen(function* () {
        const record = yield* requireRecord(input.workItemId);
        if (record.workerThreadId === input.workerThreadId) return record;
        if (record.workerThreadId !== null || record.state !== "starting")
          return yield* Effect.fail(fail("This hub task is not awaiting a worker.", "conflict"));
        return yield* save(record, {
          workerThreadId: input.workerThreadId,
          state: "working",
          queueReason: null,
        });
      }),

    setState: (input) =>
      Effect.gen(function* () {
        const record = yield* requireRecord(input.workItemId);
        if (record.state === "cancelled" && input.state !== "cancelled") return record;
        const resultSummary =
          input.resultSummary === undefined ? record.resultSummary : input.resultSummary;
        if (record.state === input.state && record.resultSummary === resultSummary) return record;
        if (
          input.state === "starting" ||
          (input.state === "queued" && record.workerThreadId !== null)
        )
          return yield* Effect.fail(fail("Use admission before starting hub work.", "conflict"));
        return yield* save(record, {
          state: input.state,
          resultSummary,
          slotHeld: inactiveStates.has(input.state) ? false : record.slotHeld,
        });
      }),

    updateProgress: (input) =>
      Effect.gen(function* () {
        const record = yield* requireRecord(input.workItemId);
        const principal = yield* projectAgentService.resolvePrincipalForThread(
          input.callerThreadId,
        );
        yield* assertProject(record.projectId, principal);
        if (record.workerThreadId !== input.callerThreadId || principal.kind !== "worker")
          return yield* Effect.fail(fail("Only this task's worker can update its progress."));
        const revision = record.progress?.revision ?? 0;
        if (input.expectedRevision !== revision)
          return yield* Effect.fail(fail("Progress changed. Reload and retry.", "conflict"));
        if (new Set(input.steps.map((step) => step.id)).size !== input.steps.length)
          return yield* Effect.fail(fail("Progress step identifiers must be unique.", "invalid"));
        const progress = yield* Schema.decodeUnknownEffect(HubWorkProgress)({
          revision: revision + 1,
          steps: input.steps,
          ...(input.summary !== undefined ? { summary: input.summary } : {}),
        }).pipe(Effect.mapError(serviceError));
        return yield* save(record, { progress });
      }),

    recordVisual: (input) =>
      Effect.gen(function* () {
        // Best effort: the visual already lives on the worker's thread, so a
        // card that misses it is stale, not broken. Retry a concurrent card
        // save (progress, lifecycle) instead of dropping the visual.
        for (let attempt = 0; attempt < 3; attempt += 1) {
          const record = yield* repository
            .findByWorker(input.callerThreadId)
            .pipe(Effect.mapError(serviceError));
          if (!record) return;
          if (record.visuals?.some((visual) => visual.visualId === input.visual.visualId) === true)
            return;
          const visuals = [...(record.visuals ?? []), input.visual].slice(-HUB_WORK_VISUALS_MAX);
          const failure = yield* save(record, { visuals }).pipe(
            Effect.match({ onFailure: (error) => error, onSuccess: () => null }),
          );
          if (failure === null) return;
          if (failure.code !== "conflict") {
            yield* Effect.logWarning("Hub visual mirror failed", {
              workItemId: record.id,
              error: failure.message,
            });
            return;
          }
        }
      }),

    cancel: (input, principal) =>
      Effect.gen(function* () {
        const record = yield* requireRecord(input.workItemId);
        yield* assertProject(record.projectId, principal);
        if (principal.kind !== "user" && principal.kind !== "coordinator")
          return yield* Effect.fail(fail("Only the user or coordinator can cancel queued work."));
        if (record.state === "cancelled") return record;
        if (record.state !== "queued" && record.state !== "idle")
          return yield* Effect.fail(
            fail("Stop the active worker before cancelling this task.", "conflict"),
          );
        return yield* save(record, { state: "cancelled", slotHeld: false, queueReason: null });
      }),

    list: (projectId, principal) =>
      Effect.gen(function* () {
        yield* assertProject(projectId, principal);
        yield* requireConfig(projectId);
        return (yield* repository.list(projectId).pipe(Effect.mapError(serviceError))).map(
          hubWorkItem,
        );
      }),
  };
}
