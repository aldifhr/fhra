// FILE: composerBehavior.ts
// Purpose: ProseMirror plugin holding the composer's keyboard, paste and live-token rules.
// Layer: Web composer / Tiptap behaviour
// Exports: createComposerBehaviorExtension

import { Extension } from "@tiptap/react";
import type { Node as PMNode, Schema } from "@tiptap/pm/model";
import {
  Plugin,
  PluginKey,
  TextSelection,
  type EditorState,
  type Transaction,
} from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";

import {
  matchComposerLinkToken,
  matchComposerSlashCommandChipToken,
} from "~/composer-editor-mentions";
import { parseBareComposerLink } from "~/lib/linkChips";
import { shouldCollapsePastedText } from "~/lib/composerPastedText";
import type { TerminalContextDraft } from "~/lib/terminalContext";
import type { ComposerCommandKey } from "~/composer-logic";
import { COMPOSER_TOKEN_NODE_NAME, isComposerTokenNode } from "./ComposerToken";
import { composerOffsetFromPos, composerPosFromOffset, textToInlineNodes } from "./composerDoc";

export interface ComposerBehaviorCallbacks {
  onCommandKeyDown: ((key: ComposerCommandKey, event: KeyboardEvent) => boolean) | undefined;
  onRemoveTerminalContext: (contextId: string) => void;
  onCollapsePastedText: ((text: string) => void) | undefined;
}

export interface ComposerBehaviorRefs {
  readonly callbacks: { current: ComposerBehaviorCallbacks };
  readonly applyingControlledUpdate: { current: boolean };
}

interface TokenRange {
  from: number;
  to: number;
  node: PMNode;
}

function nodeType(schema: Schema, name: string) {
  const type = schema.nodes[name];
  if (!type) throw new Error(`Composer editor missing node type: ${name}`);
  return type;
}

function tokensInParagraph(state: EditorState): TokenRange[] {
  const paragraph = state.doc.child(0);
  if (!paragraph) return [];
  const result: TokenRange[] = [];
  let pos = 1;
  paragraph.forEach((child) => {
    if (isComposerTokenNode(child)) result.push({ from: pos, to: pos + 1, node: child });
    pos += child.nodeSize;
  });
  return result;
}

function collapsedCursor(state: EditorState): number | null {
  const selection = state.selection;
  if (!(selection instanceof TextSelection) || !selection.empty) return null;
  return composerOffsetFromPos(state.doc, selection.from);
}

function selectAtOffset(tr: Transaction, offset: number): void {
  tr.setSelection(TextSelection.create(tr.doc, composerPosFromOffset(tr.doc, offset)));
}

function handleKeyDown(
  view: EditorView,
  event: KeyboardEvent,
  refs: ComposerBehaviorRefs,
): boolean {
  if (!view.editable || event.isComposing) return false;
  const { callbacks } = refs;

  // Owner commands run before the editor's own handling, matching the old
  // COMMAND_PRIORITY_HIGH registrations. `event.stopPropagation()` keeps global
  // shortcuts from seeing a key the composer owner consumed.
  const commandKey: ComposerCommandKey | null =
    event.key === "ArrowDown" ||
    event.key === "ArrowUp" ||
    event.key === "ArrowRight" ||
    event.key === "Enter" ||
    event.key === "Tab"
      ? (event.key as ComposerCommandKey)
      : event.key === "/"
        ? "Slash"
        : null;
  if (commandKey) {
    const handled = callbacks.current.onCommandKeyDown?.(commandKey, event) ?? false;
    if (handled) {
      event.preventDefault();
      event.stopPropagation();
      return true;
    }
  }

  const state = view.state;
  const cursor = collapsedCursor(state);
  if (cursor !== null && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
    const tokens = tokensInParagraph(state);
    const target =
      event.key === "ArrowLeft"
        ? tokens.find((token) => token.to === cursor + 1)
        : tokens.find((token) => token.from === cursor);
    if (target) {
      const next = event.key === "ArrowLeft" ? target.from - 1 : target.to;
      const tr = state.tr;
      selectAtOffset(tr, next);
      tr.scrollIntoView();
      view.dispatch(tr);
      return true;
    }
  }

  if (event.key === "Enter") {
    // Plain-text composer: Enter is a line break, never a new block.
    const { from, to } = state.selection;
    const tr = state.tr.replaceWith(from, to, nodeType(state.schema, "hardBreak").create());
    tr.scrollIntoView();
    view.dispatch(tr);
    return true;
  }

  if (cursor !== null && (event.key === "Backspace" || event.key === "Delete")) {
    const tokens = tokensInParagraph(state);
    const target =
      event.key === "Backspace"
        ? tokens.find((token) => token.to === cursor + 1)
        : tokens.find((token) => token.from === cursor);
    if (target) {
      const kind = target.node.attrs.kind as string;
      if (kind === "terminal-context") {
        const context = target.node.attrs.context as TerminalContextDraft | null;
        if (context) callbacks.current.onRemoveTerminalContext(context.id);
      }
      const tr = state.tr.delete(target.from, target.to);
      // A terminal context is owned by the draft: keep the caret where it was.
      // Other chips put the caret where the chip started, like the Lexical plugin.
      selectAtOffset(tr, kind === "terminal-context" ? cursor : target.from - 1);
      tr.scrollIntoView();
      view.dispatch(tr);
      return true;
    }
  }

  return false;
}

