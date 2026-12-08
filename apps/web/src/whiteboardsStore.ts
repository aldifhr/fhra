// FILE: whiteboardsStore.ts
// Purpose: Persists local whiteboards and exposes board, section, sticky-note,
//          connector, and position actions.
// Layer: UI state store
// Exports: useWhiteboardsStore

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { ProjectId } from "@fhra/contracts";
import { getExecutionStorage } from "./lib/hosts/executionStorage";
import { randomUUID } from "./lib/utils";
import {
  addCard,
  addConnector,
  addSection,
  createStarterSections,
  createWhiteboard,
  moveCard,
  moveSection,
  nextWhiteboardCode,
  normalizeWhiteboards,
  removeCard,
  removeConnector,
  removeSection,
  renameSection,
  sortWhiteboards,
  updateCard,
  type StickyColor,
  type Whiteboard,
} from "./whiteboards.logic";

interface WhiteboardsStoreState {
  boards: Whiteboard[];
  createBoard: (input?: {
    readonly name?: string;
    readonly projectId?: ProjectId | null;
  }) => string;
  renameBoard: (id: string, name: string) => void;
  deleteBoard: (id: string) => void;
  /** Bring a deleted board back from its whole snapshot (the delete toast's Undo). */
  restoreBoard: (board: Whiteboard) => void;
  replaceBoard: (board: Whiteboard) => void;
  addCard: (
    boardId: string,
    input: { readonly x: number; readonly y: number; readonly color?: StickyColor },
  ) => string;
  updateCard: (
    boardId: string,
    cardId: string,
    patch: { readonly text?: string; readonly color?: StickyColor; readonly assignee?: string },
  ) => void;
  moveCard: (boardId: string, cardId: string, position: { x: number; y: number }) => void;
  removeCard: (boardId: string, cardId: string) => void;
  addSection: (
    boardId: string,
    input: { readonly x: number; readonly y: number; readonly title?: string },
  ) => string;
  renameSection: (boardId: string, sectionId: string, title: string) => void;
  removeSection: (boardId: string, sectionId: string) => void;
  moveSection: (boardId: string, sectionId: string, position: { x: number; y: number }) => void;
  addConnector: (boardId: string, fromCardId: string, toCardId: string) => void;
  removeConnector: (boardId: string, connectorId: string) => void;
}

const WHITEBOARDS_STORAGE_KEY = "fhra:whiteboards:v1";

function updateBoard(
  boards: readonly Whiteboard[],
  boardId: string,
  update: (board: Whiteboard) => Whiteboard,
): Whiteboard[] | null {
  const board = boards.find((entry) => entry.id === boardId);
  if (!board) return null;
  const next = update(board);
  if (next === board) return null;
  return sortWhiteboards(boards.map((entry) => (entry.id === boardId ? next : entry)));
}

