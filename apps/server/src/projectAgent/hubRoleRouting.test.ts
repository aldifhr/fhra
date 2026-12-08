import { DEFAULT_HUB_ROLES, HubRole, ProjectId } from "@fhra/contracts";
import { Schema } from "effect";
import { describe, expect, it } from "vitest";

import {
  hubRoleCapabilityCeiling,
  hubRoleMentionPacketText,
  hubRoleMentionsInText,
  hubRoleRosterIssue,
  hubRoleRosterPacketText,
  hubWorkerRolePacketText,
  resolveHubRoleForTask,
} from "./hubRoleRouting.ts";

const projectId = ProjectId.makeUnsafe("hub-role-test");
const otherProjectId = ProjectId.makeUnsafe("other-project");

const roles = [
  { id: "cto", label: "CTO", kind: "coordinator" as const, brief: "Routes work." },
  { id: "frontend", label: "Frontend", kind: "worker" as const, brief: "Builds UI." },
  {
    id: "qa",
    label: "QA",
    kind: "worker" as const,
    brief: "Verifies behavior.",
    repositoryScope: [projectId],
  },
];

describe("resolveHubRoleForTask", () => {
  it("treats an omitted role as an unroled task", () => {
    expect(resolveHubRoleForTask({ roles, roleId: undefined, targetProjectId: projectId })).toEqual(
      { kind: "none" },
    );
  });

  it("rejects a role when the hub has no roster", () => {
    expect(
      resolveHubRoleForTask({ roles: undefined, roleId: "frontend", targetProjectId: projectId }),
    ).toMatchObject({ kind: "invalid" });
  });

  it("rejects an unknown id and names the configured ids", () => {
    const resolution = resolveHubRoleForTask({
      roles,
      roleId: "mobile",
      targetProjectId: projectId,
    });
    expect(resolution.kind).toBe("invalid");
    if (resolution.kind === "invalid") {
      expect(resolution.message).toContain("frontend");
      expect(resolution.message).toContain("qa");
    }
  });

  it("rejects the coordinator role on a delegated task", () => {
    expect(
      resolveHubRoleForTask({ roles, roleId: "cto", targetProjectId: projectId }),
    ).toMatchObject({ kind: "invalid" });
  });

  it("rejects a role outside its repository scope", () => {
    expect(
      resolveHubRoleForTask({ roles, roleId: "qa", targetProjectId: otherProjectId }),
    ).toMatchObject({ kind: "invalid" });
  });

  it("resolves a scoped worker role inside its scope", () => {
    expect(resolveHubRoleForTask({ roles, roleId: "qa", targetProjectId: projectId })).toEqual({
      kind: "role",
      role: roles[2],
    });
  });
});

describe("HubRole contract", () => {
  it("accepts a lower-kebab role id and rejects an unusable one", async () => {
    await expect(
      Schema.decodeUnknownPromise(HubRole)({
        id: "frontend",
        label: "Frontend",
        kind: "worker",
        brief: "Builds UI.",
      }),
    ).resolves.toMatchObject({ id: "frontend", kind: "worker" });
    await expect(
      Schema.decodeUnknownPromise(HubRole)({
        id: "Frontend!",
        label: "Frontend",
        kind: "worker",
        brief: "Builds UI.",
      }),
    ).rejects.toBeDefined();
  });

  it("decodes the optional enforcement fields and rejects an unknown capability", async () => {
    await expect(
      Schema.decodeUnknownPromise(HubRole)({
        id: "qa",
        label: "QA",
        kind: "worker",
        brief: "Verifies behavior.",
        readOnly: true,
        allowedCapabilities: ["thread:read", "diagnostics:read"],
      }),
    ).resolves.toMatchObject({
      readOnly: true,
      allowedCapabilities: ["thread:read", "diagnostics:read"],
    });
    await expect(
      Schema.decodeUnknownPromise(HubRole)({
        id: "qa",
        label: "QA",
        kind: "worker",
        brief: "Verifies behavior.",
        allowedCapabilities: ["root:everything"],
      }),
    ).rejects.toBeDefined();
  });
});

describe("hub bot roster validation", () => {
  it("rejects duplicate bot ids and more than one coordinator", () => {
    expect(hubRoleRosterIssue(roles)).toBeNull();
    expect(
      hubRoleRosterIssue([
        ...roles,
        { id: "frontend", label: "FE 2", kind: "worker", brief: "Duplicate." },
      ]),
    ).toContain("appears twice in the Hub's roster");
    expect(
      hubRoleRosterIssue([
        ...roles,
        { id: "cto-2", label: "CTO 2", kind: "coordinator", brief: "Second." },
      ]),
    ).toContain("at most one coordinator bot");
  });
});

