// FILE: CustomEndpointAdapter.ts
// Purpose: Runs a Settings → Providers → Custom providers endpoint as a live
//          provider session. Fhra owns the turn loop (customOpenAiCompatible), so
//          no CLI process is spawned: the adapter keeps the transcript and
//          streams the endpoint's text, usage, and completion as runtime events.
// Layer: Server provider adapter (in-process, no child process)
// Exports: CustomEndpointAdapterLive

import crypto from "node:crypto";

import {
  EventId,
  ThreadId,
  TurnId,
  type CustomEndpointProviderStartOptions,
  type CustomProvider,
  type ProviderRuntimeEvent,
  type ProviderSession,
  type ProviderSessionStartInput,
  type ProviderTurnStartResult,
} from "@fhra/contracts";
import type { UniversalToolCallingMessage } from "@fhra/shared/universalToolCalling";
import { DateTime, Effect, Layer, Option, PubSub, Random, Stream } from "effect";

import { ServerSettingsService } from "../../serverSettings.ts";
import { streamCustomProviderTurn } from "../customOpenAiCompatible.ts";
import {
  ProviderAdapterRequestError,
  ProviderAdapterSessionNotFoundError,
  ProviderAdapterValidationError,
  type ProviderAdapterError,
} from "../Errors.ts";
import type { ProviderAdapterShape } from "../Services/ProviderAdapter.ts";
import {
  CustomEndpointAdapter,
  type CustomEndpointAdapterShape,
} from "../Services/CustomEndpointAdapter.ts";

const PROVIDER = "customEndpoint" as const;

interface EndpointConnection {
  readonly name: string;
  readonly baseUrl: string;
  readonly apiKey: string;
  model: string;
}

interface EndpointSession {
  session: ProviderSession;
  readonly connection: EndpointConnection;
  /**
   * The transcript this turn loop continues. An OpenAI-compatible endpoint keeps
   * no server-side session, so Fhra owns the conversation the model reads.
   */
  messages: UniversalToolCallingMessage[];
  controller: AbortController | null;
  activeTurnId: TurnId | null;
  inputTokens: number;
  outputTokens: number;
}

function endpointFromStartOptions(
  providerOptions: ProviderSessionStartInput["providerOptions"],
): EndpointConnection | null {
  const endpoint: CustomEndpointProviderStartOptions | undefined = providerOptions?.customEndpoint;
  const baseUrl = endpoint?.baseUrl?.trim() ?? "";
  if (!baseUrl) {
    return null;
  }
  return {
    name: endpoint?.name?.trim() || baseUrl,
    baseUrl,
    apiKey: endpoint?.apiKey?.trim() ?? "",
    model: endpoint?.model?.trim() ?? "",
  };
}

/** The stored endpoint as the turn loop needs it. */
function endpointFromProvider(endpoint: CustomProvider): EndpointConnection {
  return {
    name: endpoint.name.trim() || endpoint.id,
    baseUrl: endpoint.baseUrl.trim(),
    apiKey: endpoint.apiKey.trim(),
    model: endpoint.model.trim(),
  };
}

