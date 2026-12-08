import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  DEFAULT_SERVER_SETTINGS,
  MessageId,
  ProjectId,
  SpaceId,
  ThreadId,
  TurnId,
  type OrchestrationEvent,
  type OrchestrationMessage,
  type OrchestrationProjectShell,
  type OrchestrationThread,
} from "@fhra/contracts";
import { Effect, Layer, Option, Queue, Stream } from "effect";
import { describe, expect, it } from "vitest";

import { ServerConfig, type ServerConfigShape } from "../../config.ts";
import { TextGeneration, type TextGenerationShape } from "../../git/Services/TextGeneration.ts";
import { ServerSettingsService, type ServerSettingsShape } from "../../serverSettings.ts";
import { ProjectMemoryReactor } from "../Services/ProjectMemoryReactor.ts";
import { OrchestrationEngineService } from "../Services/OrchestrationEngine.ts";
import type { OrchestrationEngineShape } from "../Services/OrchestrationEngine.ts";
import { ProjectionSnapshotQuery } from "../Services/ProjectionSnapshotQuery.ts";
import type { ProjectionSnapshotQueryShape } from "../Services/ProjectionSnapshotQuery.ts";
import { ProjectMemoryReactorLive } from "./ProjectMemoryReactor.ts";
import { readProjectMemoryEntries } from "../../projectMemory/store.ts";

const now = Date.parse("2026-01-02T10:00:00.000Z");
const threadId = ThreadId.makeUnsafe("memory-thread");
const projectId = ProjectId.makeUnsafe("memory-project");

const message = (patch: Partial<OrchestrationMessage> = {}): OrchestrationMessage => ({
  id: MessageId.makeUnsafe("assistant-1"),
  role: "assistant",
  text: "Rewrote the uploader retry budget and added focused tests.",
  turnId: TurnId.makeUnsafe("turn-1"),
  streaming: false,
  source: "native",
  createdAt: new Date(now - 60_000).toISOString(),
  updatedAt: new Date(now - 10_000).toISOString(),
  ...patch,
});

const thread: OrchestrationThread = {
  id: threadId,
  projectId,
  title: "Retry budget",
  modelSelection: { provider: "codex", model: "gpt-5-codex" },
  runtimeMode: "full-access",
  interactionMode: "default",
  branch: null,
  worktreePath: null,
  parentThreadId: null,
  createdAt: new Date(now - 600_000).toISOString(),
  updatedAt: new Date(now).toISOString(),
  latestTurn: null,
  handoff: null,
  messages: [
    message({ id: MessageId.makeUnsafe("user-1"), role: "user", text: "Add a retry budget." }),
    message(),
  ],
  session: {
    threadId,
    status: "ready",
    providerName: "codex",
    runtimeMode: "full-access",
    activeTurnId: null,
    lastError: null,
    updatedAt: new Date(now).toISOString(),
  },
  activities: [],
  proposedPlans: [],
  checkpoints: [],
  deletedAt: null,
};

const project = (kind: OrchestrationProjectShell["kind"]): OrchestrationProjectShell => ({
  id: projectId,
  kind,
  title: "Uploader",
  workspaceRoot: "/tmp/uploader",
  defaultModelSelection: null,
  scripts: [],
  isPinned: false,
  spaceId: SpaceId.makeUnsafe("space-1"),
  additionalFolders: [],
  createdAt: new Date(now - 600_000).toISOString(),
  updatedAt: new Date(now).toISOString(),
});

const settlement = {
  type: "thread.session-set",
  sequence: 1,
  payload: { threadId, session: thread.session },
} as unknown as OrchestrationEvent;