export const useWhiteboardsStore = create<WhiteboardsStoreState>()(
  persist(
    (set) => ({
      boards: [],
      createBoard: (input) => {
        const id = `board-${randomUUID()}`;
        set((state) => {
          const board = createWhiteboard({
            id,
            code: nextWhiteboardCode(state.boards),
            projectId: input?.projectId ?? null,
            sections: createStarterSections(id),
            now: Date.now(),
            ...(input?.name ? { name: input.name } : {}),
          });
          return { boards: sortWhiteboards([board, ...state.boards]) };
        });
        return id;
      },
      renameBoard: (id, name) => {
        const trimmed = name.trim();
        if (trimmed.length === 0) return;
        set((state) => {
          const existing = state.boards.find((board) => board.id === id);
          if (!existing || existing.name === trimmed) return state;
          const boards = state.boards.map((board) =>
            board.id === id ? { ...board, name: trimmed, updatedAt: Date.now() } : board,
          );
          return { boards: sortWhiteboards(boards) };
        });
      },
      deleteBoard: (id) => {
        set((state) => {
          const boards = state.boards.filter((board) => board.id !== id);
          return boards.length === state.boards.length ? state : { boards };
        });
      },
      restoreBoard: (board) => {
        set((state) => {
          if (state.boards.some((entry) => entry.id === board.id)) return state;
          return { boards: sortWhiteboards([board, ...state.boards]) };
        });
      },
      replaceBoard: (board) => {
        set((state) => {
          if (!state.boards.some((entry) => entry.id === board.id)) return state;
          return {
            boards: sortWhiteboards(
              state.boards.map((entry) => (entry.id === board.id ? board : entry)),
            ),
          };
        });
      },
      addCard: (boardId, input) => {
        const cardId = `card-${randomUUID()}`;
        set((state) => {
          const boards = updateBoard(state.boards, boardId, (board) =>
            addCard(board, { id: cardId, now: Date.now(), ...input }),
          );
          return boards ? { boards } : state;
        });
        return cardId;
      },
      updateCard: (boardId, cardId, patch) => {
        set((state) => {
          const boards = updateBoard(state.boards, boardId, (board) =>
            updateCard(board, cardId, patch, Date.now()),
          );
          return boards ? { boards } : state;
        });
      },
      moveCard: (boardId, cardId, position) => {
        set((state) => {
          const boards = updateBoard(state.boards, boardId, (board) =>
            moveCard(board, cardId, position, Date.now()),
          );
          return boards ? { boards } : state;
        });
      },
      removeCard: (boardId, cardId) => {
        set((state) => {
          const boards = updateBoard(state.boards, boardId, (board) =>
            removeCard(board, cardId, Date.now()),
          );
          return boards ? { boards } : state;
        });
      },
      addSection: (boardId, input) => {
        const sectionId = `section-${randomUUID()}`;
        set((state) => {
          const boards = updateBoard(state.boards, boardId, (board) =>
            addSection(board, {
              id: sectionId,
              title: input.title ?? "Section",
              x: input.x,
              y: input.y,
              now: Date.now(),
            }),
          );
          return boards ? { boards } : state;
        });
        return sectionId;
      },
      renameSection: (boardId, sectionId, title) => {
        set((state) => {
          const boards = updateBoard(state.boards, boardId, (board) =>
            renameSection(board, sectionId, title, Date.now()),
          );
          return boards ? { boards } : state;
        });
      },
      removeSection: (boardId, sectionId) => {
        set((state) => {
          const boards = updateBoard(state.boards, boardId, (board) =>
            removeSection(board, sectionId, Date.now()),
          );
          return boards ? { boards } : state;
        });
      },
      moveSection: (boardId, sectionId, position) => {
        set((state) => {
          const boards = updateBoard(state.boards, boardId, (board) =>
            moveSection(board, sectionId, position, Date.now()),
          );
          return boards ? { boards } : state;
        });
      },
      addConnector: (boardId, fromCardId, toCardId) => {
        set((state) => {
          const boards = updateBoard(state.boards, boardId, (board) =>
            addConnector(board, {
              id: `connector-${randomUUID()}`,
              fromCardId,
              toCardId,
              now: Date.now(),
            }),
          );
          return boards ? { boards } : state;
        });
      },
      removeConnector: (boardId, connectorId) => {
        set((state) => {
          const boards = updateBoard(state.boards, boardId, (board) =>
            removeConnector(board, connectorId, Date.now()),
          );
          return boards ? { boards } : state;
        });
      },
    }),
    {
      name: WHITEBOARDS_STORAGE_KEY,
      storage: createJSONStorage(getExecutionStorage),
      partialize: (state) => ({ boards: state.boards }),
      merge: (persistedState, currentState) => ({
        ...currentState,
        boards: normalizeWhiteboards(
          (persistedState as Partial<Pick<WhiteboardsStoreState, "boards">> | undefined)?.boards,
        ),
      }),
    },
  ),
);
