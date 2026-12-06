// FILE: appLibraryStore.test.ts
// Purpose: Verifies install state mutation and that built-in or unknown apps stay untouched.
// Layer: UI state store test

import { beforeEach, describe, expect, it } from "vitest";

import { APP_CATALOG } from "./appLibrary.logic";
import { useAppLibraryStore } from "./appLibraryStore";

describe("useAppLibraryStore", () => {
  beforeEach(() => {
    useAppLibraryStore.setState(useAppLibraryStore.getInitialState(), true);
  });

  it("installs and removes an extra app", () => {
    const extra = APP_CATALOG.find((app) => !app.builtIn)!;
    useAppLibraryStore.getState().toggleApp(extra.id);
    expect(useAppLibraryStore.getState().installedAppIds).toEqual([extra.id]);
    useAppLibraryStore.getState().toggleApp(extra.id);
    expect(useAppLibraryStore.getState().installedAppIds).toEqual([]);
  });

  it("ignores built-in and unknown ids", () => {
    const builtIn = APP_CATALOG.find((app) => app.builtIn)!;
    useAppLibraryStore.getState().installApp(builtIn.id);
    useAppLibraryStore.getState().toggleApp("does-not-exist");
    expect(useAppLibraryStore.getState().installedAppIds).toEqual([]);
  });
});
