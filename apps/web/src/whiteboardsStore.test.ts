// FILE: whiteboardsStore.test.ts
// Purpose: Verifies whiteboard store actions for boards, sections, stickies,
//          connectors, and positions.
// Layer: UI state store test

import { beforeEach, describe, expect, it } from "vitest";
import { ProjectId } from "@fhra/contracts";

import { useWhiteboardsStore } from "./whiteboardsStore";

describe("useWhiteboardsStore", () => {
  beforeEach(() => {
    useWhiteboardsStore.setState(useWhiteboardsStore.getInitialState(), true);
  });

  it("creates boards with unique codes and starter sections", () => {
    const firstId = useWhiteboardsStore.getState().createBoard();
    const secondId = useWhiteboardsStore.getState().createBoard();
    const boards = useWhiteboardsStore.getState().boards;
    const first = boards.find((board) => board.id === firstId);
    const second = boards.find((board) => board.id === secondId);
    expect(first?.code).toBe("WB-1001");
    expect(second?.code).toBe("WB-1002");
    expect(first?.sections.length).toBe(3);
    expect(first?.projectId).toBeNull();
  });

  it("restores a deleted board with its stickies, once", () => {
    const boardId = useWhiteboardsStore.getState().createBoard({ name: "Release" });
    useWhiteboardsStore.getState().addCard(boardId, { x: 40, y: 60 });
    const snapshot = useWhiteboardsStore.getState().boards.find((board) => board.id === boardId);
    expect(snapshot?.cards).toHaveLength(1);

    useWhiteboardsStore.getState().deleteBoard(boardId);
    expect(useWhiteboardsStore.getState().boards).toEqual([]);

    if (snapshot) useWhiteboardsStore.getState().restoreBoard(snapshot);
    expect(useWhiteboardsStore.getState().boards).toHaveLength(1);
    expect(useWhiteboardsStore.getState().boards[0]).toMatchObject({
      id: boardId,
      name: "Release",
    });
    expect(useWhiteboardsStore.getState().boards[0]?.cards).toHaveLength(1);

    // A second undo for the same board must not duplicate it.
    if (snapshot) useWhiteboardsStore.getState().restoreBoard(snapshot);
    expect(useWhiteboardsStore.getState().boards).toHaveLength(1);
  });

  it("keeps a board's project scope", () => {
    const scopedId = useWhiteboardsStore
      .getState()
      .createBoard({ projectId: ProjectId.makeUnsafe("project-1") });
    const unscopedId = useWhiteboardsStore.getState().createBoard();
    const boards = useWhiteboardsStore.getState().boards;
    expect(boards.find((board) => board.id === scopedId)?.projectId).toBe("project-1");
    expect(boards.find((board) => board.id === unscopedId)?.projectId).toBeNull();
  });

  it("manages boards, stickies, sections, and connectors", () => {
    const boardId = useWhiteboardsStore.getState().createBoard();
    expect(useWhiteboardsStore.getState().boards[0]?.id).toBe(boardId);

    useWhiteboardsStore.getState().renameBoard(boardId, "Launch plan");
    expect(useWhiteboardsStore.getState().boards[0]?.name).toBe("Launch plan");

    const cardId = useWhiteboardsStore.getState().addCard(boardId, { x: 40, y: 50 });
    const otherCardId = useWhiteboardsStore.getState().addCard(boardId, { x: 300, y: 50 });
    expect(useWhiteboardsStore.getState().boards[0]?.cards[0]).toMatchObject({
      id: cardId,
      x: 40,
      y: 50,
      assignee: "",
    });

    useWhiteboardsStore.getState().updateCard(boardId, cardId, {
      text: "Ship",
      assignee: "Maya",
    });
    expect(useWhiteboardsStore.getState().boards[0]?.cards[0]).toMatchObject({
      text: "Ship",
      assignee: "Maya",
    });

    useWhiteboardsStore.getState().moveCard(boardId, cardId, { x: 200, y: 300 });
    expect(useWhiteboardsStore.getState().boards[0]?.cards[0]).toMatchObject({
      x: 200,
      y: 300,
    });

    useWhiteboardsStore.getState().addConnector(boardId, cardId, otherCardId);
    expect(useWhiteboardsStore.getState().boards[0]?.connectors).toHaveLength(1);
    useWhiteboardsStore
      .getState()
      .removeConnector(boardId, useWhiteboardsStore.getState().boards[0]!.connectors[0]!.id);
    expect(useWhiteboardsStore.getState().boards[0]?.connectors).toEqual([]);

    const sectionId = useWhiteboardsStore
      .getState()
      .addSection(boardId, { x: 500, y: 400, title: "Next steps" });
    expect(
      useWhiteboardsStore
        .getState()
        .boards[0]?.sections.find((section) => section.id === sectionId),
    ).toMatchObject({ title: "Next steps", x: 500, y: 400 });
    useWhiteboardsStore.getState().moveSection(boardId, sectionId, { x: 620, y: 420 });
    expect(
      useWhiteboardsStore
        .getState()
        .boards[0]?.sections.find((section) => section.id === sectionId),
    ).toMatchObject({ x: 620, y: 420 });
    useWhiteboardsStore.getState().removeSection(boardId, sectionId);
    expect(
      useWhiteboardsStore
        .getState()
        .boards[0]?.sections.some((section) => section.id === sectionId),
    ).toBe(false);

    useWhiteboardsStore.getState().removeCard(boardId, cardId);
    expect(useWhiteboardsStore.getState().boards[0]?.cards).toHaveLength(1);

    useWhiteboardsStore.getState().deleteBoard(boardId);
    expect(useWhiteboardsStore.getState().boards).toEqual([]);
  });

  it("restores a board snapshot", () => {
    const boardId = useWhiteboardsStore.getState().createBoard();
    const original = useWhiteboardsStore.getState().boards[0]!;
    const cardId = useWhiteboardsStore.getState().addCard(boardId, { x: 10, y: 10 });
    expect(useWhiteboardsStore.getState().boards[0]?.cards).toHaveLength(1);
    useWhiteboardsStore.getState().replaceBoard(original);
    expect(useWhiteboardsStore.getState().boards[0]?.cards).toHaveLength(0);
    expect(useWhiteboardsStore.getState().boards[0]?.cards.some((card) => card.id === cardId)).toBe(
      false,
    );
  });

  it("ignores blank renames", () => {
    const boardId = useWhiteboardsStore.getState().createBoard();
    useWhiteboardsStore.getState().renameBoard(boardId, "   ");
    expect(useWhiteboardsStore.getState().boards[0]?.name).toBe("Untitled board");
  });
});
