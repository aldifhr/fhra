// FILE: whiteboards.logic.test.ts
// Purpose: Verifies board codes, sticky positions, sections, connectors, board edits,
//          and persisted-state normalization.
// Layer: Domain logic test

import { describe, expect, it } from "vitest";

import {
  addCard,
  addConnector,
  addSection,
  clampCardPosition,
  createStarterSections,
  createWhiteboard,
  formatWhiteboardCode,
  moveCard,
  moveSection,
  nextWhiteboardCode,
  normalizeWhiteboards,
  parseWhiteboardCode,
  removeCard,
  removeConnector,
  removeSection,
  renameSection,
  sortWhiteboards,
  updateCard,
  WHITEBOARD_HEIGHT,
  WHITEBOARD_WIDTH,
  STICKY_WIDTH,
  type Whiteboard,
} from "./whiteboards.logic";

function board(overrides: Partial<Whiteboard> = {}): Whiteboard {
  return {
    id: overrides.id ?? "board",
    code: overrides.code ?? "WB-1001",
    name: overrides.name ?? "Board",
    projectId: overrides.projectId ?? null,
    cards: overrides.cards ?? [],
    sections: overrides.sections ?? [],
    connectors: overrides.connectors ?? [],
    createdAt: overrides.createdAt ?? 0,
    updatedAt: overrides.updatedAt ?? 0,
  };
}

