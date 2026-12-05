import { describe, expect, it } from "vitest";

import {
  normalizeSettingsSection,
  SETTINGS_NAV_ITEMS,
  SETTINGS_SECTION_IDS,
} from "./settingsNavigation";

describe("settings sections", () => {
  it("keeps Connectors out of Settings now that Plugins owns them", () => {
    expect(SETTINGS_SECTION_IDS).not.toContain("connectors");
    expect(SETTINGS_NAV_ITEMS.find((item) => (item.id as string) === "connectors")).toBeUndefined();
    expect(normalizeSettingsSection("connectors")).toBe("general");
  });

  it("lists every section once", () => {
    const ids = SETTINGS_NAV_ITEMS.map((item) => item.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.toSorted()).toEqual(SETTINGS_SECTION_IDS.toSorted());
  });

  it("falls back to General for unknown sections", () => {
    expect(normalizeSettingsSection("nope")).toBe("general");
    expect(normalizeSettingsSection(undefined)).toBe("general");
  });
});
