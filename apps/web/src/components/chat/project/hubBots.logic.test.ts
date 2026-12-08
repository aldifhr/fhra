// FILE: hubBots.logic.test.ts
// Purpose: Covers the Hubs panel's bot roster edits — ids derived from a name,
//          validation, add/update/remove, and the configure payload a save sends.
// Layer: Chat panel logic tests

import { ProjectAgentConfig, ProjectId, ThreadId } from "@fhra/contracts";
import type { HubRole, ModelSelection } from "@fhra/contracts";
import { describe, expect, it } from "vitest";

import {
  HUB_BOT_COUNT_MAX,
  addHubBot,
  applyHubBotTemplate,
  buildHubBotsConfigureInput,
  hubBotRoles,
  removeHubBot,
  resolveHubBotDefaultModel,
  resolveHubBotDraft,
  updateHubBot,
  validateHubBotDraft,
  type HubBotDraft,
} from "./hubBots.logic";
import { HUB_BOT_TEMPLATES, type HubBotTemplate } from "@fhra/contracts";

const PROJECT_ID = ProjectId.makeUnsafe("project-hub-1");
const HUB_DEFAULT: ModelSelection = { provider: "codex", model: "gpt-5-codex" };
const REVIEWER_MODEL: ModelSelection = { provider: "claudeAgent", model: "claude-opus-4" };

function config(roles: readonly HubRole[]): ProjectAgentConfig {
  return ProjectAgentConfig.makeUnsafe({
    projectId: PROJECT_ID,
    coordinatorThreadId: ThreadId.makeUnsafe("thread-coordinator"),
    coordinatorName: "alpha Coordinator",
    coordinatorModelSelection: HUB_DEFAULT,
    workerRouting: { modelSelection: HUB_DEFAULT, roles },
    limits: {
      maxConcurrentWorkers: 3,
      maxNewWorkersPerTurn: 8,
      maxWorkerCreationsPerGoal: 40,
      maxAutomaticContinuationsPerGoal: 20,
      maxRepairRoundsPerTask: 2,
    },
    captureEnabled: true,
    enabled: true,
    automationId: null,
    revision: 7,
    createdAt: "2026-09-01T00:00:00.000Z",
    updatedAt: "2026-09-01T00:00:00.000Z",
    disabledAt: null,
    goal: "ship the docs",
  });
}

function draft(overrides: Partial<HubBotDraft> = {}): HubBotDraft {
  return {
    name: "Reviewer",
    instructions: "Review diffs for regressions.",
    modelSelection: HUB_DEFAULT,
    readOnly: false,
    ...overrides,
  };
}

const COORDINATOR_ROLE: HubRole = {
  id: "cto",
  label: "CTO",
  kind: "coordinator",
  brief: "Route work.",
};

