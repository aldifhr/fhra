// FILE: commandPalette.logic.test.ts
// Purpose: Guard the command palette's grouping, ranking, and the addresses it builds.
// Layer: Unit tests

import { describe, expect, it } from "vitest";
import type { ProjectId } from "@fhra/contracts";

import { t } from "~/i18n";
import {
  boardEntryPath,
  buildCommandPaletteSections,
  COMMAND_PALETTE_SURFACES,
  flattenCommandPaletteSections,
  noteEntryPath,
  type CommandPaletteBoard,
  type CommandPaletteNote,
} from "./commandPalette.logic";

const projectId = (value: string) => value as ProjectId;

const notes: readonly CommandPaletteNote[] = [
  {
    id: "note-alpha",
    title: "Release checklist",
    body: "Tag the build, then publish the notes.",
    projectId: projectId("project-alpha"),
  },
  {
    id: "note-beta",
    title: "Grocery list",
    body: "Oat milk, coffee beans.",
    projectId: null,
  },
];

const boards: readonly CommandPaletteBoard[] = [
  {
    id: "board-alpha",
    code: "WB-1001",
    name: "Release planning",
    projectId: projectId("project-alpha"),
  },
];

function groupIds(query: string) {
  return buildCommandPaletteSections({ query, notes, boards }).map((section) => section.group);
}

describe("buildCommandPaletteSections", () => {
  it("lists commands and every surface while idle", () => {
    const sections = buildCommandPaletteSections({ query: "", notes, boards });

    expect(sections.map((section) => section.group)).toEqual(["commands", "surfaces"]);
    expect(flattenCommandPaletteSections(sections).map((entry) => entry.title)).toContain(
      t("common:home"),
    );
    expect(COMMAND_PALETTE_SURFACES.length).toBeGreaterThan(0);
  });

  it("adds Settings, notes, and boards only once there is a query", () => {
    expect(groupIds("")).not.toContain("notes");
    expect(groupIds("release")).toContain("notes");
    expect(groupIds("release")).toContain("whiteboards");
  });

  it("ranks a surface by its title and by its synonyms", () => {
    const byTitle = buildCommandPaletteSections({ query: "whiteboard", notes, boards });
    const titleSurfaces = byTitle.find((section) => section.group === "surfaces");
    expect(titleSurfaces?.entries[0]?.action).toEqual({ kind: "path", path: "/whiteboards" });

    const bySynonym = buildCommandPaletteSections({ query: "stickies", notes, boards });
    const synonymSurfaces = bySynonym.find((section) => section.group === "surfaces");
    expect(synonymSurfaces?.entries.map((entry) => entry.title)).toContain(
      t("workspace:whiteboards_title"),
    );
  });

  it("finds a note by its body and keeps the project in the address", () => {
    const sections = buildCommandPaletteSections({ query: "publish", notes, boards });
    const noteSection = sections.find((section) => section.group === "notes");

    expect(noteSection?.entries).toHaveLength(1);
    expect(noteSection?.entries[0]?.action).toEqual({
      kind: "path",
      path: "/notes?projectId=project-alpha&noteId=note-alpha",
    });
  });

  it("finds a board by name and addresses its canvas", () => {
    const sections = buildCommandPaletteSections({ query: "release planning", notes, boards });
    const boardSection = sections.find((section) => section.group === "whiteboards");

    expect(boardSection?.entries[0]?.meta).toBe("WB-1001");
    expect(boardSection?.entries[0]?.action).toEqual({
      kind: "path",
      path: "/whiteboards/WB-1001?projectId=project-alpha",
    });
  });

  it("offers Settings rows with their section as the trailing meta", () => {
    const sections = buildCommandPaletteSections({ query: "appearance", notes, boards });
    const settingsSection = sections.find((section) => section.group === "settings");

    expect(settingsSection?.entries.length).toBeGreaterThan(0);
    expect(settingsSection?.entries[0]?.action.kind).toBe("settings");
    expect(settingsSection?.entries[0]?.meta?.length).toBeGreaterThan(0);
  });

  it("keeps the whole palette under the entry limit", () => {
    const sections = buildCommandPaletteSections({ query: "e", notes, boards, limit: 5 });
    expect(flattenCommandPaletteSections(sections).length).toBeLessThanOrEqual(5);
  });

  it("matches nothing rather than throwing when the query fits no entry", () => {
    const sections = buildCommandPaletteSections({ query: "zzzzzz", notes, boards });
    expect(flattenCommandPaletteSections(sections)).toEqual([]);
  });
});

describe("palette addresses", () => {
  it("keeps the project scope only when the item belongs to one", () => {
    expect(
      noteEntryPath({ id: "note-beta", title: "Grocery list", body: "", projectId: null }),
    ).toBe("/notes?noteId=note-beta");
    expect(
      boardEntryPath({ id: "board-beta", code: "WB-1002", name: "Solo", projectId: null }),
    ).toBe("/whiteboards/WB-1002");
  });

  it("encodes a board code so a slash cannot split the path", () => {
    expect(
      boardEntryPath({ id: "board-slash", code: "WB/1003", name: "Solo", projectId: null }),
    ).toBe("/whiteboards/WB%2F1003");
  });
});
