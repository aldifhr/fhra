// FILE: orchestration/Layers/ProjectMemoryReactor.ts
// Purpose: Turn settled regular-project threads into compact per-project memory notes.
// Layer: Orchestration provider reactor
//
// Extraction is best-effort and local: a settled turn is summarized with the
// configured project-memory model (or the Git text-generation model when none
// is set), and the note is stored under the server state directory for that
// project. Hubs keep their own memory system.

import type {
  OrchestrationEvent,
  OrchestrationProjectShell,
  OrchestrationThread,
} from "@fhra/contracts";
import {
  mergeProviderStartOptions,
  providerStartOptionsFromInstance,
  resolveModelSelectionInstanceId,
  resolveProviderInstance,
} from "@fhra/shared/providerInstances";
import { providerStartOptionsFromServerSettings } from "@fhra/shared/serverSettings";
import { Cause, Duration, Effect, Layer, Option, Stream } from "effect";

import { resolveThreadWorkspaceCwd } from "../../checkpointing/Utils.ts";
import { ServerConfig } from "../../config.ts";
import { TextGeneration } from "../../git/Services/TextGeneration.ts";
import { resolveTextGenerationInputForSelection } from "../../git/textGenerationSelection.ts";
import {
  projectMemoryCandidate,
  type ProjectMemoryCandidate,
} from "../../projectMemory/candidate.ts";
import {
  PROJECT_MEMORY_MAX_ENTRIES,
  readProjectMemoryEntries,
  recordProjectMemoryEntry,
} from "../../projectMemory/store.ts";
import { ServerSettingsService } from "../../serverSettings.ts";
import { OrchestrationEngineService } from "../Services/OrchestrationEngine.ts";
import {
  ProjectMemoryReactor,
  type ProjectMemoryReactorShape,
} from "../Services/ProjectMemoryReactor.ts";
import { ProjectionSnapshotQuery } from "../Services/ProjectionSnapshotQuery.ts";

const RETRY_INTERVAL_MS = 5_000;

const SETTLED_SESSION_EVENT = (
  event: OrchestrationEvent,
): event is Extract<OrchestrationEvent, { type: "thread.session-set" }> =>
  event.type === "thread.session-set" &&
  event.payload.session.activeTurnId === null &&
  event.payload.session.lastError === null &&
  (event.payload.session.status === "ready" || event.payload.session.status === "idle");

