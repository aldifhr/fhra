// FILE: CommandPalette.tsx
// Purpose: The global command palette (⌘⇧P / Ctrl+Shift+P): run a shell command, jump to
//          a surface, open a Settings row, or find a note or board, from anywhere.
// Layer: Web UI component
// Exports: CommandPalette

import { Autocomplete as AutocompletePrimitive } from "@base-ui/react/autocomplete";
import { useMemo, useState } from "react";

import { useTranslation } from "~/i18n";
import {
  isWorkspacePath,
  readWorkspaceFrame,
  requestCreateProjectDialog,
} from "~/lib/hosts/workspaceFrame";
import { appHistory } from "~/appNavigation";
import { useNotesStore } from "~/notesStore";
import { useSettingsDialogStore } from "~/settingsDialogStore";
import { useWhiteboardsStore } from "~/whiteboardsStore";
import { buildCommandPaletteSections, type CommandPaletteEntry } from "./commandPalette.logic";
import {
  PALETTE_GROUP_LABEL_CLASS,
  PALETTE_INPUT_CLASS,
  PALETTE_ITEM_CLASS,
  PALETTE_META_CLASS,
  PALETTE_STATUS_CLASS,
  PALETTE_TEXT_CLASS,
} from "./sidebarSearchPaletteStyles";
import {
  Command,
  CommandDialog,
  CommandDialogPopup,
  CommandGroup,
  CommandGroupLabel,
  CommandItem,
  CommandList,
  CommandStatus,
} from "./ui/command";

export function CommandPalette({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <CommandDialog open={open} onOpenChange={onOpenChange}>
      <CommandDialogPopup className="max-w-lg rounded-lg border-transparent before:rounded-[calc(var(--radius-lg)-1px)] before:shadow-none dark:before:shadow-none">
        {/* Mounted only while open, so closing the palette forgets the query and the
            highlight without a reset effect. */}
        {open ? <CommandPaletteContent onDone={() => onOpenChange(false)} /> : null}
      </CommandDialogPopup>
    </CommandDialog>
  );
}

function CommandPaletteContent({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation();
  const notes = useNotesStore((state) => state.notes);
  const boards = useWhiteboardsStore((state) => state.boards);
  const openSettings = useSettingsDialogStore((state) => state.openSettings);
  const [query, setQuery] = useState("");

  const sections = useMemo(
    () => buildCommandPaletteSections({ query, notes, boards }),
    [query, notes, boards],
  );

  const runEntry = (entry: CommandPaletteEntry) => {
    onDone();
    const action = entry.action;
    switch (action.kind) {
      case "path": {
        if (!isWorkspacePath(action.path)) return;
        // Inside a remote workspace frame the frame owns the route, so the address
        // travels through its controller instead of the local app's history.
        const frame = readWorkspaceFrame();
        if (frame) frame.controller.navigate(action.path);
        else appHistory.push(action.path);
        return;
      }
      case "settings":
        openSettings({
          section: action.section,
          ...(action.target === null ? {} : { target: action.target }),
        });
        return;
      case "event":
        if (action.event === "create-project") requestCreateProjectDialog();
        return;
    }
  };

  return (
    <Command autoHighlight="always" mode="none">
      {/* Bare input, no hairline: the header row IS the input, like ⌘P. */}
      <AutocompletePrimitive.Input
        autoFocus
        className={PALETTE_INPUT_CLASS}
        placeholder={t("workspace:commandPalette_placeholder")}
        aria-label={t("workspace:commandPalette_placeholder")}
        value={query}
        onChange={(event) => setQuery(event.currentTarget.value)}
      />
      <CommandList className="max-h-[min(30rem,60vh)] not-empty:px-1.5 not-empty:pt-0 not-empty:pb-2">
        {sections.map((section) => (
          <CommandGroup key={section.group}>
            <CommandGroupLabel className={PALETTE_GROUP_LABEL_CLASS}>
              <span>{section.label}</span>
            </CommandGroupLabel>
            {section.entries.map((entry) => (
              <CommandItem
                key={entry.id}
                value={entry.id}
                className={PALETTE_ITEM_CLASS}
                onMouseDown={(event) => {
                  event.preventDefault();
                }}
                onClick={() => runEntry(entry)}
              >
                <span className={PALETTE_TEXT_CLASS}>{entry.title}</span>
                {entry.description ? (
                  <span className={PALETTE_META_CLASS}>{entry.description}</span>
                ) : null}
                {entry.meta ? <span className={PALETTE_META_CLASS}>{entry.meta}</span> : null}
              </CommandItem>
            ))}
          </CommandGroup>
        ))}
      </CommandList>
      {sections.length === 0 ? (
        <CommandStatus className={PALETTE_STATUS_CLASS}>
          {t("workspace:commandPalette_noMatches")}
        </CommandStatus>
      ) : null}
    </Command>
  );
}
