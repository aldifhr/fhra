// FILE: commandPalette.logic.ts
// Purpose: Build and rank the entries of the global command palette — the shell commands,
//          the app's surfaces, Settings rows, notes, and whiteboards — without React.
// Layer: Web app domain logic
// Exports: entry types, the surface catalog, and the entry builder.

import type { ProjectId } from "@fhra/contracts";

import { t } from "~/i18n";
import {
  rankProviderDiscoveryItems,
  type ProviderDiscoverySearchField,
} from "~/lib/providerDiscovery";
import {
  rankSettingsSearchEntries,
  settingsSearchEntryDescription,
  settingsSearchEntryTarget,
  settingsSearchEntryTitle,
  settingsSectionLabel,
  type SettingsSearchContext,
} from "~/settingsSearchIndex";
import type { SettingsSectionId } from "~/settingsNavigation";

/** What a palette entry can do once the user picks it. */
export type CommandPaletteAction =
  | { readonly kind: "path"; readonly path: string }
  | {
      readonly kind: "settings";
      readonly section: SettingsSectionId;
      readonly target: string | null;
    }
  | { readonly kind: "event"; readonly event: CommandPaletteWindowEvent };

/** Shell actions the palette cannot express as a route or a Settings anchor. */
export type CommandPaletteWindowEvent = "create-project";

export type CommandPaletteGroup = "commands" | "surfaces" | "settings" | "notes" | "whiteboards";

export interface CommandPaletteEntry {
  readonly id: string;
  readonly group: CommandPaletteGroup;
  readonly title: string;
  readonly description?: string;
  /** Where the entry lives, shown on the trailing side (a Settings page, a project). */
  readonly meta?: string;
  readonly keywords?: readonly string[];
  readonly action: CommandPaletteAction;
}

export interface CommandPaletteSection {
  readonly group: CommandPaletteGroup;
  readonly label: string;
  readonly entries: readonly CommandPaletteEntry[];
}

/** A note as the palette searches it; the view owns the store, so this stays plain data. */
export interface CommandPaletteNote {
  readonly id: string;
  readonly title: string;
  readonly body: string;
  readonly projectId: ProjectId | null;
}

/** A whiteboard as the palette searches it. */
export interface CommandPaletteBoard {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly projectId: ProjectId | null;
}

interface CommandPaletteSurfaceDefinition {
  readonly id: string;
  readonly titleKey: string;
  readonly path: string;
  readonly keywords: readonly string[];
}

/**
 * Every top-level surface the app rail can reach, in rail order. Settings is not a
 * route: it stays a command, which deep-links its sections through the settings dialog.
 */
export const COMMAND_PALETTE_SURFACES: readonly CommandPaletteSurfaceDefinition[] = [
  { id: "home", titleKey: "common:home", path: "/", keywords: ["chats", "threads"] },
  { id: "inbox", titleKey: "workspace:inbox", path: "/inbox", keywords: ["today", "review"] },
  { id: "tasks", titleKey: "chat:tasks", path: "/tasks", keywords: ["todos", "list"] },
  {
    id: "kanban",
    titleKey: "workspace:view_kanban",
    path: "/kanban",
    keywords: ["board", "columns", "drafts"],
  },
  { id: "notes", titleKey: "workspace:notes_title", path: "/notes", keywords: ["write"] },
  {
    id: "whiteboards",
    titleKey: "workspace:whiteboards_title",
    path: "/whiteboards",
    keywords: ["stickies", "sticky notes"],
  },
  { id: "canvas", titleKey: "workspace:canvasTitle", path: "/canvas", keywords: ["design"] },
  { id: "hubs", titleKey: "common:hubs", path: "/hubs", keywords: ["team", "library"] },
  {
    id: "pullRequests",
    titleKey: "workspace:codeReview",
    path: "/pull-requests",
    keywords: ["pr", "issue", "review"],
  },
  {
    id: "automations",
    titleKey: "automation:detail_breadcrumb",
    path: "/automations",
    keywords: ["schedule", "recurring"],
  },
  { id: "skills", titleKey: "common:plugin_skillsSection", path: "/skills", keywords: [] },
  { id: "plugins", titleKey: "common:plugin_pluginsTab", path: "/plugins", keywords: [] },
  {
    id: "apps",
    titleKey: "workspace:apps_title",
    path: "/apps",
    keywords: ["themes", "fonts"],
  },
];