const makeCustomEndpointAdapter = Effect.gen(function* () {
  const runtimeEventPubSub = yield* PubSub.unbounded<ProviderRuntimeEvent>();
  const serverSettings = Option.getOrUndefined(yield* Effect.serviceOption(ServerSettingsService));
  const nextEventId = Effect.map(Random.nextUUIDv4, (id) => EventId.makeUnsafe(id));
  const nowIso = Effect.map(DateTime.now, DateTime.formatIso);
  const sessions = new Map<ThreadId, EndpointSession>();

  const offer = (event: ProviderRuntimeEvent) =>
    PubSub.publish(runtimeEventPubSub, event).pipe(Effect.asVoid);

  const stampEvent = <T extends Omit<ProviderRuntimeEvent, "eventId" | "createdAt">>(
    event: T,
  ): Effect.Effect<ProviderRuntimeEvent> =>
    Effect.gen(function* () {
      const eventId = yield* nextEventId;
      const createdAt = yield* nowIso;
      return { ...event, eventId, createdAt } as ProviderRuntimeEvent;
    });

  /**
   * The endpoint's connection as Settings stores it. Server settings are its only
   * authority: the API key never travels from the browser, so a session started
   * without start options still finds its endpoint here.
   */
  const readStoredEndpoint = (
    instanceId: string | undefined,
  ): Effect.Effect<CustomProvider | null> =>
    Effect.gen(function* () {
      if (serverSettings === undefined) return null;
      const endpoints = yield* serverSettings.getSettings.pipe(
        Effect.map((settings) => settings.customProviders),
        Effect.catch(() => Effect.succeed<ReadonlyArray<CustomProvider>>([])),
      );
      return (
        endpoints.find((candidate) => candidate.id === instanceId) ??
        endpoints.find((candidate) => candidate.enabled) ??
        null
      );
    });

  const requireSession = (
    threadId: ThreadId,
  ): Effect.Effect<EndpointSession, ProviderAdapterError> =>
    Effect.gen(function* () {
      const context = sessions.get(threadId);
      if (!context) {
        return yield* new ProviderAdapterSessionNotFoundError({ provider: PROVIDER, threadId });
      }
      return context;
    });

  /**
   * Runs one dispatched turn. Everything it can fail with is reported as the
   * turn's own completion, so the fiber it runs in never fails.
   */
  const runTurn = (input: {
    readonly context: EndpointSession;
    readonly turnId: TurnId;
    readonly prompt: string;
  }): Effect.Effect<void> =>
    Effect.gen(function* () {
      const { context, turnId, prompt } = input;
      const threadId = context.session.threadId;
      const controller = new AbortController();
      context.controller = controller;
      context.activeTurnId = turnId;
      context.messages = [...context.messages, { role: "user", content: prompt }];
      let answer = "";

      const events = Stream.fromAsyncIterable(
        streamCustomProviderTurn({
          provider: {
            name: context.connection.name,
            baseUrl: context.connection.baseUrl,
            apiKey: context.connection.apiKey,
          },
          model: context.connection.model,
          messages: context.messages,
          // No tools are offered yet: an endpoint turn answers in text, so a
          // call the model still invents is reported, never executed.
          tools: [],
          executeTool: async () => "No tools are available in this session.",
          signal: controller.signal,
        }),
        (cause) =>
          new ProviderAdapterRequestError({
            provider: PROVIDER,
            method: "turns",
            detail: cause instanceof Error ? cause.message : String(cause),
          }),
      );

      const failure = yield* Stream.runForEach(events, (event) =>
        Effect.gen(function* () {
          switch (event.type) {
            case "text-delta": {
              if (event.text.length === 0) return;
              answer += event.text;
              yield* offer(
                (yield* stampEvent({
                  type: "content.delta",
                  provider: PROVIDER,
                  threadId,
                  turnId,
                  payload: { streamKind: "assistant_text", delta: event.text },
                })) as ProviderRuntimeEvent,
              );
              return;
            }
            case "reasoning-delta": {
              if (event.text.length === 0) return;
              yield* offer(
                (yield* stampEvent({
                  type: "content.delta",
                  provider: PROVIDER,
                  threadId,
                  turnId,
                  payload: { streamKind: "reasoning_text", delta: event.text },
                })) as ProviderRuntimeEvent,
              );
              return;
            }
            case "usage": {
              const inputTokens = event.inputTokens ?? 0;
              const outputTokens = event.outputTokens ?? 0;
              context.inputTokens += inputTokens;
              context.outputTokens += outputTokens;
              yield* offer(
                (yield* stampEvent({
                  type: "thread.token-usage.updated",
                  provider: PROVIDER,
                  threadId,
                  turnId,
                  payload: {
                    usage: {
                      usedTokens: context.inputTokens + context.outputTokens,
                      inputTokens: context.inputTokens,
                      outputTokens: context.outputTokens,
                      lastInputTokens: inputTokens,
                      lastOutputTokens: outputTokens,
                    },
                  },
                })) as ProviderRuntimeEvent,
              );
              return;
            }
            case "tool-call": {
              yield* Effect.logWarning("custom endpoint answered with an unavailable tool", {
                provider: PROVIDER,
                threadId,
                tool: event.call.name,
              });
              return;
            }
            case "done":
              return;
          }
        }),
      ).pipe(
        Effect.as<ProviderAdapterError | null>(null),
        Effect.catch((error) => Effect.succeed<ProviderAdapterError | null>(error)),
      );

      // A forked turn releases its own ownership, whichever way it ended.
      context.controller = null;
      context.activeTurnId = null;
      const updatedAt = yield* nowIso;
      context.session = {
        ...context.session,
        status: failure === null ? "ready" : context.session.status,
        updatedAt,
      };

      if (failure !== null) {
        yield* offer(
          (yield* stampEvent({
            type: "turn.completed",
            provider: PROVIDER,
            threadId,
            turnId,
            payload: {
              state: controller.signal.aborted ? "interrupted" : "failed",
              errorMessage: failure.message,
            },
          })) as ProviderRuntimeEvent,
        );
        return;
      }

      if (answer.length > 0) {
        context.messages = [...context.messages, { role: "assistant", content: answer }];
      }
      yield* offer(
        (yield* stampEvent({
          type: "turn.completed",
          provider: PROVIDER,
          threadId,
          turnId,
          payload: { state: "completed", stopReason: "stop" },
        })) as ProviderRuntimeEvent,
      );
    });

  const startSession = (
    input: ProviderSessionStartInput,
  ): Effect.Effect<ProviderSession, ProviderAdapterError> =>
    Effect.gen(function* () {
      const fromOptions = endpointFromStartOptions(input.providerOptions);
      const stored =
        fromOptions === null ? yield* readStoredEndpoint(input.providerInstanceId) : null;
      const connection = fromOptions ?? (stored === null ? null : endpointFromProvider(stored));
      if (!connection) {
        return yield* new ProviderAdapterValidationError({
          provider: PROVIDER,
          operation: "startSession",
          issue: "The endpoint has no base URL configured",
        });
      }
      const model = input.modelSelection?.model?.trim() || connection.model;
      if (!model) {
        return yield* new ProviderAdapterValidationError({
          provider: PROVIDER,
          operation: "startSession",
          issue: "The endpoint has no model selected",
        });
      }
      const createdAt = yield* nowIso;
      // A restart always starts a fresh transcript: the endpoint keeps no
      // session of its own, so a resumed cursor has nothing to continue.
      const session: ProviderSession = {
        provider: PROVIDER,
        status: "ready",
        runtimeMode: input.runtimeMode,
        ...(input.cwd ? { cwd: input.cwd } : {}),
        ...(input.providerInstanceId ? { providerInstanceId: input.providerInstanceId } : {}),
        model,
        threadId: input.threadId,
        createdAt,
        updatedAt: createdAt,
      };
      sessions.set(input.threadId, {
        session,
        connection: { ...connection, model },
        messages: [],
        controller: null,
        activeTurnId: null,
        inputTokens: 0,
        outputTokens: 0,
      });
      yield* offer(
        (yield* stampEvent({
          type: "session.started",
          provider: PROVIDER,
          threadId: input.threadId,
          payload: { message: "Endpoint session ready" },
        })) as ProviderRuntimeEvent,
      );
      yield* offer(
        (yield* stampEvent({
          type: "session.state.changed",
          provider: PROVIDER,
          threadId: input.threadId,
          payload: { state: "ready", reason: "Endpoint session ready" },
        })) as ProviderRuntimeEvent,
      );
      return session;
    });

  const sendTurn: ProviderAdapterShape<ProviderAdapterError>["sendTurn"] = (input) =>
    Effect.gen(function* () {
      const context = yield* requireSession(input.threadId);
      if (context.controller !== null) {
        return yield* new ProviderAdapterValidationError({
          provider: PROVIDER,
          operation: "sendTurn",
          issue: "The endpoint is still answering the previous turn",
          reason: "session-busy",
        });
      }
      if ((input.attachments?.length ?? 0) > 0) {
        return yield* new ProviderAdapterValidationError({
          provider: PROVIDER,
          operation: "sendTurn",
          issue: "Custom endpoints do not accept attachments",
        });
      }
      const prompt = input.input?.trim() ?? "";
      if (!prompt) {
        return yield* new ProviderAdapterValidationError({
          provider: PROVIDER,
          operation: "sendTurn",
          issue: "A turn needs a message",
        });
      }
      const selectedModel = input.modelSelection?.model?.trim();
      if (selectedModel && selectedModel !== context.connection.model) {
        context.connection.model = selectedModel;
      }
      const turnId = TurnId.makeUnsafe(crypto.randomUUID());
      const updatedAt = yield* nowIso;
      context.session = {
        ...context.session,
        status: "running",
        activeTurnId: turnId,
        ...(selectedModel ? { model: selectedModel } : {}),
        updatedAt,
      };
      yield* offer(
        (yield* stampEvent({
          type: "turn.started",
          provider: PROVIDER,
          threadId: input.threadId,
          turnId,
          payload: { model: context.connection.model },
        })) as ProviderRuntimeEvent,
      );
      // The stream reports the answer while the dispatch returns its turn id, so
      // a caller can interrupt a turn that is still arriving.
      yield* Effect.forkDetach(runTurn({ context, turnId, prompt }));
      const result: ProviderTurnStartResult = { threadId: input.threadId, turnId };
      return result;
    });

  const interruptTurn: ProviderAdapterShape<ProviderAdapterError>["interruptTurn"] = (threadId) =>
    Effect.sync(() => {
      sessions.get(threadId)?.controller?.abort();
    });

  const respondToRequest: ProviderAdapterShape<ProviderAdapterError>["respondToRequest"] = (
    threadId,
    requestId,
  ) =>
    Effect.fail(
      new ProviderAdapterValidationError({
        provider: PROVIDER,
        operation: "respondToRequest",
        issue: `No approval is pending for ${requestId} in ${threadId}`,
      }),
    );

  const respondToUserInput: ProviderAdapterShape<ProviderAdapterError>["respondToUserInput"] = (
    threadId,
    requestId,
  ) =>
    Effect.fail(
      new ProviderAdapterValidationError({
        provider: PROVIDER,
        operation: "respondToUserInput",
        issue: `No question is pending for ${requestId} in ${threadId}`,
      }),
    );

  const stopSession: ProviderAdapterShape<ProviderAdapterError>["stopSession"] = (threadId) =>
    Effect.gen(function* () {
      const context = sessions.get(threadId);
      if (!context) return;
      context.controller?.abort();
      sessions.delete(threadId);
      yield* offer(
        (yield* stampEvent({
          type: "session.exited",
          provider: PROVIDER,
          threadId,
          payload: { reason: "Stopped", exitKind: "graceful" },
        })) as ProviderRuntimeEvent,
      );
    });

  const listSessions: ProviderAdapterShape<ProviderAdapterError>["listSessions"] = () =>
    Effect.sync(() => [...sessions.values()].map((context) => context.session));

  const hasSession: ProviderAdapterShape<ProviderAdapterError>["hasSession"] = (threadId) =>
    Effect.sync(() => sessions.has(threadId));

  /** A restart-session runtime has no native transcript to read back. */
  const readThread: ProviderAdapterShape<ProviderAdapterError>["readThread"] = (threadId) =>
    Effect.gen(function* () {
      const context = yield* requireSession(threadId);
      return {
        threadId,
        turns: [],
        ...(context.session.cwd ? { cwd: context.session.cwd } : {}),
        ...(context.session.model ? { lastUsedModel: { model: context.session.model } } : {}),
      };
    });

  /** Drops the last turns from the transcript Fhra owns; nothing native rewinds. */
  const rollbackThread: ProviderAdapterShape<ProviderAdapterError>["rollbackThread"] = (
    threadId,
    numTurns,
  ) =>
    Effect.gen(function* () {
      const context = yield* requireSession(threadId);
      const keptTurns = Math.max(0, numTurns);
      const kept: UniversalToolCallingMessage[] = [];
      let seen = 0;
      for (const message of context.messages) {
        if (message.role === "user") {
          seen += 1;
        }
        if (seen >= keptTurns) {
          kept.push(message);
        }
      }
      context.messages = kept;
      return yield* readThread(threadId);
    });

  const stopAll: ProviderAdapterShape<ProviderAdapterError>["stopAll"] = () =>
    Effect.sync(() => {
      for (const context of sessions.values()) {
        context.controller?.abort();
      }
      sessions.clear();
    });

  /**
   * The endpoint's catalog is what Settings last fetched for it, so the picker
   * offers models without a network round trip and an offline endpoint keeps the
   * models it reported before.
   */
  const listModels: NonNullable<ProviderAdapterShape<ProviderAdapterError>["listModels"]> = (
    input,
  ) =>
    Effect.gen(function* () {
      const endpoints =
        serverSettings === undefined
          ? null
          : yield* serverSettings.getSettings.pipe(
              Effect.map((value) => value.customProviders),
              Effect.catch(() => Effect.succeed(null)),
            );
      const endpoint =
        endpoints?.find((candidate) => candidate.id === input.instanceId) ??
        endpoints?.find((candidate) => candidate.enabled);
      if (!endpoint) {
        return { models: [], source: "custom-providers" };
      }
      return {
        models: endpoint.models.map((model) => ({
          slug: model.id,
          name: model.name?.trim() || model.id,
          upstreamProviderId: endpoint.id,
          upstreamProviderName: endpoint.name,
        })),
        source: "custom-providers",
      };
    });

  const adapter: CustomEndpointAdapterShape = {
    provider: PROVIDER,
    capabilities: {
      sessionModelSwitch: "in-session",
      conversationRollback: "restart-session",
      supportsRuntimeModelList: true,
    },
    startSession,
    sendTurn,
    interruptTurn,
    respondToRequest,
    respondToUserInput,
    stopSession,
    listSessions,
    hasSession,
    readThread,
    rollbackThread,
    stopAll,
    streamEvents: Stream.fromPubSub(runtimeEventPubSub),
    listModels,
  };

  return adapter;
});

export const CustomEndpointAdapterLive = Layer.effect(
  CustomEndpointAdapter,
  makeCustomEndpointAdapter,
);
