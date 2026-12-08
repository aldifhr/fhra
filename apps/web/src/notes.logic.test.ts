// FILE: notes.logic.test.ts
// Purpose: Verifies note ordering, edits, pinning, search, and persisted-state normalization.
// Layer: Domain logic test

import { describe, expect, it } from "vitest";

import {
  createNote,
  deleteNote,
  filterNotes,
  normalizeNotes,
  noteDisplayTitle,
  sortNotes,
  togglePinned,
  updateNote,
  type Note,
} from "./notes.logic";

function note(overrides: Partial<Note> & { id: string }): Note {
  return {
    id: overrides.id,
    title: overrides.title ?? overrides.id,
    body: overrides.body ?? "",
    projectId: overrides.projectId ?? null,
    createdAt: overrides.createdAt ?? 0,
    updatedAt: overrides.updatedAt ?? 0,
    pinned: overrides.pinned ?? false,
  };
}

describe("notes logic", () => {
  it("creates a blank note with the supplied title and timestamp", () => {
    expect(createNote({ id: "a", now: 10 })).toEqual({
      id: "a",
      title: "Untitled note",
      body: "",
      projectId: null,
      createdAt: 10,
      updatedAt: 10,
      pinned: false,
    });
    expect(createNote({ id: "b", now: 10, title: "Plan" }).title).toBe("Plan");
  });

  it("orders pinned notes first, then most recently edited", () => {
    const notes = [
      note({ id: "old", updatedAt: 1 }),
      note({ id: "pinned", updatedAt: 1, pinned: true }),
      note({ id: "new", updatedAt: 5 }),
    ];
    expect(sortNotes(notes).map((entry) => entry.id)).toEqual(["pinned", "new", "old"]);
  });

  it("updates only changed fields and preserves the array when nothing changes", () => {
    const notes = [note({ id: "a", title: "Plan", body: "one", updatedAt: 1 })];
    const edited = updateNote(notes, "a", { body: "two" }, 9);
    expect(edited[0]).toMatchObject({ title: "Plan", body: "two", updatedAt: 9 });
    expect(updateNote(edited, "a", { body: "two" }, 10)).toBe(edited);
    expect(updateNote(notes, "missing", { body: "x" }, 10)).toBe(notes);
  });

  it("pins, deletes, and searches title or body", () => {
    const notes = [
      note({ id: "a", title: "Weekly plan", body: "ship whiteboard" }),
      note({ id: "b", title: "Groceries", body: "milk" }),
    ];
    expect(togglePinned(notes, "b", 3)[0]).toMatchObject({ id: "b", pinned: true, updatedAt: 3 });
    expect(deleteNote(notes, "a").map((entry) => entry.id)).toEqual(["b"]);
    expect(filterNotes(notes, "WHITEBOARD").map((entry) => entry.id)).toEqual(["a"]);
    expect(filterNotes(notes, "milk").map((entry) => entry.id)).toEqual(["b"]);
    expect(filterNotes(notes, "  ")).toHaveLength(2);
  });

  it("falls back to a label for an empty title", () => {
    expect(noteDisplayTitle(note({ id: "a", title: "   " }), "Untitled note")).toBe(
      "Untitled note",
    );
  });

  it("drops malformed and duplicate persisted notes and keeps empty titles", () => {
    const normalized = normalizeNotes([
      {
        id: "a",
        title: "Plan",
        body: "text",
        projectId: "project-1",
        createdAt: 1,
        updatedAt: 2,
        pinned: true,
      },
      { id: "a", title: "Duplicate" },
      { id: "b", title: "", body: "" },
      { id: "", title: "No id" },
      "not a note",
      { id: "c", title: "Missing timestamps", body: 42, projectId: 7 },
    ]);
    expect(normalized.map((entry) => entry.id)).toEqual(["a", "b", "c"]);
    expect(normalized[0]).toMatchObject({ pinned: true, updatedAt: 2, projectId: "project-1" });
    expect(normalized[1]).toMatchObject({ title: "", body: "", projectId: null });
    expect(normalized[2]).toMatchObject({ body: "", createdAt: 0, updatedAt: 0, projectId: null });
    expect(normalizeNotes(undefined)).toEqual([]);
  });
});