interface CommandPaletteCommandDefinition {
  readonly id: string;
  readonly titleKey: string;
  readonly keywords: readonly string[];
  readonly action: CommandPaletteAction;
}

/** Shell commands first: the actions people reach for without leaving their work. */
export const COMMAND_PALETTE_COMMANDS: readonly CommandPaletteCommandDefinition[] = [
  {
    id: "settings",
    titleKey: "workspace:toast_settings",
    keywords: ["preferences", "options", "appearance"],
    action: { kind: "settings", section: "general", target: null },
  },
  {
    id: "usage-settings",
    titleKey: "workspace:usageGaugeLabel",
    keywords: ["quota", "limits", "tokens"],
    action: { kind: "settings", section: "usage", target: null },
  },
  {
    id: "new-project",
    titleKey: "workspace:projectPicker_newProject",
    keywords: ["add", "folder", "import", "repository"],
    action: { kind: "event", event: "create-project" },
  },
];

const SETTINGS_RESULT_LIMIT = 8;
const NOTE_RESULT_LIMIT = 6;
const BOARD_RESULT_LIMIT = 6;

function sectionLabel(group: CommandPaletteGroup): string {
  switch (group) {
    case "commands":
      return t("workspace:commandPalette_commands");
    case "surfaces":
      return t("workspace:commandPalette_goTo");
    case "settings":
      return t("workspace:toast_settings");
    case "notes":
      return t("workspace:notes_title");
    case "whiteboards":
      return t("workspace:whiteboards_title");
  }
}

interface RankedCatalogEntry<Definition> {
  readonly definition: Definition;
  readonly title: string;
  readonly fields: readonly ProviderDiscoverySearchField[];
}

function rankCatalog<
  Definition extends { readonly titleKey: string; readonly keywords: readonly string[] },
>(definitions: readonly Definition[], query: string): readonly RankedCatalogEntry<Definition>[] {
  const entries: RankedCatalogEntry<Definition>[] = definitions.map((definition) => {
    const title = t(definition.titleKey);
    return {
      definition,
      title,
      // The title carries the intent; synonyms match more loosely so "prefs" finds Settings.
      fields: [{ value: title }, { value: definition.keywords.join(" "), weight: 200 }],
    };
  });
  return rankProviderDiscoveryItems(entries, query, (entry) => entry.fields);
}

function surfaceEntry(
  ranked: RankedCatalogEntry<CommandPaletteSurfaceDefinition>,
): CommandPaletteEntry {
  return {
    id: `surface:${ranked.definition.id}`,
    group: "surfaces",
    title: ranked.title,
    keywords: ranked.definition.keywords,
    action: { kind: "path", path: ranked.definition.path },
  };
}

function commandEntry(
  ranked: RankedCatalogEntry<CommandPaletteCommandDefinition>,
): CommandPaletteEntry {
  return {
    id: `command:${ranked.definition.id}`,
    group: "commands",
    title: ranked.title,
    keywords: ranked.definition.keywords,
    action: ranked.definition.action,
  };
}

/** The `/notes` address for one note, with its project so the library keeps that scope. */
export function noteEntryPath(note: CommandPaletteNote): string {
  const params = new URLSearchParams();
  if (note.projectId) params.set("projectId", note.projectId);
  params.set("noteId", note.id);
  return `/notes?${params.toString()}`;
}

/** The `/whiteboards/$boardId` address for one board. */
export function boardEntryPath(board: CommandPaletteBoard): string {
  const params = new URLSearchParams();
  if (board.projectId) params.set("projectId", board.projectId);
  const query = params.toString();
  return `/whiteboards/${encodeURIComponent(board.code)}${query.length > 0 ? `?${query}` : ""}`;
}