describe("hub bot capability ceiling", () => {
  it("returns no ceiling when the role restricts nothing", () => {
    expect(hubRoleCapabilityCeiling(roles[1]!)).toBeNull();
  });

  it("keeps hub bookkeeping but drops environment control for a read-only role", () => {
    const ceiling = hubRoleCapabilityCeiling({ ...roles[2]!, readOnly: true });
    expect(ceiling).toEqual(["thread:read", "thread:write", "diagnostics:read", "turn:plan"]);
    expect(ceiling).not.toContain("automation:write");
    expect(ceiling).not.toContain("computer:control");
    expect(ceiling).not.toContain("browser:control");
    expect(ceiling).not.toContain("device:control");
  });

  it("intersects an explicit allowlist with the read-only preset", () => {
    expect(
      hubRoleCapabilityCeiling({
        ...roles[2]!,
        readOnly: true,
        allowedCapabilities: ["thread:read", "automation:write", "computer:control"],
      }),
    ).toEqual(["thread:read"]);
  });

  it("uses an explicit allowlist as the ceiling without read-only", () => {
    expect(
      hubRoleCapabilityCeiling({
        ...roles[2]!,
        allowedCapabilities: ["thread:read", "diagnostics:read"],
      }),
    ).toEqual(["thread:read", "diagnostics:read"]);
  });
});

describe("hub bot mentions", () => {
  const roster = [
    ...roles,
    { id: "fe-lead", label: "Frontend Lead", kind: "worker" as const, brief: "Leads UI." },
  ];

  it("matches ids and labels case-insensitively, longest label first", () => {
    expect(
      hubRoleMentionsInText("@Frontend build the form", roster).map((item) => item.role.id),
    ).toEqual(["frontend"]);
    expect(
      hubRoleMentionsInText("@frontend build the form", roster).map((item) => item.role.id),
    ).toEqual(["frontend"]);
    expect(
      hubRoleMentionsInText("@Frontend Lead review it", roster).map((item) => item.role.id),
    ).toEqual(["fe-lead"]);
    expect(hubRoleMentionsInText("@fe-lead review it", roster).map((item) => item.role.id)).toEqual(
      ["fe-lead"],
    );
  });

  it("ignores the coordinator role, emails, code spans, and duplicate mentions", () => {
    expect(hubRoleMentionsInText("@CTO coordinate this", roster)).toEqual([]);
    expect(hubRoleMentionsInText("write to name@frontend.dev", roster)).toEqual([]);
    expect(hubRoleMentionsInText("`@QA` is literal", roster)).toEqual([]);
    expect(hubRoleMentionsInText("```\n@Frontend\n```", roster)).toEqual([]);
    expect(
      hubRoleMentionsInText("@QA verify, then @qa recheck", roster).map((item) => item.role.id),
    ).toEqual(["qa"]);
  });

  it("only matches a whole mention token", () => {
    expect(hubRoleMentionsInText("@frontendish is not a role", roster)).toEqual([]);
    expect(hubRoleMentionsInText("@QA.", roster).map((item) => item.role.id)).toEqual(["qa"]);
  });

  it("tells the coordinator to route mentioned work with that roleId", () => {
    const text = hubRoleMentionPacketText(hubRoleMentionsInText("@Frontend build it", roster));
    expect(text).toContain('roleId "frontend"');
    expect(text).toContain("fhra_create_thread");
    expect(text).toContain("does not grant authority");
  });
});

describe("hub bot packet text", () => {
  it("lists the roster for the coordinator and states the routing rule", () => {
    const text = hubRoleRosterPacketText(roles);
    expect(text).toContain("frontend (Frontend, worker)");
    expect(text).toContain(`scoped to ${projectId}`);
    expect(text).toContain("Pass the bot's id as roleId on each task you start.");
    expect(text).toContain("not extra authority");
  });

  it("keeps the worker brief scoped to policy, not authorization", () => {
    const text = hubWorkerRolePacketText(roles[1]!);
    expect(text).toContain("Builds UI.");
    expect(text).toContain("never grants permission");
  });

  it("names each bot's model and says the Hub applies it", () => {
    const bots: HubRole[] = [
      {
        id: "reviewer",
        label: "Reviewer",
        kind: "worker",
        brief: "Reviews diffs.",
        modelSelection: { provider: "claudeAgent", model: "claude-opus-4" },
      },
      { id: "docs", label: "Docs", kind: "worker", brief: "Writes docs." },
    ];
    const rosterText = hubRoleRosterPacketText(bots);
    expect(rosterText).toContain("reviewer (Reviewer, worker) — model claudeAgent claude-opus-4");
    expect(rosterText).toContain("docs (Docs, worker) — model: the Hub's thread model default");
    expect(rosterText).toContain("the Hub applies it when the task starts");

    // A worker is told which bot it is instead of being left to guess its model.
    expect(hubWorkerRolePacketText(bots[0]!)).toContain(
      "You are this hub's Reviewer bot and this task runs on claudeAgent claude-opus-4.",
    );
    expect(hubWorkerRolePacketText(bots[1]!)).not.toContain("this task runs on");
  });

  it("asks the designer for exactly three A/B/C layout options", () => {
    const designer = DEFAULT_HUB_ROLES.find((role) => role.id === "designer")!;
    const text = hubWorkerRolePacketText(designer);
    expect(text).toContain("exactly three concrete options");
    expect(text).toContain("fhra_show_visual");
    expect(text).toContain("design-options block");
    expect(text).toContain("A, B and C");
    expect(text).toContain("result summary");
    // The guidance is designer-only; other worker roles do not get it.
    expect(hubWorkerRolePacketText(roles[1]!)).not.toContain("fhra_show_visual");
  });
});