describe("hubBots.logic", () => {
  it("lists the hub's bots and leaves the coordinator out", () => {
    const roles: HubRole[] = [
      COORDINATOR_ROLE,
      { id: "qa", label: "QA", kind: "worker", brief: "", readOnly: true },
    ];
    expect(hubBotRoles(roles).map((role) => role.id)).toEqual(["qa"]);
  });

  it("adds a bot with an id derived from its name", () => {
    const result = addHubBot({
      roles: [COORDINATOR_ROLE],
      draft: draft({ name: "Docs Writer" }),
      defaultModelSelection: HUB_DEFAULT,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.roles.map((role) => role.id)).toEqual(["cto", "docs-writer"]);
    expect(result.roles[1]).toMatchObject({ kind: "worker", label: "Docs Writer" });
    // The draft matches the hub default, so the bot follows it instead of
    // freezing today's model.
    expect(result.roles[1]?.modelSelection).toBeUndefined();
  });

  it("pins a bot's model only when it differs from the hub default", () => {
    const result = addHubBot({
      roles: [],
      draft: draft({ modelSelection: REVIEWER_MODEL }),
      defaultModelSelection: HUB_DEFAULT,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.roles[0]?.modelSelection).toEqual(REVIEWER_MODEL);
  });

  it("keeps ids unique when two bots share a name", () => {
    const first = addHubBot({
      roles: [],
      draft: draft({ name: "Docs" }),
      defaultModelSelection: HUB_DEFAULT,
    });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const second = addHubBot({
      roles: first.roles,
      draft: draft({ name: "Docs!" }),
      defaultModelSelection: HUB_DEFAULT,
    });
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.roles.map((role) => role.id)).toEqual(["docs", "docs-2"]);
  });

  it("refuses a second bot with the same name", () => {
    const result = addHubBot({
      roles: [{ id: "reviewer", label: "Reviewer", kind: "worker", brief: "" }],
      draft: draft(),
      defaultModelSelection: HUB_DEFAULT,
    });
    expect(result).toEqual({ ok: false, error: "Another bot is already called 'Reviewer'." });
  });

  it("refuses a nameless bot and an over-limit roster", () => {
    expect(validateHubBotDraft({ roles: [], botId: null, draft: draft({ name: "   " }) })).toBe(
      "Give the bot a name.",
    );
    const roles: HubRole[] = Array.from({ length: HUB_BOT_COUNT_MAX }, (_, index) => ({
      id: `bot-${index}`,
      label: `Bot ${index}`,
      kind: "worker" as const,
      brief: "",
    }));
    expect(validateHubBotDraft({ roles, botId: null, draft: draft() })).toBe(
      `A hub can have at most ${HUB_BOT_COUNT_MAX} bots.`,
    );
  });

  it("edits a bot in place and keeps the fields the dialog does not edit", () => {
    const roles: HubRole[] = [
      {
        id: "qa",
        label: "QA",
        kind: "worker",
        brief: "Old",
        readOnly: true,
        repositoryScope: [PROJECT_ID],
        allowedCapabilities: ["thread:read"],
      },
    ];
    const result = updateHubBot({
      roles,
      botId: "qa",
      draft: draft({ name: "Quality", instructions: "New", readOnly: false }),
      defaultModelSelection: HUB_DEFAULT,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const bot = result.roles[0];
    expect(bot).toMatchObject({
      id: "qa",
      label: "Quality",
      brief: "New",
      repositoryScope: [PROJECT_ID],
      allowedCapabilities: ["thread:read"],
    });
    // The read-only flag and the model are dropped when the draft no longer
    // sets them, instead of keeping a stale pin.
    expect(bot?.readOnly).toBeUndefined();
    expect(bot?.modelSelection).toBeUndefined();
  });

  it("removes a bot without touching the coordinator", () => {
    const roles: HubRole[] = [
      COORDINATOR_ROLE,
      { id: "docs", label: "Docs", kind: "worker", brief: "" },
    ];
    expect(removeHubBot({ roles, botId: "docs" }).map((role) => role.id)).toEqual(["cto"]);
    // The coordinator is not a bot, so asking to remove it changes nothing.
    expect(removeHubBot({ roles, botId: "cto" }).map((role) => role.id)).toEqual(["cto", "docs"]);
  });

  it("seeds an edited bot's draft from its bot row and the hub default", () => {
    expect(
      resolveHubBotDraft({
        bot: { id: "qa", label: "QA", kind: "worker", brief: "Verify.", readOnly: true },
        defaultModelSelection: HUB_DEFAULT,
      }),
    ).toEqual({
      name: "QA",
      instructions: "Verify.",
      modelSelection: HUB_DEFAULT,
      readOnly: true,
    });
  });

  it("resolves the hub default from the worker routing, then the app default", () => {
    expect(
      resolveHubBotDefaultModel({ config: config([]), defaultModelSelection: REVIEWER_MODEL }),
    ).toEqual(HUB_DEFAULT);
    expect(
      resolveHubBotDefaultModel({ config: null, defaultModelSelection: REVIEWER_MODEL }),
    ).toEqual(REVIEWER_MODEL);
    expect(resolveHubBotDefaultModel({ config: null, defaultModelSelection: null })).toBeNull();
  });

  it("saves the roster through configure without dropping the hub's settings", () => {
    const existing = config([{ id: "docs", label: "Docs", kind: "worker", brief: "" }]);
    const payload = buildHubBotsConfigureInput({
      projectId: PROJECT_ID,
      projectName: "alpha",
      requestId: "request-1",
      config: existing,
      roles: [
        { id: "docs", label: "Docs", kind: "worker", brief: "" },
        { id: "reviewer", label: "Reviewer", kind: "worker", brief: "Review." },
      ],
      defaultModelSelection: HUB_DEFAULT,
    });
    expect(payload.projectId).toBe(PROJECT_ID);
    expect(payload.requestId).toBe("request-1");
    expect(payload.expectedRevision).toBe(7);
    expect(payload.goal).toBe("ship the docs");
    expect(payload.coordinatorModelSelection).toEqual(HUB_DEFAULT);
    expect(payload.workerRouting?.roles?.map((role) => role.id)).toEqual(["docs", "reviewer"]);
    expect(payload.workerRouting?.modelSelection).toEqual(HUB_DEFAULT);
  });

  it("applies a roster template under the hub's own coordinator", () => {
    const template = HUB_BOT_TEMPLATES.find(
      (entry): entry is HubBotTemplate => entry.id === "review",
    );
    if (!template) throw new Error("review template missing");
    const roles: HubRole[] = [
      { ...COORDINATOR_ROLE, id: "lead", label: "Lead" },
      { id: "legacy", label: "Legacy", kind: "worker", brief: "" },
    ];
    const next = applyHubBotTemplate({ roles, template: template.bots });
    expect(next[0]).toEqual({ ...COORDINATOR_ROLE, id: "lead", label: "Lead" });
    expect(hubBotRoles(next).map((role) => role.id)).toEqual(["reviewer", "docs", "tester"]);
  });

  it("applies a template the hub has no coordinator for", () => {
    const template = HUB_BOT_TEMPLATES.find((entry) => entry.id === "solo");
    if (!template) throw new Error("solo template missing");
    const next = applyHubBotTemplate({ roles: [], template: template.bots });
    expect(next.map((role) => role.id)).toEqual(["builder", "reviewer"]);
  });
});
