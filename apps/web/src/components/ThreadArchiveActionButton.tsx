// FILE: ThreadArchiveActionButton.tsx
// Purpose: Hover-revealed archive action shared by chat and thread rows — one icon,
//          label, sizing, and row-activation guard.
// Layer: Sidebar UI primitive
// Exports: ThreadArchiveActionButton, THREAD_ARCHIVE_ICON

import { HiOutlineArchiveBox } from "react-icons/hi2";

import type { ThreadId } from "@fhra/contracts";

import { cn } from "~/lib/utils";
import { SIDEBAR_TRAILING_ICON_CLASS } from "./sidebarGlyphs";
import { SidebarIconButton } from "./SidebarIconButton";
import type { ThreadNoun } from "~/lib/threadNoun";
import { useTranslation } from "~/i18n";

export const THREAD_ARCHIVE_ICON = HiOutlineArchiveBox;

export function ThreadArchiveActionButton({
  threadId,
  noun = "thread",
  toneClassName,
  disabled,
  onArchive,
}: {
  threadId: ThreadId;
  /** The row's noun: a chat outside a project, a thread inside one. */
  noun?: ThreadNoun;
  toneClassName?: string;
  disabled?: boolean;
  onArchive: () => void;
}) {
  const { t } = useTranslation();
  const label = t(noun === "chat" ? "common:archive_archiveChat" : "common:archive_archiveThread");

  return (
    <SidebarIconButton
      icon={THREAD_ARCHIVE_ICON}
      label={label}
      title={label}
      disabled={disabled}
      data-testid={`thread-archive-${threadId}`}
      size="md"
      // Match the pin and the right-side meta chips (shared trailing-icon size).
      iconClassName={SIDEBAR_TRAILING_ICON_CLASS}
      className={cn("hover:text-foreground", toneClassName)}
      onMouseDown={(event) => {
        event.preventDefault();
        event.stopPropagation();
      }}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onArchive();
      }}
    />
  );
}
