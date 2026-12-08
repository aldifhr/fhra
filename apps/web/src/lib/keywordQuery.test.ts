// FILE: keywordQuery.test.ts
// Purpose: Checks the prefix-word matching rule the emoji and icon pickers filter with.
// Layer: Web unit test
// Depends on: matchesKeywordQuery

import { describe, expect, it } from "vitest";

import { matchesKeywordQuery } from "./keywordQuery";

describe("matchesKeywordQuery", () => {
  it("matches everything for an empty query", () => {
    expect(matchesKeywordQuery("", "grin smile happy face")).toBe(true);
  });

  it("matches a word prefix rather than a substring", () => {
    expect(matchesKeywordQuery("cat", "cat kitten pet animal")).toBe(true);
    expect(matchesKeywordQuery("cat", "graduation cap school education")).toBe(false);
  });

  it("requires every query word to match one of the option's words", () => {
    expect(matchesKeywordQuery("pet cat", "cat kitten pet animal")).toBe(true);
    expect(matchesKeywordQuery("pet dog", "cat kitten pet animal")).toBe(false);
  });

  it("matches across every field the option carries", () => {
    expect(matchesKeywordQuery("debug", "Bug", "bug debug issue")).toBe(true);
  });
});
