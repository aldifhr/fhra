// FILE: SidebarThreadRowContent.tsx
// Purpose: Owns the shared identity and status content rendered by every Sidebar thread row.
// Exports: SidebarThreadRowContent and its terminal-status presentation type.

import type { ReactNode } from "react";

import { pluralize } from "~/i18n/pluralize";

import { useThreadHasPendingDraft } from "../composerDraftStore";
import { SIDEBAR_ROW_LABEL_TEXT_CLASS_NAME } from "../sidebarRowStyles";
import type { SidebarThreadSummary } from "../types";
import { TerminalIcon } from "../lib/icons";
import { cn } from "../lib/utils";
import { ProviderIcon } from "./ProviderIcon";
import { SidebarGlyph } from "./sidebarGlyphs";
import { SidebarDraftGlyph } from "./SidebarStatusTrailingGlyph";
import { Tooltip, TooltipPopup, TooltipTrigger } from "./ui/tooltip";
import { t, useTranslation } from "~/i18n";

export interface SidebarThreadTerminalStatus {
  label: "Terminal input needed" | "Terminal task completed" | "Terminal process running";
  colorClass: string;
  pulse: boolean;
}

const TERMINAL_STATUS_LABEL_KEYS: Record<SidebarThreadTerminalStatus["label"], string> = {
  "Terminal input needed": "workspace:terminalInputNeeded",
  "Terminal task completed": "workspace:terminal_taskCompleted",
  "Terminal process running": "workspace:terminal_processRunning",
};

/**
 * A thread's terminal signal, in the row's leading slot: how many terminals are open, or
 * the one that needs attention. It outranks the row's provider glyph, so a row with a live
 * terminal keeps showing that instead of branding.
 */
function ThreadTerminalGlyph({
  terminalStatus,
  terminalCount,
}: {
  terminalStatus: SidebarThreadTerminalStatus | null;
  terminalCount: number;
}) {
  const { t } = useTranslation();

  const badgeTooltip =
    terminalCount > 1
      ? t("workspace:open3", {
          value0: terminalCount,
          value1: pluralize(terminalCount, "terminal"),
        })
      : terminalStatus
        ? t(TERMINAL_STATUS_LABEL_KEYS[terminalStatus.label])
        : t("workspace:status_terminalOpen");
  const badgeColorClass =
    terminalStatus?.colorClass ?? "text-[var(--color-text-foreground-tertiary)]";

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            aria-label={badgeTooltip}
            className="inline-flex size-3 shrink-0 items-center justify-center"
          >
            {terminalCount > 1 ? (
              <span
                className={cn(
                  "text-ui-2xs font-semibold leading-none tabular-nums",
                  badgeColorClass,
                )}
              >
                {terminalCount}
              </span>
            ) : (
              <TerminalIcon className={cn("size-2.5", badgeColorClass)} />
            )}
          </span>
        }
      />
      <TooltipPopup side="top">{badgeTooltip}</TooltipPopup>
    </Tooltip>
  );
}

export function SidebarThreadRowContent({
  thread,
  terminalEntryPoint,
  terminalStatus,
  terminalCount,
  isActive,
  variant,
  pendingStatusColorClass,
  suffix,
  hideLeadingGlyph = false,
}: {
  thread: SidebarThreadSummary;
  terminalEntryPoint: boolean;
  terminalStatus: SidebarThreadTerminalStatus | null;
  terminalCount: number;
  isActive: boolean;
  variant: "pinned" | "standard";
  pendingStatusColorClass?: string | null | undefined;
  suffix?: ReactNode;
  /**
   * Keeps the leading slot's space but hides its glyph, for a pinned parent whose
   * child-count chip sits on top of it. Rows without a glyph still reserve one, so the
   * chip never covers the title.
   */
  hideLeadingGlyph?: boolean;
}) {
  const hasPendingDraft = useThreadHasPendingDraft(thread.id);

  const provider = thread.session?.provider ?? thread.modelSelection.provider;

  const leadingGlyph = terminalEntryPoint ? (
    <SidebarGlyph icon={TerminalIcon} variant="chrome" />
  ) : terminalCount > 1 || terminalStatus !== null ? (
    <ThreadTerminalGlyph terminalStatus={terminalStatus} terminalCount={terminalCount} />
  ) : (
    <span data-slot="thread-provider-icon" className="inline-flex shrink-0 items-center">
      <ProviderIcon
        provider={provider}
        className="size-3 shrink-0"
        fallback={
          <span className="size-3 shrink-0 rounded-full border border-dashed border-muted-foreground/40" />
        }
      />
    </span>
  );

  return (
    <>
      {hideLeadingGlyph ? (
        <span aria-hidden="true" className="invisible flex shrink-0 items-center">
          {leadingGlyph ?? <span className="size-3" />}
        </span>
      ) : (
        leadingGlyph
      )}
      <div className="flex min-w-0 flex-1 items-center gap-1.5 text-left">
        <span
          className={cn(
            // The title starts at the row's leading slot and takes the width before the meta
            // cluster. Pinned rows size it from its text so the suffix yields width first.
            "min-w-0 truncate-fade text-left text-ui leading-5",
            variant === "pinned" ? "flex-auto" : "flex-1",
            isActive ? "text-foreground" : SIDEBAR_ROW_LABEL_TEXT_CLASS_NAME,
          )}
          data-testid={variant === "pinned" ? `thread-title-${thread.id}` : undefined}
        >
          {thread.title}
        </span>
        {hasPendingDraft ? <SidebarDraftGlyph /> : null}
        {pendingStatusColorClass ? (
          <span
            aria-label={t("workspace:pendingApproval")}
            className={cn("shrink-0 text-ui-xs font-medium", pendingStatusColorClass)}
          >
            {t("workspace:pending")}
          </span>
        ) : null}
        {variant === "pinned" ? suffix : null}
      </div>
      {variant === "pinned" ? null : suffix}
    </>
  );
}