async function runReactorTest(input: {
  projectKind: OrchestrationProjectShell["kind"];
  settings?: typeof DEFAULT_SERVER_SETTINGS;
  recap?: string;
  expectEntry?: boolean;
}) {
  const stateDir = fs.mkdtempSync(path.join(os.tmpdir(), "fhra-memory-reactor-"));
  const events = Effect.runSync(Queue.unbounded<OrchestrationEvent>());
  const settings = input.settings ?? DEFAULT_SERVER_SETTINGS;
  const engine = {
    subscribeDomainEvents: Effect.succeed(Stream.fromQueue(events)),
  } as unknown as OrchestrationEngineShape;
  const query = {
    getShellSnapshot: () => Effect.succeed({ snapshotSequence: 0 }),
    getThreadDetailById: () => Effect.succeed(Option.some(thread)),
    getProjectShellById: () => Effect.succeed(Option.some(project(input.projectKind))),
  } as unknown as ProjectionSnapshotQueryShape;
  const recapRequests: Array<{ readonly model: string }> = [];
  const textGeneration = {
    generateThreadRecap: (request: { readonly model: string }) => {
      recapRequests.push(request);
      return Effect.succeed({ recap: input.recap ?? "Recap from the turn." });
    },
  } as unknown as TextGenerationShape;

  const program = Effect.scoped(
    Effect.gen(function* () {
      const reactor = yield* ProjectMemoryReactor;
      yield* reactor.start();
      yield* Queue.offer(events, settlement);
      const attempts = input.expectEntry === false ? 6 : 40;
      for (let attempt = 0; attempt < attempts; attempt += 1) {
        const entries = yield* readProjectMemoryEntries({
          stateDir,
          projectId,
          limit: 10,
        });
        if (entries.length > 0) return { entries, recapRequests };
        yield* Effect.sleep(50);
      }
      return { entries: [], recapRequests };
    }),
  );

  try {
    return await Effect.runPromise(
      program.pipe(
        Effect.provide(
          ProjectMemoryReactorLive.pipe(
            Layer.provide(
              Layer.mergeAll(
                Layer.succeed(ServerConfig, { stateDir } as ServerConfigShape),
                Layer.succeed(ServerSettingsService, {
                  getSettings: Effect.succeed(settings),
                } as unknown as ServerSettingsShape),
                Layer.succeed(TextGeneration, textGeneration),
                Layer.succeed(OrchestrationEngineService, engine),
                Layer.succeed(ProjectionSnapshotQuery, query),
              ),
            ),
          ),
        ),
      ),
    );
  } finally {
    fs.rmSync(stateDir, { recursive: true, force: true });
  }
}

describe("project memory reactor", () => {
  it("records a settled regular-project turn", async () => {
    const { entries } = await runReactorTest({ projectKind: "project" });
    expect(entries.map((entry) => entry.text)).toEqual(["Recap from the turn."]);
    expect(entries[0]?.assistantMessageId).toBe("assistant-1");
  });

  it("uses the Git text-generation model when project memory inherits", async () => {
    const settings = {
      ...DEFAULT_SERVER_SETTINGS,
      textGenerationModelSelection: {
        provider: "codex" as const,
        instanceId: "codex" as const,
        model: "gpt-5.5",
      },
      projectMemoryModelSelection: null,
    };
    const { recapRequests } = await runReactorTest({ projectKind: "project", settings });
    expect(recapRequests.map((request) => request.model)).toEqual(["gpt-5.5"]);
  });

  it("uses the explicit project-memory model instead of the Git model", async () => {
    const settings = {
      ...DEFAULT_SERVER_SETTINGS,
      textGenerationModelSelection: {
        provider: "codex" as const,
        instanceId: "codex" as const,
        model: "gpt-5.5",
      },
      projectMemoryModelSelection: {
        provider: "codex" as const,
        instanceId: "codex" as const,
        model: "gpt-6.1",
      },
    };
    const { recapRequests } = await runReactorTest({ projectKind: "project", settings });
    expect(recapRequests.map((request) => request.model)).toEqual(["gpt-6.1"]);
  });

  it("does not record hubs or chats", async () => {
    for (const projectKind of ["group", "chat", "studio"] as const) {
      const { entries } = await runReactorTest({ projectKind, expectEntry: false });
      expect(entries).toEqual([]);
    }
  });
});
