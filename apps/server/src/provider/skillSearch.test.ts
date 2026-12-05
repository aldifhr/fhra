// FILE: skillSearch.test.ts
// Purpose: Verifies skill search query normalization and the defensive mapping of the
//          skills.sh response into installable results.
// Layer: Server provider tests

import { describe, expect, it } from "vitest";

import { mapSkillSearchPayload, normalizeSkillSearchQuery } from "./skillSearch.ts";

describe("normalizeSkillSearchQuery", () => {
  it("trims and collapses whitespace", () => {
    expect(normalizeSkillSearchQuery("  pdf   tools ")).toBe("pdf tools");
  });

  it("rejects queries shorter than two characters", () => {
    expect(() => normalizeSkillSearchQuery(" p ")).toThrow(/at least 2/);
  });

  it("caps very long queries", () => {
    expect(normalizeSkillSearchQuery("x".repeat(200))).toHaveLength(80);
  });
});

describe("mapSkillSearchPayload", () => {
  it("keeps installable ids, dedupes, and preserves install counts", () => {
    expect(
      mapSkillSearchPayload({
        skills: [
          { id: "anthropics/skills/pdf", name: "pdf", source: "anthropics/skills", installs: 10 },
          { id: "anthropics/skills/pdf", name: "pdf", source: "anthropics/skills", installs: 9 },
          { id: "openai/skills/pdf", name: "pdf", source: "openai/skills" },
        ],
      }),
    ).toEqual([
      { id: "anthropics/skills/pdf", name: "pdf", source: "anthropics/skills", installs: 10 },
      { id: "openai/skills/pdf", name: "pdf", source: "openai/skills" },
    ]);
  });

  it("drops malformed entries and non-object payloads", () => {
    expect(mapSkillSearchPayload(null)).toEqual([]);
    expect(mapSkillSearchPayload({ skills: "nope" })).toEqual([]);
    expect(
      mapSkillSearchPayload({
        skills: [
          { id: 1 },
          { id: "a/b/c", name: "", source: "a/b" },
          { id: "a/b/c", name: "c", source: "a/b" },
        ],
      }),
    ).toEqual([{ id: "a/b/c", name: "c", source: "a/b" }]);
  });

  it("drops results that cannot be fetched from GitHub", () => {
    expect(
      mapSkillSearchPayload({
        skills: [
          {
            id: "skills.volces.com/byted-supabase",
            name: "byted-supabase",
            source: "skills.volces.com",
          },
          { id: "a/b/c/d", name: "d", source: "a/b" },
          { id: "x/y", name: "y", source: "x/y" },
          { id: "p/q/r", name: "r", source: "p/other" },
        ],
      }),
    ).toEqual([
      { id: "a/b/c/d", name: "d", source: "a/b" },
      { id: "x/y", name: "y", source: "x/y" },
    ]);
  });

  it("limits the result set", () => {
    const skills = Array.from({ length: 30 }, (_, index) => ({
      id: `owner/repo/skill-${index}`,
      name: `skill-${index}`,
      source: "owner/repo",
    }));
    expect(mapSkillSearchPayload({ skills })).toHaveLength(20);
  });
});
