import { describe, expect, it } from "vitest";

import type { HubRole } from "@fhra/contracts";

import { buildHubBotComposerItems } from "./useComposerCommandMenuItems";

describe("buildHubBotComposerItems", () => {
  const roles: HubRole[] = [
    { id: "cto", label: "CTO", kind: "coordinator", brief: "Routes work." },
    { id: "frontend", label: "Frontend", kind: "worker", brief: "Builds UI." },
    { id: "designer", label: "Designer", kind: "worker", brief: "Owns layout options." },
  ];

  it("offers bots as literal @Name mentions and hides the coordinator", () => {
    const items = buildHubBotComposerItems(roles, "");

    expect(items).toEqual([
      expect.objectContaining({
        id: "hub-bot:frontend",
        type: "hub-bot",
        botId: "frontend",
        label: "@Frontend",
        mention: "@Frontend",
      }),
      expect.objectContaining({
        id: "hub-bot:designer",
        type: "hub-bot",
        botId: "designer",
        label: "@Designer",
        mention: "@Designer",
      }),
    ]);
  });

  it("matches a query against the bot name or its stable id", () => {
    expect(buildHubBotComposerItems(roles, "design").map((item) => item.id)).toEqual([
      "hub-bot:designer",
    ]);
    expect(buildHubBotComposerItems(roles, "FRONT").map((item) => item.id)).toEqual([
      "hub-bot:frontend",
    ]);
    expect(buildHubBotComposerItems(roles, "cto")).toEqual([]);
  });

  it("offers nothing when the Hub has no bots", () => {
    expect(buildHubBotComposerItems(undefined, "")).toEqual([]);
    expect(buildHubBotComposerItems([], "")).toEqual([]);
  });
});
