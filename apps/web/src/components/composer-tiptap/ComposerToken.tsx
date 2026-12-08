// FILE: ComposerToken.tsx
// Purpose: Tiptap inline atom node for composer chips (mention, skill, slash command,
// agent, link, terminal context).
// Layer: Web composer / Tiptap node
// Exports: ComposerToken, isComposerTokenNode, composerTokenText, type ComposerTokenAttrs
//
// One node type for every chip keeps offset math trivial: every token is exactly one
// collapsed cursor unit, so a document position maps to `pos - 1` in collapsed space.

import {
  mergeAttributes,
  Node,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type NodeViewRenderer,
  type ReactNodeViewProps,
} from "@tiptap/react";

import type { ProviderKind } from "@fhra/contracts";

import { COMPOSER_INLINE_DECORATOR_HOST_CLASS_NAME } from "../composerInlineChip";
import { InlineLinkChip } from "../InlineLinkChip";
import { ComposerPendingTerminalContextChip } from "../chat/ComposerPendingTerminalContexts";
import type { MentionChipKind } from "../chat/MentionChipIcon";
import {
  INLINE_TERMINAL_CONTEXT_PLACEHOLDER,
  type TerminalContextDraft,
} from "~/lib/terminalContext";
import type { ComposerSlashCommand } from "~/composerSlashCommands";
import { composerTokenText, renderTokenChipDom, tokenChipClassName } from "./chipDom";

export type ComposerTokenKind =
  | "mention"
  | "skill"
  | "slash"
  | "agent"
  | "link"
  | "terminal-context";

export interface ComposerTokenAttrs {
  kind: ComposerTokenKind;
  path: string;
  mentionKind: MentionChipKind;
  provider: ProviderKind | null;
  threadId: string | null;
  skillName: string;
  skillPrefix: string;
  command: ComposerSlashCommand | null;
  alias: string;
  color: string;
  url: string;
  context: TerminalContextDraft | null;
}

export const COMPOSER_TOKEN_NODE_NAME = "composerToken";

export function isComposerTokenNode(
  candidate: unknown,
): candidate is { type: { name: string }; attrs: ComposerTokenAttrs; nodeSize: number } {
  return (
    typeof candidate === "object" &&
    candidate !== null &&
    (candidate as { type?: { name?: string } }).type?.name === COMPOSER_TOKEN_NODE_NAME
  );
}

/** Expanded prompt text for one token node (atoms carry no text of their own). */
export function composerTokenNodeText(node: { attrs: Record<string, unknown> }): string {
  const kind = node.attrs.kind as ComposerTokenKind;
  if (kind === "link") return String(node.attrs.url ?? "");
  if (kind === "terminal-context") return INLINE_TERMINAL_CONTEXT_PLACEHOLDER;
  return composerTokenText({
    kind,
    path: String(node.attrs.path ?? ""),
    mentionKind: (node.attrs.mentionKind as MentionChipKind) ?? "path",
    provider: (node.attrs.provider as ProviderKind | null) ?? null,
    skillName: String(node.attrs.skillName ?? ""),
    skillPrefix: String(node.attrs.skillPrefix ?? "$"),
    command: (node.attrs.command as ComposerSlashCommand | null) ?? "",
    alias: String(node.attrs.alias ?? ""),
    color: String(node.attrs.color ?? ""),
  });
}

function LinkTokenView({ node }: ReactNodeViewProps) {
  return (
    <NodeViewWrapper as="span" className={COMPOSER_INLINE_DECORATOR_HOST_CLASS_NAME}>
      <InlineLinkChip url={String(node.attrs.url ?? "")} />
    </NodeViewWrapper>
  );
}

function TerminalContextTokenView({ node }: ReactNodeViewProps) {
  const context = node.attrs.context as TerminalContextDraft | null;
  return (
    <NodeViewWrapper as="span" className={COMPOSER_INLINE_DECORATOR_HOST_CLASS_NAME}>
      {context ? <ComposerPendingTerminalContextChip context={context} /> : null}
    </NodeViewWrapper>
  );
}

const linkNodeView = ReactNodeViewRenderer(LinkTokenView, {
  as: "span",
  className: COMPOSER_INLINE_DECORATOR_HOST_CLASS_NAME,
});
const terminalContextNodeView = ReactNodeViewRenderer(TerminalContextTokenView, {
  as: "span",
  className: COMPOSER_INLINE_DECORATOR_HOST_CLASS_NAME,
});

// Chip DOM is rendered imperatively (same helpers as the Lexical nodes) so the markup,
// icon helpers and class list stay identical; only links and terminal contexts need React
// for their context menu and tooltip.
function createImperativeTokenNodeView(node: {
  attrs: Record<string, unknown>;
  type: { name: string };
}) {
  const dom = document.createElement("span");
  dom.className = tokenChipClassName(node.attrs as never);
  dom.contentEditable = "false";
  dom.setAttribute("spellcheck", "false");
  renderTokenChipDom(dom, node.attrs as never);

  return {
    dom,
    update(updatedNode: typeof node) {
      if (updatedNode.type.name !== COMPOSER_TOKEN_NODE_NAME) return false;
      dom.className = tokenChipClassName(updatedNode.attrs as never);
      dom.contentEditable = "false";
      renderTokenChipDom(dom, updatedNode.attrs as never);
      return true;
    },
    ignoreMutation: () => true,
    stopEvent: () => false,
  };
}

const composerTokenNodeView: NodeViewRenderer = (props) => {
  const kind = props.node.attrs.kind as ComposerTokenKind;
  if (kind === "link") return linkNodeView(props);
  if (kind === "terminal-context") return terminalContextNodeView(props);
  return createImperativeTokenNodeView(
    props.node as unknown as { attrs: Record<string, unknown>; type: { name: string } },
  ) as never;
};

export const ComposerToken = Node.create({
  name: COMPOSER_TOKEN_NODE_NAME,
  group: "inline",
  inline: true,
  atom: true,
  selectable: false,
  draggable: false,

  addAttributes() {
    return {
      kind: { default: "mention" },
      path: { default: "" },
      mentionKind: { default: "path" },
      provider: { default: null },
      threadId: { default: null },
      skillName: { default: "" },
      skillPrefix: { default: "$" },
      command: { default: null },
      alias: { default: "" },
      color: { default: "" },
      url: { default: "" },
      context: { default: null },
    };
  },

  parseHTML() {
    return [{ tag: "span[data-composer-token]" }];
  },

  renderHTML({ node, HTMLAttributes }) {
    return [
      "span",
      mergeAttributes(HTMLAttributes, {
        "data-composer-token": String(node.attrs.kind ?? ""),
        contenteditable: "false",
      }),
      composerTokenNodeText(node),
    ];
  },

  addNodeView() {
    return composerTokenNodeView;
  },
});
