// FILE: chipDom.ts
// Purpose: Imperative DOM renderers for composer inline-token chips.
// Layer: Web composer / Tiptap node views
// Exports: renderTokenChipDom
//
// These are the exact renderers the Lexical composer used. Keeping them DOM-based
// (rather than mounting React roots) preserves the chip markup, icon helpers and
// focus behaviour while letting Tiptap own the editable document.

import type { ProviderKind } from "@fhra/contracts";
import type { ReactElement } from "react";

import { basenameOfPath } from "~/file-icons";
import { formatComposerMentionToken } from "~/lib/composerMentions";
import { createCentralIconElement } from "~/lib/central-icons";
import { AGENT_ROBOT_ICON_NAME, MessageCircleIcon } from "~/lib/icons";
import { slashCommandIcon } from "~/lib/slashCommandIcons";
import { renderStaticMarkup } from "~/lib/renderStaticMarkup";
import type { ComposerSlashCommand } from "~/composerSlashCommands";
import {
  COMPOSER_EDITOR_INLINE_CHIP_CLASS_NAME,
  COMPOSER_INLINE_AGENT_CHIP_CLASS_NAME,
  COMPOSER_INLINE_AGENT_CHIP_ICON_CLASS_NAME,
  COMPOSER_INLINE_CHIP_INLINE_ICON_CLASS_NAME,
  COMPOSER_INLINE_CHIP_LABEL_CLASS_NAME,
  COMPOSER_INLINE_SKILL_CHIP_ICON_NAME,
  formatComposerBotMentionLabel,
  formatComposerSkillChipLabel,
  formatComposerSlashCommandChipLabel,
  resolveAgentChipColor,
} from "../composerInlineChip";
import { createConnectorIconElement } from "../ConnectorIcon";
import { createMentionChipIconElement, type MentionChipKind } from "../chat/MentionChipIcon";
import { ProviderIcon } from "../ProviderIcon";

function resetInlineChipContainer(container: HTMLElement): void {
  container.textContent = "";
  container.style.setProperty("user-select", "none");
  container.style.setProperty("-webkit-user-select", "none");
}

function renderMentionChipDom(
  container: HTMLElement,
  pathValue: string,
  kind: MentionChipKind,
  provider?: ProviderKind,
): void {
  resetInlineChipContainer(container);

  const icon =
    kind === "connector"
      ? createConnectorIconElement(pathValue, COMPOSER_INLINE_CHIP_INLINE_ICON_CLASS_NAME)
      : kind === "thread"
        ? (() => {
            const host = document.createElement("span");
            host.className = COMPOSER_INLINE_CHIP_INLINE_ICON_CLASS_NAME;
            host.innerHTML = renderStaticMarkup(
              <ProviderIcon
                provider={provider}
                className="size-full"
                fallback={<MessageCircleIcon className="size-full" />}
              />,
            );
            return host;
          })()
        : createMentionChipIconElement(
            pathValue,
            kind,
            COMPOSER_INLINE_CHIP_INLINE_ICON_CLASS_NAME,
          );

  const label = document.createElement("span");
  label.className = COMPOSER_INLINE_CHIP_LABEL_CLASS_NAME;
  label.textContent =
    kind === "thread" || kind === "connector" || kind === "hub-bot"
      ? kind === "hub-bot"
        ? formatComposerBotMentionLabel(pathValue)
        : pathValue
      : basenameOfPath(pathValue);

  container.append(icon, label);
}

function renderSkillChipDom(container: HTMLElement, name: string): void {
  resetInlineChipContainer(container);

  const icon = createCentralIconElement(
    COMPOSER_INLINE_SKILL_CHIP_ICON_NAME,
    COMPOSER_INLINE_CHIP_INLINE_ICON_CLASS_NAME,
  );

  const label = document.createElement("span");
  label.className = COMPOSER_INLINE_CHIP_LABEL_CLASS_NAME;
  label.textContent = formatComposerSkillChipLabel(name);

  if (icon) {
    container.append(icon, label);
  } else {
    container.append(label);
  }
}

const slashCommandIconMarkupCache = new Map<ComposerSlashCommand, string>();

function slashCommandIconMarkup(command: ComposerSlashCommand): string {
  const cached = slashCommandIconMarkupCache.get(command);
  if (cached !== undefined) {
    return cached;
  }
  const Icon = slashCommandIcon(command, MessageCircleIcon);
  const markup: string = renderStaticMarkup(
    <Icon aria-hidden="true" className={COMPOSER_INLINE_CHIP_INLINE_ICON_CLASS_NAME} />,
  );
  slashCommandIconMarkupCache.set(command, markup);
  return markup;
}

function renderSlashCommandChipDom(container: HTMLElement, command: ComposerSlashCommand): void {
  resetInlineChipContainer(container);

  const icon = document.createElement("span");
  icon.ariaHidden = "true";
  icon.innerHTML = slashCommandIconMarkup(command);

  const label = document.createElement("span");
  label.className = COMPOSER_INLINE_CHIP_LABEL_CLASS_NAME;
  label.textContent = formatComposerSlashCommandChipLabel(command);

  container.append(icon, label);
}

function renderAgentMentionChipDom(container: HTMLElement, alias: string, color: string): void {
  resetInlineChipContainer(container);

  const colorStyles = resolveAgentChipColor(color);
  container.style.backgroundColor = colorStyles.bg;
  container.style.color = colorStyles.text;

  const icon = createCentralIconElement(
    AGENT_ROBOT_ICON_NAME,
    COMPOSER_INLINE_AGENT_CHIP_ICON_CLASS_NAME,
  );

  const label = document.createElement("span");
  label.className = COMPOSER_INLINE_CHIP_LABEL_CLASS_NAME;
  label.textContent = `@${alias}`;

  if (icon) {
    container.append(icon, label);
  } else {
    container.append(label);
  }
}

export interface TokenChipAttributes {
  readonly kind: string;
  readonly path: string;
  readonly mentionKind: MentionChipKind;
  readonly provider: ProviderKind | null;
  readonly skillName: string;
  readonly skillPrefix: string;
  readonly command: ComposerSlashCommand | "";
  readonly alias: string;
  readonly color: string;
}

/** Builds the expanded prompt text represented by an inline token. */
export function composerTokenText(attrs: TokenChipAttributes): string {
  switch (attrs.kind) {
    case "mention":
      return formatComposerMentionToken(attrs.path);
    case "skill":
      return `${attrs.skillPrefix || "$"}${attrs.skillName}`;
    case "slash":
      return `/${attrs.command}`;
    case "agent":
      return `@${attrs.alias}`;
    default:
      return "";
  }
}

/** Renders one of the four plain-DOM chip variants into a token's node view. */
export function renderTokenChipDom(container: HTMLElement, attrs: TokenChipAttributes): void {
  switch (attrs.kind) {
    case "mention":
      renderMentionChipDom(container, attrs.path, attrs.mentionKind, attrs.provider ?? undefined);
      break;
    case "skill":
      renderSkillChipDom(container, attrs.skillName);
      break;
    case "slash":
      if (attrs.command) renderSlashCommandChipDom(container, attrs.command);
      break;
    case "agent":
      renderAgentMentionChipDom(container, attrs.alias, attrs.color);
      break;
    default:
      break;
  }
}

export function tokenChipClassName(attrs: TokenChipAttributes): string {
  return attrs.kind === "agent"
    ? COMPOSER_INLINE_AGENT_CHIP_CLASS_NAME
    : COMPOSER_EDITOR_INLINE_CHIP_CLASS_NAME;
}