function noteEntries(
  notes: readonly CommandPaletteNote[],
  query: string,
): readonly CommandPaletteEntry[] {
  const ranked = rankProviderDiscoveryItems(notes, query, (note) => [
    { value: note.title },
    { value: note.body, weight: 200 },
  ]);
  return ranked.slice(0, NOTE_RESULT_LIMIT).map((note) => ({
    id: `note:${note.id}`,
    group: "notes" as const,
    title: note.title,
    ...(note.body.trim().length > 0 ? { description: note.body.trim() } : {}),
    action: { kind: "path" as const, path: noteEntryPath(note) },
  }));
}

function boardEntries(
  boards: readonly CommandPaletteBoard[],
  query: string,
): readonly CommandPaletteEntry[] {
  const ranked = rankProviderDiscoveryItems(boards, query, (board) => [
    { value: board.name },
    { value: board.code, weight: 200 },
  ]);
  return ranked.slice(0, BOARD_RESULT_LIMIT).map((board) => ({
    id: `whiteboard:${board.id}`,
    group: "whiteboards" as const,
    title: board.name,
    meta: board.code,
    action: { kind: "path" as const, path: boardEntryPath(board) },
  }));
}

function settingsEntries(
  query: string,
  context: SettingsSearchContext | undefined,
): readonly CommandPaletteEntry[] {
  return rankSettingsSearchEntries(query, SETTINGS_RESULT_LIMIT, context).map((entry) => ({
    id: `setting:${entry.id}`,
    group: "settings" as const,
    title: settingsSearchEntryTitle(entry),
    description: settingsSearchEntryDescription(entry),
    meta: settingsSectionLabel(entry.section),
    action: {
      kind: "settings" as const,
      section: entry.section,
      target: settingsSearchEntryTarget(entry),
    },
  }));
}

export interface CommandPaletteBuildInput {
  readonly query: string;
  readonly notes: readonly CommandPaletteNote[];
  readonly boards: readonly CommandPaletteBoard[];
  readonly settingsContext?: SettingsSearchContext | undefined;
  /** Total entries kept after ranking, so a broad query never builds a huge list. */
  readonly limit?: number;
}

const DEFAULT_ENTRY_LIMIT = 40;

/**
 * Build the palette's groups for one query. Idle (empty query) the palette lists the
 * commands and every surface; a query ranks commands and surfaces, then adds the
 * matching Settings rows, notes, and boards — work that has no search of its own.
 */
export function buildCommandPaletteSections(
  input: CommandPaletteBuildInput,
): readonly CommandPaletteSection[] {
  const query = input.query.trim();
  const limit = input.limit ?? DEFAULT_ENTRY_LIMIT;
  const commands = rankCatalog(COMMAND_PALETTE_COMMANDS, query).map(commandEntry);
  const surfaces = rankCatalog(COMMAND_PALETTE_SURFACES, query).map(surfaceEntry);
  const sections: CommandPaletteSection[] = [];
  const remaining = () =>
    limit - sections.reduce((total, section) => total + section.entries.length, 0);
  const pushSection = (group: CommandPaletteGroup, entries: readonly CommandPaletteEntry[]) => {
    const capped = entries.slice(0, Math.max(remaining(), 0));
    if (capped.length === 0) return;
    sections.push({ group, label: sectionLabel(group), entries: capped });
  };

  pushSection("commands", commands);
  pushSection("surfaces", surfaces);
  if (query.length === 0) return sections;
  pushSection("settings", settingsEntries(query, input.settingsContext));
  pushSection("notes", noteEntries(input.notes, query));
  pushSection("whiteboards", boardEntries(input.boards, query));
  return sections;
}

/** Flatten the groups into one list, so arrow keys run down the whole palette. */
export function flattenCommandPaletteSections(
  sections: readonly CommandPaletteSection[],
): readonly CommandPaletteEntry[] {
  return sections.flatMap((section) => section.entries);
}
