import { describe, expect, it } from "vitest";

import { resolveWhatsNewState, type WhatsNewEntry } from "./logic";

const entry = (version: string, overrides?: Partial<WhatsNewEntry>): WhatsNewEntry => ({
  version,
  date: "Jan 1",
  features: [
    {
      id: `feature-${version}`,
      title: `Release ${version}`,
      description: `Notes for ${version}`,
    },
  ],
  ...overrides,
});

describe("resolveWhatsNewState", () => {
  const entries: readonly WhatsNewEntry[] = [
    entry("0.0.27"),
    entry("0.0.28"),
    entry("0.0.29"),
    entry("0.1.0"),
  ];

  it("silently bootstraps when lastSeenVersion is null (first launch)", () => {
    const state = resolveWhatsNewState({
      entries,
      currentVersion: "0.0.29",
      lastSeenVersion: null,
    });

    expect(state).toEqual({ kind: "silent-bootstrap", nextLastSeenVersion: "0.0.29" });
  });

  it("returns noop when the user is already up to date", () => {
    const state = resolveWhatsNewState({
      entries,
      currentVersion: "0.0.29",
      lastSeenVersion: "0.0.29",
    });

    expect(state).toEqual({ kind: "noop" });
  });

  it("returns noop on a downgrade so the marker never moves backward", () => {
    const state = resolveWhatsNewState({
      entries,
      currentVersion: "0.0.28",
      lastSeenVersion: "0.0.29",
    });

    expect(state).toEqual({ kind: "noop" });
  });

  it("anchors on the current release entry", () => {
    const state = resolveWhatsNewState({
      entries,
      currentVersion: "0.0.29",
      lastSeenVersion: "0.0.27",
    });

    if (state.kind !== "show") {
      throw new Error("expected show state");
    }
    expect(state.currentEntry.version).toBe("0.0.29");
    expect(state.nextLastSeenVersion).toBe("0.0.29");
  });

  it("silent-bootstraps when the user upgraded but there's no curated entry", () => {
    const state = resolveWhatsNewState({
      entries: [entry("0.0.10")],
      currentVersion: "0.0.29",
      lastSeenVersion: "0.0.28",
    });

    expect(state).toEqual({ kind: "silent-bootstrap", nextLastSeenVersion: "0.0.29" });
  });
});
