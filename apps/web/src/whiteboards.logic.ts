// FILE: whiteboards.logic.ts
// Purpose: Pure model rules for local whiteboards: boards, sections, sticky notes,
//          connectors, positions, board codes, ordering, and safe persisted-state
//          normalization.
// Layer: Web app domain logic
// Exports: whiteboard types and constants, board/card/section/connector helpers,
//          normalization, sorting.

import { ProjectId } from "@fhra/contracts";

export const WHITEBOARD_WIDTH = 6000;
export const WHITEBOARD_HEIGHT = 4000;
export const STICKY_WIDTH = 200;
export const STICKY_MIN_HEIGHT = 140;
export const STICKY_COLORS = ["yellow", "green", "blue", "pink", "orange", "purple"] as const;
export const SECTION_DEFAULT_WIDTH = 560;
export const SECTION_DEFAULT_HEIGHT = 380;

export type StickyColor = (typeof STICKY_COLORS)[number];

export interface StickyNote {
  readonly id: string;
  readonly text: string;
  readonly x: number;
  readonly y: number;
  readonly color: StickyColor;
  /** Display name on the card's chip; empty means unassigned. */
  readonly assignee: string;
}

export interface WhiteboardSection {
  readonly id: string;
  readonly title: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface WhiteboardConnector {
  readonly id: string;
  readonly fromCardId: string;
  readonly toCardId: string;
}

export interface Whiteboard {
  readonly id: string;
  /** Human-readable route id, for example `WB-1001`. */
  readonly code: string;
  readonly name: string;
  /** Owning project; null for boards saved before whiteboards were project-scoped. */
  readonly projectId: ProjectId | null;
  readonly cards: StickyNote[];
  readonly sections: WhiteboardSection[];
  readonly connectors: WhiteboardConnector[];
  readonly createdAt: number;
  readonly updatedAt: number;
}

export const DEFAULT_WHITEBOARD_NAME = "Untitled board";
export const WHITEBOARD_CODE_START = 1001;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readTimestamp(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : fallback;
}

function readStickyColor(value: unknown): StickyColor {
  return STICKY_COLORS.includes(value as StickyColor) ? (value as StickyColor) : "yellow";
}

function readText(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function readProjectId(value: unknown): ProjectId | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : ProjectId.makeUnsafe(trimmed);
}

function readFiniteNumber(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

/** Keeps a card fully inside the board, leaving a little breathing room at the edges. */
export function clampCardPosition(x: number, y: number): { x: number; y: number } {
  const maxX = WHITEBOARD_WIDTH - STICKY_WIDTH;
  const maxY = WHITEBOARD_HEIGHT - STICKY_MIN_HEIGHT;
  return {
    x: Math.min(Math.max(0, Math.round(x)), maxX),
    y: Math.min(Math.max(0, Math.round(y)), maxY),
  };
}

function clampSectionPosition(x: number, y: number): { x: number; y: number } {
  return {
    x: Math.min(Math.max(0, Math.round(x)), WHITEBOARD_WIDTH - SECTION_DEFAULT_WIDTH),
    y: Math.min(Math.max(0, Math.round(y)), WHITEBOARD_HEIGHT - SECTION_DEFAULT_HEIGHT),
  };
}

/** Parses a `WB-####` code. Returns null for anything else. */
export function parseWhiteboardCode(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const match = /^WB-(\d+)$/.exec(value.trim());
  if (!match) return null;
  const sequence = Number.parseInt(match[1]!, 10);
  return Number.isSafeInteger(sequence) && sequence >= WHITEBOARD_CODE_START ? sequence : null;
}

export function formatWhiteboardCode(sequence: number): string {
  return `WB-${Math.max(WHITEBOARD_CODE_START, Math.trunc(sequence))}`;
}

/** Next free board code after the highest code already in use. */
export function nextWhiteboardCode(boards: readonly Pick<Whiteboard, "code">[]): string {
  let highest = WHITEBOARD_CODE_START - 1;
  for (const board of boards) {
    const sequence = parseWhiteboardCode(board.code);
    if (sequence !== null && sequence > highest) highest = sequence;
  }
  return formatWhiteboardCode(highest + 1);
}

/** Three starter sections keep a new board from opening completely blank. */
export function createStarterSections(boardId: string): WhiteboardSection[] {
  const titles = ["Overview", "Goals", "Risks"];
  return titles.map((title, index) => ({
    id: `${boardId}-section-${index + 1}`,
    title,
    x: 80 + index * 600,
    y: 180,
    width: SECTION_DEFAULT_WIDTH,
    height: SECTION_DEFAULT_HEIGHT,
  }));
}

export function createWhiteboard(input: {
  readonly id: string;
  readonly code?: string;
  readonly name?: string;
  readonly projectId?: ProjectId | null;
  readonly sections?: readonly WhiteboardSection[];
  readonly now: number;
}): Whiteboard {
  return {
    id: input.id,
    code: input.code ?? formatWhiteboardCode(WHITEBOARD_CODE_START),
    name: input.name ?? DEFAULT_WHITEBOARD_NAME,
    projectId: input.projectId ?? null,
    cards: [],
    sections: input.sections ? [...input.sections] : [],
    connectors: [],
    createdAt: input.now,
    updatedAt: input.now,
  };
}

export function normalizeCards(value: unknown): StickyNote[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const cards: StickyNote[] = [];
  for (const entry of value) {
    if (!isRecord(entry)) continue;
    const id = typeof entry.id === "string" ? entry.id : "";
    if (id.length === 0 || seen.has(id)) continue;
    seen.add(id);
    const position = clampCardPosition(readFiniteNumber(entry.x, 0), readFiniteNumber(entry.y, 0));
    cards.push({
      id,
      text: readText(entry.text),
      x: position.x,
      y: position.y,
      color: readStickyColor(entry.color),
      assignee: readText(entry.assignee).slice(0, 40),
    });
  }
  return cards;
}

export function normalizeSections(value: unknown): WhiteboardSection[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const sections: WhiteboardSection[] = [];
  for (const entry of value) {
    if (!isRecord(entry)) continue;
    const id = typeof entry.id === "string" ? entry.id : "";
    if (id.length === 0 || seen.has(id)) continue;
    seen.add(id);
    const position = clampSectionPosition(
      readFiniteNumber(entry.x, 0),
      readFiniteNumber(entry.y, 0),
    );
    sections.push({
      id,
      title: readText(entry.title).trim().slice(0, 80) || "Section",
      x: position.x,
      y: position.y,
      width: Math.min(
        Math.max(280, Math.round(readFiniteNumber(entry.width, SECTION_DEFAULT_WIDTH))),
        3000,
      ),
      height: Math.min(
        Math.max(200, Math.round(readFiniteNumber(entry.height, SECTION_DEFAULT_HEIGHT))),
        3000,
      ),
    });
  }
  return sections;
}

export function normalizeConnectors(
  value: unknown,
  cards: readonly Pick<StickyNote, "id">[],
): WhiteboardConnector[] {
  if (!Array.isArray(value)) return [];
  const cardIds = new Set(cards.map((card) => card.id));
  const seen = new Set<string>();
  const pairs = new Set<string>();
  const connectors: WhiteboardConnector[] = [];
  for (const entry of value) {
    if (!isRecord(entry)) continue;
    const id = typeof entry.id === "string" ? entry.id : "";
    const fromCardId = typeof entry.fromCardId === "string" ? entry.fromCardId : "";
    const toCardId = typeof entry.toCardId === "string" ? entry.toCardId : "";
    if (id.length === 0 || seen.has(id)) continue;
    if (fromCardId === toCardId) continue;
    if (!cardIds.has(fromCardId) || !cardIds.has(toCardId)) continue;
    const pair = [fromCardId, toCardId].toSorted().join("|");
    if (pairs.has(pair)) continue;
    seen.add(id);
    pairs.add(pair);
    connectors.push({ id, fromCardId, toCardId });
  }
  return connectors;
}

export function normalizeWhiteboards(value: unknown): Whiteboard[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const usedCodes = new Set<string>();
  let highestSequence = WHITEBOARD_CODE_START - 1;
  for (const entry of value) {
    if (!isRecord(entry)) continue;
    const sequence = parseWhiteboardCode(entry.code);
    if (sequence !== null && sequence > highestSequence) highestSequence = sequence;
  }
  let nextSequence = highestSequence + 1;
  const boards: Whiteboard[] = [];
  for (const entry of value) {
    if (!isRecord(entry)) continue;
    const id = typeof entry.id === "string" ? entry.id : "";
    const name = typeof entry.name === "string" ? entry.name : "";
    if (id.length === 0 || name.trim().length === 0 || seen.has(id)) continue;
    seen.add(id);
    let code = readText(entry.code).trim();
    if (parseWhiteboardCode(code) === null || usedCodes.has(code)) {
      while (usedCodes.has(formatWhiteboardCode(nextSequence))) nextSequence += 1;
      code = formatWhiteboardCode(nextSequence);
      nextSequence += 1;
    }
    usedCodes.add(code);
    const cards = normalizeCards(entry.cards);
    const createdAt = readTimestamp(entry.createdAt, 0);
    boards.push({
      id,
      code,
      name,
      projectId: readProjectId(entry.projectId),
      cards,
      sections: normalizeSections(entry.sections),
      connectors: normalizeConnectors(entry.connectors, cards),
      createdAt,
      updatedAt: readTimestamp(entry.updatedAt, createdAt),
    });
  }
  return sortWhiteboards(boards);
}

/** Most recently edited boards first. */
export function sortWhiteboards(boards: readonly Whiteboard[]): Whiteboard[] {
  return boards.toSorted((left, right) => {
    if (left.updatedAt !== right.updatedAt) return right.updatedAt - left.updatedAt;
    return left.name.localeCompare(right.name);
  });
}

export function addCard(
  board: Whiteboard,
  input: {
    readonly id: string;
    readonly x: number;
    readonly y: number;
    readonly color?: StickyColor;
    readonly text?: string;
    readonly assignee?: string;
    readonly now: number;
  },
): Whiteboard {
  const position = clampCardPosition(input.x, input.y);
  return {
    ...board,
    updatedAt: input.now,
    cards: [
      ...board.cards,
      {
        id: input.id,
        text: input.text ?? "",
        x: position.x,
        y: position.y,
        color: input.color ?? "yellow",
        assignee: input.assignee ?? "",
      },
    ],
  };
}

export function updateCard(
  board: Whiteboard,
  cardId: string,
  patch: { readonly text?: string; readonly color?: StickyColor; readonly assignee?: string },
  now: number,
): Whiteboard {
  let changed = false;
  const cards = board.cards.map((card) => {
    if (card.id !== cardId) return card;
    const text = patch.text ?? card.text;
    const color = patch.color ?? card.color;
    const assignee = patch.assignee ?? card.assignee;
    if (text === card.text && color === card.color && assignee === card.assignee) return card;
    changed = true;
    return { ...card, text, color, assignee };
  });
  return changed ? { ...board, cards, updatedAt: now } : board;
}

export function moveCard(
  board: Whiteboard,
  cardId: string,
  position: { readonly x: number; readonly y: number },
  now: number,
): Whiteboard {
  const next = clampCardPosition(position.x, position.y);
  const existing = board.cards.find((card) => card.id === cardId);
  if (!existing) return board;
  if (existing.x === next.x && existing.y === next.y) return board;
  return {
    ...board,
    updatedAt: now,
    cards: board.cards.map((card) => (card.id === cardId ? { ...card, ...next } : card)),
  };
}

export function removeCard(board: Whiteboard, cardId: string, now: number): Whiteboard {
  const cards = board.cards.filter((card) => card.id !== cardId);
  if (cards.length === board.cards.length) return board;
  return {
    ...board,
    cards,
    connectors: board.connectors.filter(
      (connector) => connector.fromCardId !== cardId && connector.toCardId !== cardId,
    ),
    updatedAt: now,
  };
}

export function addSection(
  board: Whiteboard,
  input: {
    readonly id: string;
    readonly title: string;
    readonly x: number;
    readonly y: number;
    readonly width?: number;
    readonly height?: number;
    readonly now: number;
  },
): Whiteboard {
  const position = clampSectionPosition(input.x, input.y);
  return {
    ...board,
    updatedAt: input.now,
    sections: [
      ...board.sections,
      {
        id: input.id,
        title: input.title.trim().slice(0, 80) || "Section",
        x: position.x,
        y: position.y,
        width: input.width ?? SECTION_DEFAULT_WIDTH,
        height: input.height ?? SECTION_DEFAULT_HEIGHT,
      },
    ],
  };
}

export function renameSection(
  board: Whiteboard,
  sectionId: string,
  title: string,
  now: number,
): Whiteboard {
  const trimmed = title.trim().slice(0, 80);
  if (trimmed.length === 0) return board;
  let changed = false;
  const sections = board.sections.map((section) => {
    if (section.id !== sectionId || section.title === trimmed) return section;
    changed = true;
    return { ...section, title: trimmed };
  });
  return changed ? { ...board, sections, updatedAt: now } : board;
}

export function removeSection(board: Whiteboard, sectionId: string, now: number): Whiteboard {
  const sections = board.sections.filter((section) => section.id !== sectionId);
  return sections.length === board.sections.length ? board : { ...board, sections, updatedAt: now };
}

export function moveSection(
  board: Whiteboard,
  sectionId: string,
  position: { readonly x: number; readonly y: number },
  now: number,
): Whiteboard {
  const next = clampSectionPosition(position.x, position.y);
  const existing = board.sections.find((section) => section.id === sectionId);
  if (!existing) return board;
  if (existing.x === next.x && existing.y === next.y) return board;
  return {
    ...board,
    updatedAt: now,
    sections: board.sections.map((section) =>
      section.id === sectionId ? { ...section, ...next } : section,
    ),
  };
}

export function addConnector(
  board: Whiteboard,
  input: {
    readonly id: string;
    readonly fromCardId: string;
    readonly toCardId: string;
    readonly now: number;
  },
): Whiteboard {
  if (input.fromCardId === input.toCardId) return board;
  const cardIds = new Set(board.cards.map((card) => card.id));
  if (!cardIds.has(input.fromCardId) || !cardIds.has(input.toCardId)) return board;
  const pair = [input.fromCardId, input.toCardId].toSorted().join("|");
  const duplicate = board.connectors.some(
    (connector) => [connector.fromCardId, connector.toCardId].toSorted().join("|") === pair,
  );
  if (duplicate) return board;
  return {
    ...board,
    updatedAt: input.now,
    connectors: [
      ...board.connectors,
      { id: input.id, fromCardId: input.fromCardId, toCardId: input.toCardId },
    ],
  };
}

export function removeConnector(board: Whiteboard, connectorId: string, now: number): Whiteboard {
  const connectors = board.connectors.filter((connector) => connector.id !== connectorId);
  return connectors.length === board.connectors.length
    ? board
    : { ...board, connectors, updatedAt: now };
}