describe("whiteboards logic", () => {
  it("parses and advances human-readable board codes", () => {
    expect(parseWhiteboardCode("WB-1001")).toBe(1001);
    expect(parseWhiteboardCode("WB-0999")).toBeNull();
    expect(parseWhiteboardCode("board-1")).toBeNull();
    expect(formatWhiteboardCode(1002)).toBe("WB-1002");
    expect(nextWhiteboardCode([])).toBe("WB-1001");
    expect(nextWhiteboardCode([{ code: "WB-1001" }, { code: "WB-1007" }])).toBe("WB-1008");
  });

  it("clamps sticky positions inside the board", () => {
    expect(clampCardPosition(-40, -1)).toEqual({ x: 0, y: 0 });
    expect(clampCardPosition(WHITEBOARD_WIDTH + 50, WHITEBOARD_HEIGHT + 50)).toEqual({
      x: WHITEBOARD_WIDTH - STICKY_WIDTH,
      y: WHITEBOARD_HEIGHT - 140,
    });
    expect(clampCardPosition(12.4, 18.6)).toEqual({ x: 12, y: 19 });
  });

  it("creates a board with starter sections and adds a clamped sticky note", () => {
    const sections = createStarterSections("b");
    const blank = createWhiteboard({ id: "b", code: "WB-1001", sections, now: 1 });
    expect(blank).toMatchObject({
      id: "b",
      code: "WB-1001",
      name: "Untitled board",
      cards: [],
      sections,
    });
    const withCard = addCard(blank, { id: "c", x: -20, y: 30, now: 5 });
    expect(withCard.cards[0]).toMatchObject({
      id: "c",
      x: 0,
      y: 30,
      color: "yellow",
      assignee: "",
    });
    expect(withCard.updatedAt).toBe(5);
  });

  it("moves, edits, and removes stickies with change detection", () => {
    const withCard = addCard(board(), { id: "c", x: 10, y: 20, now: 1 });
    const moved = moveCard(withCard, "c", { x: 100, y: 120 }, 2);
    expect(moved.cards[0]).toMatchObject({ x: 100, y: 120 });
    expect(moveCard(moved, "c", { x: 100, y: 120 }, 3)).toBe(moved);
    expect(moveCard(moved, "missing", { x: 1, y: 1 }, 3)).toBe(moved);

    const recolored = updateCard(moved, "c", { text: "Ship", color: "pink", assignee: "Maya" }, 4);
    expect(recolored.cards[0]).toMatchObject({ text: "Ship", color: "pink", assignee: "Maya" });
    expect(updateCard(recolored, "c", { text: "Ship" }, 5)).toBe(recolored);
    expect(removeCard(recolored, "c", 6).cards).toEqual([]);
    expect(removeCard(recolored, "missing", 6)).toBe(recolored);
  });

  it("adds, renames, moves, and removes sections", () => {
    const withSection = addSection(board(), {
      id: "s1",
      title: "Goals",
      x: 80,
      y: 180,
      now: 1,
    });
    expect(withSection.sections[0]).toMatchObject({
      id: "s1",
      title: "Goals",
      x: 80,
      y: 180,
    });
    const renamed = renameSection(withSection, "s1", "Next steps", 2);
    expect(renamed.sections[0]?.title).toBe("Next steps");
    expect(renameSection(renamed, "s1", "   ", 3)).toBe(renamed);
    const moved = moveSection(renamed, "s1", { x: 320, y: 260 }, 4);
    expect(moved.sections[0]).toMatchObject({ x: 320, y: 260 });
    expect(removeSection(moved, "s1", 5).sections).toEqual([]);
    expect(removeSection(moved, "missing", 5)).toBe(moved);
  });

  it("connects cards once per pair and drops connectors with deleted cards", () => {
    const base = addCard(addCard(board(), { id: "a", x: 0, y: 0, now: 1 }), {
      id: "b",
      x: 300,
      y: 0,
      now: 1,
    });
    const linked = addConnector(base, {
      id: "k1",
      fromCardId: "a",
      toCardId: "b",
      now: 2,
    });
    expect(linked.connectors).toEqual([{ id: "k1", fromCardId: "a", toCardId: "b" }]);
    expect(addConnector(linked, { id: "k2", fromCardId: "b", toCardId: "a", now: 3 })).toBe(linked);
    expect(addConnector(linked, { id: "k3", fromCardId: "a", toCardId: "a", now: 3 })).toBe(linked);
    expect(addConnector(linked, { id: "k4", fromCardId: "a", toCardId: "missing", now: 3 })).toBe(
      linked,
    );
    expect(removeConnector(linked, "missing", 4)).toBe(linked);
    expect(removeConnector(linked, "k1", 4).connectors).toEqual([]);
    expect(removeCard(linked, "b", 5).connectors).toEqual([]);
  });

  it("orders boards by last edit", () => {
    expect(
      sortWhiteboards([board({ id: "old", updatedAt: 1 }), board({ id: "new", updatedAt: 9 })]).map(
        (entry) => entry.id,
      ),
    ).toEqual(["new", "old"]);
  });

  it("normalizes persisted boards, codes, cards, sections, and connectors", () => {
    const normalized = normalizeWhiteboards([
      {
        id: "board-1",
        name: "Ideas",
        projectId: "project-1",
        cards: [
          { id: "a", text: "x", x: -10, y: 99999, color: "green", assignee: "Maya" },
          { id: "a", text: "duplicate" },
          { id: "b", text: "y", x: 300, y: 20 },
          { id: "", text: "no id" },
          "nope",
        ],
        sections: [
          { id: "s1", title: "Goals", x: -20, y: 200, width: 400, height: 300 },
          { id: "s1", title: "duplicate" },
        ],
        connectors: [
          { id: "k1", fromCardId: "a", toCardId: "b" },
          { id: "k2", fromCardId: "b", toCardId: "missing" },
          { id: "k3", fromCardId: "a", toCardId: "a" },
        ],
        createdAt: 1,
        updatedAt: 4,
      },
      { id: "board-1", name: "Duplicate board" },
      { id: "board-2", name: "   " },
      { id: "board-3", name: "Legacy" },
      { id: "board-4", name: "Bad project", projectId: 42 },
    ]);
    expect(normalized).toHaveLength(3);
    const ideas = normalized.find((entry) => entry.id === "board-1");
    expect(ideas?.code).toBe("WB-1001");
    expect(ideas?.projectId).toBe("project-1");
    expect(ideas?.cards).toHaveLength(2);
    expect(ideas?.cards[0]).toMatchObject({ id: "a", x: 0, color: "green", assignee: "Maya" });
    expect(ideas?.cards[0]?.y).toBe(WHITEBOARD_HEIGHT - 140);
    expect(ideas?.sections).toHaveLength(1);
    expect(ideas?.sections[0]).toMatchObject({ id: "s1", title: "Goals", x: 0 });
    expect(ideas?.connectors).toEqual([{ id: "k1", fromCardId: "a", toCardId: "b" }]);
    expect(normalized.find((entry) => entry.id === "board-3")?.code).toBe("WB-1002");
    expect(normalized.find((entry) => entry.id === "board-3")?.projectId).toBeNull();
    expect(normalized.find((entry) => entry.id === "board-4")?.projectId).toBeNull();
    expect(normalizeWhiteboards(null)).toEqual([]);
  });

  it("keeps unique codes for persisted boards and repairs duplicates", () => {
    const normalized = normalizeWhiteboards([
      { id: "one", code: "WB-1004", name: "One" },
      { id: "two", code: "WB-1004", name: "Two" },
      { id: "three", code: "not-a-code", name: "Three" },
    ]);
    expect(normalized.map((entry) => entry.code).sort()).toEqual(["WB-1004", "WB-1005", "WB-1006"]);
  });
});
