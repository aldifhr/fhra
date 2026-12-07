// FILE: ComposerEmojiPicker.tsx
// Purpose: Smiley trigger beside the composer's `+` that opens a searchable emoji grid above
//   the composer; picking one inserts it at the caret in the draft.
// Layer: Chat composer presentation
// Depends on: the bundled emoji list and its prefix-word search, the shared grid keyboard
//   helper, and the popover / button primitives.

import { useMemo, useRef, useState, type KeyboardEvent } from "react";

import { useTranslation } from "~/i18n";
import { CentralIcon } from "~/lib/central-icons";
import { matchesKeywordQuery } from "~/lib/keywordQuery";
import { firstEmoji } from "~/lib/projectAppearance";
import { PROJECT_EMOJI_OPTIONS } from "~/lib/projectEmoji";
import { handleActionGridKeyDown } from "~/lib/radioGridKeyboard";
import { cn } from "~/lib/utils";
import { ProjectEmojiGlyph } from "../ProjectSidebarIcon";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import {
  COMPOSER_ACTION_CIRCLE_CLASS_NAME,
  COMPOSER_PICKER_OPTION_RADIUS_CLASS_NAME,
} from "./composerPickerStyles";

const GRID_COLUMNS = 8;

/** One emoji of the grid; a soft filled square on hover, like the project appearance grid. */
const EMOJI_CELL_CLASS_NAME = cn(
  "flex size-8 cursor-pointer items-center justify-center outline-hidden transition-colors",
  COMPOSER_PICKER_OPTION_RADIUS_CLASS_NAME,
  "hover:bg-foreground/6 focus-visible:ring-2 focus-visible:ring-ring/50",
);

export function ComposerEmojiPicker(props: {
  /** Inserts the picked emoji at the caret, then the picker hands the caret back. */
  onPick: (emoji: string) => void;
}) {
  const { t } = useTranslation();

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const trimmedQuery = query.trim();

  // The project picker's bundled list doubles for the composer: it is already offline and
  // keyword-searchable, so a chat message needs no second emoji bundle.
  const emoji = useMemo(() => {
    if (trimmedQuery.length === 0) {
      return PROJECT_EMOJI_OPTIONS.map((option) => option.emoji);
    }
    const matches = PROJECT_EMOJI_OPTIONS.filter(
      (option) =>
        option.emoji === trimmedQuery || matchesKeywordQuery(trimmedQuery, option.keywords),
    ).map((option) => option.emoji);
    // Any emoji pasted into the search is offered too, so the bundled list is a shortcut
    // rather than a limit.
    const typed = firstEmoji(trimmedQuery);
    return typed && !matches.includes(typed) ? [typed, ...matches] : matches;
  }, [trimmedQuery]);

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen);
    if (!nextOpen) setQuery("");
  };

  const handleGridKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    handleActionGridKeyDown(event, "[data-composer-emoji]", { columns: GRID_COLUMNS });
  };

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger
        render={
          <Button
            size="icon-sm"
            variant="circle"
            className={cn(
              COMPOSER_ACTION_CIRCLE_CLASS_NAME,
              open && "bg-[var(--color-background-button-secondary-hover)]",
            )}
            aria-label={t("chat:composer_emoji")}
            aria-expanded={open}
          />
        }
      >
        <CentralIcon name="emoji-add-reaction" className="size-3.5" />
      </PopoverTrigger>
      <PopoverPopup
        side="top"
        align="start"
        sideOffset={8}
        initialFocus={searchInputRef}
        className="w-80"
      >
        <div className="flex flex-col gap-2">
          <Input
            ref={searchInputRef}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("chat:composer_searchEmoji")}
            aria-label={t("chat:composer_searchEmoji")}
          />
          {emoji.length > 0 ? (
            <div
              role="group"
              aria-label={t("chat:composer_emoji")}
              onKeyDown={handleGridKeyDown}
              // About four rows, with the next one peeking so the scroll is discoverable.
              className="grid max-h-44 grid-cols-8 gap-1 overflow-y-auto overscroll-contain pb-0.5"
            >
              {emoji.map((option, index) => (
                <button
                  key={option}
                  type="button"
                  data-composer-emoji
                  aria-label={option}
                  // Roving tabindex: the grid is one tab stop, entered at the first cell.
                  tabIndex={index === 0 ? 0 : -1}
                  onClick={() => {
                    props.onPick(option);
                    setOpen(false);
                  }}
                  className={EMOJI_CELL_CLASS_NAME}
                >
                  <ProjectEmojiGlyph emoji={option} className="size-5" />
                </button>
              ))}
            </div>
          ) : (
            <p className="py-6 text-center text-ui-sm text-muted-foreground">
              {t("chat:composer_noEmojiMatch")}
            </p>
          )}
        </div>
      </PopoverPopup>
    </Popover>
  );
}