function handlePaste(view: EditorView, event: ClipboardEvent, refs: ComposerBehaviorRefs): boolean {
  if (!view.editable) return false;
  const clipboard = event.clipboardData;
  // Image/file pastes belong to the composer dropzone; let the event bubble.
  if (!clipboard || clipboard.files.length > 0) return false;
  const text = clipboard.getData("text/plain");
  if (!text) return false;

  const selection = view.state.selection;
  if (!(selection instanceof TextSelection)) return false;
  const from = selection.from;
  const to = selection.to;

  // A bare URL on its own pastes straight to a link chip, like the sent-message
  // bubble. Mixed/prose pastes fall through to plain text + the live chip transform.
  const url = parseBareComposerLink(text);
  if (url) {
    event.preventDefault();
    const node = nodeType(view.state.schema, COMPOSER_TOKEN_NODE_NAME).create({
      kind: "link",
      url,
    });
    view.dispatch(view.state.tr.replaceWith(from, to, node));
    return true;
  }

  if (shouldCollapsePastedText(text) && refs.callbacks.current.onCollapsePastedText) {
    event.preventDefault();
    refs.callbacks.current.onCollapsePastedText(text);
    return true;
  }

  // Plain-text composer: newlines are hard breaks, not blocks.
  event.preventDefault();
  const nodes = textToInlineNodes(view.state.schema, text);
  const tr = view.state.tr.replaceWith(from, to, nodes);
  tr.scrollIntoView();
  view.dispatch(tr);
  return true;
}

/**
 * Chips that become valid as the user types (`/goal `, a URL followed by a space)
 * are rewritten in an appended transaction, the ProseMirror equivalent of the
 * Lexical node transforms. Only text nodes are scanned; token atoms are skipped.
 */
function appendTokenTransform(
  transactions: readonly Transaction[],
  newState: EditorState,
  refs: ComposerBehaviorRefs,
): Transaction | null {
  if (!transactions.some((tr) => tr.docChanged)) return null;
  if (refs.applyingControlledUpdate.current) return null;
  if (transactions.some((tr) => tr.getMeta("composerControlled"))) return null;

  const schema = newState.schema;
  // Defensive: a drop or an external transaction could leave several blocks.
  if (newState.doc.childCount !== 1) {
    const nodes: PMNode[] = [];
    newState.doc.forEach((block, index) => {
      if (index > 0) nodes.push(nodeType(schema, "hardBreak").create());
      block.forEach((child) => nodes.push(child));
    });
    return newState.tr.replaceWith(
      0,
      newState.doc.content.size,
      nodeType(schema, "paragraph").create(null, nodes),
    );
  }

  const paragraph = newState.doc.child(0);
  if (!paragraph) return null;
  let pos = 1;
  for (const child of paragraph.content.content) {
    if (child.isText) {
      const text = child.text ?? "";
      const slash = matchComposerSlashCommandChipToken(text);
      const link = matchComposerLinkToken(text, { includeTrailingTokenAtEnd: false });
      const match =
        slash && link
          ? slash.start <= link.start
            ? { kind: "slash" as const, value: slash }
            : { kind: "link" as const, value: link }
          : slash
            ? { kind: "slash" as const, value: slash }
            : link
              ? { kind: "link" as const, value: link }
              : null;
      if (match) {
        const attrs =
          match.kind === "slash"
            ? { kind: "slash", command: match.value.command }
            : { kind: "link", url: match.value.url };
        return newState.tr.replaceWith(
          pos + match.value.start,
          pos + match.value.end,
          nodeType(schema, COMPOSER_TOKEN_NODE_NAME).create(attrs),
        );
      }
    }
    pos += child.nodeSize;
  }
  return null;
}

export function createComposerBehaviorExtension(refs: ComposerBehaviorRefs): Extension {
  return Extension.create({
    name: "composerBehavior",

    addProseMirrorPlugins() {
      return [
        new Plugin({
          key: new PluginKey("composerBehavior"),
          props: {
            handleKeyDown: (view, event) => handleKeyDown(view, event, refs),
            handleDOMEvents: {
              paste: (view, event) => handlePaste(view, event, refs),
            },
          },
          appendTransaction: (transactions, _oldState, newState) =>
            appendTokenTransform(transactions, newState, refs),
        }),
      ];
    },
  });
}
