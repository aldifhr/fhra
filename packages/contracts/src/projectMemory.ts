// FILE: projectMemory.ts
// Purpose: Wire types for reading a regular project's automatic memory notes.
// Layer: Cross-process contracts
//
// Memory notes are generated on the server from settled project turns. The UI
// only reads them; extraction and storage stay server-side.

import { Schema } from "effect";

import { IsoDateTime, ProjectId, TrimmedNonEmptyString } from "./baseSchemas";

/** Newest notes a client may request in one listing. */
export const PROJECT_MEMORY_PAGE_MAX = 100;

export const ProjectMemoryEntry = Schema.Struct({
  // Plain ids keep the store's decode boundary independent of orchestration brands;
  // the UI only groups by, and displays, these values.
  threadId: TrimmedNonEmptyString,
  turnId: Schema.NullOr(TrimmedNonEmptyString),
  assistantMessageId: TrimmedNonEmptyString,
  title: TrimmedNonEmptyString,
  text: TrimmedNonEmptyString,
  createdAt: IsoDateTime,
});
export type ProjectMemoryEntry = typeof ProjectMemoryEntry.Type;

export const ProjectMemoryListInput = Schema.Struct({
  projectId: ProjectId,
});
export type ProjectMemoryListInput = typeof ProjectMemoryListInput.Type;

export const ProjectMemoryListResult = Schema.Struct({
  /** Newest first. Empty for hubs, chats, studios, and projects without notes. */
  entries: Schema.Array(ProjectMemoryEntry),
});
export type ProjectMemoryListResult = typeof ProjectMemoryListResult.Type;
