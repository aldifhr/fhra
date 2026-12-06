// FILE: notes.logic.ts
// Purpose: Pure model rules for locally stored notes: creation, edits, ordering, search,
//          pinning, and safe normalization of persisted state.
// Layer: Web app domain logic
// Exports: Note type, normalization, CRUD helpers, sorting and filtering.

import { ProjectId } from "@fhra/contracts";

export interface Note {
  readonly id: string;
  readonly title: string;
  readonly body: string;
  /** Owning project; null for notes saved before notes were project-scoped. */
  readonly projectId: ProjectId | null;
  readonly createdAt: number;
  readonly updatedAt: number;
  readonly pinned: boolean;
}

export interface NoteDraft {
  readonly id: string;
  readonly title?: string;
  readonly body?: string;
  readonly projectId?: ProjectId | null;
  readonly now: number;
}

export const DEFAULT_NOTE_TITLE = "Untitled note";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readTimestamp(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : fallback;
}

function readProjectId(value: unknown): ProjectId | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : ProjectId.makeUnsafe(trimmed);
}

export function createNote(input: NoteDraft): Note {
  return {
    id: input.id,
    title: input.title ?? DEFAULT_NOTE_TITLE,
    body: input.body ?? "",
    projectId: input.projectId ?? null,
    createdAt: input.now,
    updatedAt: input.now,
    pinned: false,
  };
}

/** Keeps only well-formed notes, most recently updated first, with unique ids. */
export function normalizeNotes(value: unknown): Note[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const notes: Note[] = [];
  for (const entry of value) {
    if (!isRecord(entry)) continue;
    const id = typeof entry.id === "string" ? entry.id : "";
    const title = typeof entry.title === "string" ? entry.title : "";
    if (id.length === 0 || seen.has(id)) continue;
    seen.add(id);
    const createdAt = readTimestamp(entry.createdAt, 0);
    notes.push({
      id,
      title,
      body: typeof entry.body === "string" ? entry.body : "",
      projectId: readProjectId(entry.projectId),
      createdAt,
      updatedAt: readTimestamp(entry.updatedAt, createdAt),
      pinned: entry.pinned === true,
    });
  }
  return sortNotes(notes);
}

/** Pinned notes first, then most recently edited, with title as a stable tie-breaker. */
export function sortNotes(notes: readonly Note[]): Note[] {
  return notes.toSorted((left, right) => {
    if (left.pinned !== right.pinned) return left.pinned ? -1 : 1;
    if (left.updatedAt !== right.updatedAt) return right.updatedAt - left.updatedAt;
    return left.title.localeCompare(right.title);
  });
}

export function updateNote(
  notes: Note[],
  id: string,
  patch: { readonly title?: string; readonly body?: string },
  now: number,
): Note[] {
  let changed = false;
  const next = notes.map((note) => {
    if (note.id !== id) return note;
    const title = patch.title ?? note.title;
    const body = patch.body ?? note.body;
    if (title === note.title && body === note.body) return note;
    changed = true;
    return { ...note, title, body, updatedAt: now };
  });
  return changed ? sortNotes(next) : notes;
}

export function deleteNote(notes: readonly Note[], id: string): Note[] {
  return notes.filter((note) => note.id !== id);
}

export function togglePinned(notes: Note[], id: string, now: number): Note[] {
  let changed = false;
  const next = notes.map((note) => {
    if (note.id !== id) return note;
    changed = true;
    return { ...note, pinned: !note.pinned, updatedAt: now };
  });
  return changed ? sortNotes(next) : notes;
}

export function filterNotes(notes: readonly Note[], query: string): Note[] {
  const normalized = query.trim().toLowerCase();
  if (normalized.length === 0) return [...notes];
  return notes.filter(
    (note) =>
      note.title.toLowerCase().includes(normalized) || note.body.toLowerCase().includes(normalized),
  );
}

/** A title for the editor list: trimmed text, else a fallback label. */
export function noteDisplayTitle(note: Note, fallback = DEFAULT_NOTE_TITLE): string {
  const title = note.title.trim();
  return title.length > 0 ? title : fallback;
}