export const makeProjectMemoryReactorLive = () =>
  Layer.effect(
    ProjectMemoryReactor,
    Effect.gen(function* () {
      const engine = yield* OrchestrationEngineService;
      const query = yield* ProjectionSnapshotQuery;
      const serverConfig = yield* ServerConfig;
      const serverSettings = yield* ServerSettingsService;
      const textGeneration = yield* TextGeneration;

      const resolveRouting = Effect.fnUntraced(function* () {
        const settings = yield* serverSettings.getSettings;
        const selection =
          settings.projectMemoryModelSelection ?? settings.textGenerationModelSelection;
        const instance = resolveProviderInstance(settings, {
          provider: selection.provider,
          instanceId: resolveModelSelectionInstanceId(selection),
        });
        if (!instance?.enabled) return null;
        return resolveTextGenerationInputForSelection(
          selection,
          mergeProviderStartOptions(
            providerStartOptionsFromServerSettings(settings),
            providerStartOptionsFromInstance(instance),
          ),
          instance.driver,
        );
      });

      const processSettlement = Effect.fnUntraced(function* (
        event: Extract<OrchestrationEvent, { type: "thread.session-set" }>,
      ) {
        // The settlement event can be visible before the assistant message it
        // belongs to is projected. A short bounded poll avoids summarizing the
        // previous answer while keeping extraction off the turn's critical path.
        const loadCandidate = Effect.gen(function* () {
          const threadOption = yield* query
            .getThreadDetailById(event.payload.threadId)
            .pipe(Effect.catch(() => Effect.succeed(Option.none())));
          const thread = Option.getOrUndefined(threadOption);
          if (!thread) return null;
          const projectOption = yield* query
            .getProjectShellById(thread.projectId)
            .pipe(Effect.catch(() => Effect.succeed(Option.none())));
          const project = Option.getOrUndefined(projectOption);
          if (!project) return null;
          const candidate = projectMemoryCandidate({ event, thread, project });
          return candidate ? { thread, project, candidate } : null;
        });

        let loaded: {
          readonly thread: OrchestrationThread;
          readonly project: OrchestrationProjectShell;
          readonly candidate: ProjectMemoryCandidate;
        } | null = null;
        for (let attempt = 0; attempt < 3; attempt += 1) {
          if (attempt > 0) yield* Effect.sleep(Duration.millis(500));
          loaded = yield* loadCandidate;
          if (loaded) break;
        }
        if (!loaded) return;
        const { thread, project, candidate } = loaded;

        const existing = yield* readProjectMemoryEntries({
          stateDir: serverConfig.stateDir,
          projectId: thread.projectId,
          limit: PROJECT_MEMORY_MAX_ENTRIES,
        });
        if (existing.some((entry) => entry.assistantMessageId === candidate.assistantMessageId)) {
          return;
        }

        const routing = yield* resolveRouting();
        if (!routing) {
          yield* Effect.logDebug("project memory skipped: no text-generation model", {
            threadId: thread.id,
          });
          return;
        }
        const cwd =
          resolveThreadWorkspaceCwd({ thread, projects: [project] }) ?? project.workspaceRoot;
        const previousRecap = existing.find((entry) => entry.threadId === thread.id)?.text;

        const generated = yield* textGeneration.generateThreadRecap({
          cwd,
          newMaterial: candidate.newMaterial,
          ...(previousRecap ? { previousRecap } : {}),
          model: routing.modelSelection.model,
          modelSelection: routing.modelSelection,
          ...(routing.providerOptions ? { providerOptions: routing.providerOptions } : {}),
        });
        const recap = generated.recap.trim();
        if (recap.length === 0) return;

        yield* recordProjectMemoryEntry({
          stateDir: serverConfig.stateDir,
          projectId: thread.projectId,
          entry: {
            threadId: candidate.threadId,
            turnId: candidate.turnId,
            assistantMessageId: candidate.assistantMessageId,
            title: candidate.title,
            text: recap,
            createdAt: new Date().toISOString(),
          },
        });
      });

      const runSession = Effect.scoped(
        Effect.gen(function* () {
          // Attach the subscriber before reading the snapshot so events that land
          // between the two are replayed. Older turns are not backfilled.
          const events = yield* engine.subscribeDomainEvents;
          const snapshot = yield* query.getShellSnapshot();
          yield* events.pipe(
            Stream.filter((event) => event.sequence > snapshot.snapshotSequence),
            Stream.filter(SETTLED_SESSION_EVENT),
            Stream.runForEach((event) =>
              processSettlement(event).pipe(
                Effect.catchCause((cause) => {
                  if (Cause.hasInterruptsOnly(cause)) return Effect.failCause(cause);
                  return Effect.logWarning("project memory extraction failed", {
                    cause: Cause.pretty(cause),
                  });
                }),
              ),
            ),
          );
        }),
      );

      const start: ProjectMemoryReactorShape["start"] = () =>
        Effect.forkScoped(
          Effect.forever(
            runSession.pipe(
              Effect.catchCause((cause) => {
                if (Cause.hasInterruptsOnly(cause)) return Effect.failCause(cause);
                return Effect.logWarning("project memory consumer stopped; restarting", {
                  cause: Cause.pretty(cause),
                });
              }),
              Effect.andThen(Effect.sleep(Duration.millis(RETRY_INTERVAL_MS))),
            ),
          ),
        ).pipe(Effect.asVoid);

      return { start } satisfies ProjectMemoryReactorShape;
    }),
  );

export const ProjectMemoryReactorLive = makeProjectMemoryReactorLive();
