import { afterEach, describe, expect, it } from "vitest";

import { useSettingsDialogStore } from "./settingsDialogStore";

describe("settings dialog store", () => {
  afterEach(() => {
    useSettingsDialogStore.setState(useSettingsDialogStore.getInitialState(), true);
  });

  it("opens on General by default without owning a route", () => {
    useSettingsDialogStore.getState().openSettings();

    expect(useSettingsDialogStore.getState()).toMatchObject({
      isOpen: true,
      section: "general",
      target: null,
      account: null,
      provider: null,
      computer: null,
    });
  });

  it("carries a deep link request into the open dialog", () => {
    useSettingsDialogStore.getState().openSettings({
      section: "accounts",
      target: "accounts-codex",
      account: "codex_work",
      provider: "codex",
      computer: "remote-1",
    });

    expect(useSettingsDialogStore.getState()).toMatchObject({
      isOpen: true,
      section: "accounts",
      target: "accounts-codex",
      account: "codex_work",
      provider: "codex",
      computer: "remote-1",
    });
  });

  it("clears page-scoped state when moving sections inside the dialog", () => {
    const store = useSettingsDialogStore.getState();
    store.openSettings({
      section: "accounts",
      account: "codex_work",
      provider: "codex",
    });

    store.setSection("archived", { target: "setting-archive" });

    expect(useSettingsDialogStore.getState()).toMatchObject({
      isOpen: true,
      section: "archived",
      target: "setting-archive",
      account: null,
      provider: null,
    });
  });

  it("resets every value when closed", () => {
    const store = useSettingsDialogStore.getState();
    store.openSettings({ section: "providers", target: "providers", computer: "remote-1" });

    store.closeSettings();

    expect(useSettingsDialogStore.getState()).toMatchObject({
      isOpen: false,
      section: "general",
      target: null,
      account: null,
      provider: null,
      computer: null,
    });
  });
});
