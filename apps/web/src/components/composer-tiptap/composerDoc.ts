// FILE: composerDoc.ts
// Purpose: Bridge between a composer prompt string and a single-paragraph Tiptap document.
// Layer: Web composer / Tiptap document model
// Exports: buildComposerDoc, buildComposerDocJsonContent, serializeComposerDoc,
//          composerPosFromOffset, composerOffsetFromPos, textToInlineNodes

import type { JSONContent } from "@tiptap/react";
import type { Node as PMNode, Schema } from "@tiptap/pm/model";
import type { ProviderMentionReference, ProviderKind } from "@fhra/contracts";

import {
  INLINE_TERMINAL_CONTEXT_PLACEHOLDER,
  type TerminalContextDraft,
} from "~/lib/terminalContext";
import {
  splitPromptIntoComposerSegments,
  type HubBotMentionSource,
} from "~/composer-editor-mentions";
import { useStore } from "~/store";
import { resolveThreadDisplayProvider } from "~/lib/threadDisplayProvider";
import {
  COMPOSER_TOKEN_NODE_NAME,
  composerTokenNodeText,
  type ComposerTokenAttrs,
} from "./ComposerToken";

type ComposerDocSegment =
  | { type: "text"; text: string }
  | { type: "hardBreak" }
  | { type: "token"; attrs: Partial<ComposerTokenAttrs> };

function nodeType(schema: Schema, name: string) {
  const type = schema.nodes[name];
  if (!type) throw new Error(`Composer editor missing node type: ${name}`);
  return type;
}

function appendTextWithBreaks(text: string, segments: ComposerDocSegment[]): void {
  const lines = text.split("\n");
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? "";
    if (line.length > 0) segments.push({ type: "text", text: line });
    if (index < lines.length - 1) segments.push({ type: "hardBreak" });
  }
}

/** Splits a prompt into document segments (plain text, line breaks, chips). */
function collectComposerDocSegments(
  prompt: string,
  terminalContexts: ReadonlyArray<TerminalContextDraft>,
  mentionReferences: ReadonlyArray<ProviderMentionReference> = [],
  hubBots: readonly HubBotMentionSource[] = [],
): ComposerDocSegment[] {
  const segments: ComposerDocSegment[] = [];
  if (!prompt) return segments;

  for (const segment of splitPromptIntoComposerSegments(
    prompt,
    terminalContexts,
    mentionReferences,
    hubBots,
  )) {
    if (segment.type === "mention") {
      const thread = segment.threadId
        ? useStore.getState().sidebarThreadSummaryById[segment.threadId]
        : undefined;
      const provider: ProviderKind | undefined = thread
        ? resolveThreadDisplayProvider(thread)
        : undefined;
      segments.push({
        type: "token",
        attrs: {
          kind: "mention",
          path: segment.path,
          mentionKind: segment.kind ?? "path",
          ...(provider ? { provider } : {}),
          ...(segment.threadId ? { threadId: segment.threadId } : {}),
        },
      });
      continue;
    }
    if (segment.type === "skill") {
      segments.push({
        type: "token",
        attrs: {
          kind: "skill",
          skillName: segment.name,
          skillPrefix: segment.prefix ?? "$",
        },
      });
      continue;
    }
    if (segment.type === "slash-command") {
      segments.push({ type: "token", attrs: { kind: "slash", command: segment.command } });
      continue;
    }
    if (segment.type === "terminal-context") {
      if (segment.context) {
        segments.push({
          type: "token",
          attrs: { kind: "terminal-context", context: segment.context },
        });
      } else {
        segments.push({ type: "text", text: INLINE_TERMINAL_CONTEXT_PLACEHOLDER });
      }
      continue;
    }
    if (segment.type === "hub-bot-mention") {
      segments.push({
        type: "token",
        attrs: { kind: "mention", path: segment.label, mentionKind: "hub-bot" },
      });
      continue;
    }
    if (segment.type === "agent-mention") {
      segments.push({
        type: "token",
        attrs: { kind: "agent", alias: segment.alias, color: segment.color },
      });
      continue;
    }
    if (segment.type === "link") {
      segments.push({ type: "token", attrs: { kind: "link", url: segment.url } });
      continue;
    }
    appendTextWithBreaks(segment.text, segments);
  }

  return segments;
}

function segmentToNode(schema: Schema, segment: ComposerDocSegment): PMNode {
  if (segment.type === "text") return schema.text(segment.text);
  if (segment.type === "hardBreak") return nodeType(schema, "hardBreak").create();
  return nodeType(schema, COMPOSER_TOKEN_NODE_NAME).create(segment.attrs);
}

export function buildComposerInlineNodes(
  schema: Schema,
  prompt: string,
  terminalContexts: ReadonlyArray<TerminalContextDraft>,
  mentionReferences: ReadonlyArray<ProviderMentionReference> = [],
  hubBots: readonly HubBotMentionSource[] = [],
): PMNode[] {
  return collectComposerDocSegments(prompt, terminalContexts, mentionReferences, hubBots).map(
    (segment) => segmentToNode(schema, segment),
  );
}

export function buildComposerDoc(
  schema: Schema,
  prompt: string,
  terminalContexts: ReadonlyArray<TerminalContextDraft>,
  mentionReferences: ReadonlyArray<ProviderMentionReference> = [],
  hubBots: readonly HubBotMentionSource[] = [],
): PMNode {
  return nodeType(schema, "doc").create(null, [
    nodeType(schema, "paragraph").create(
      null,
      buildComposerInlineNodes(schema, prompt, terminalContexts, mentionReferences, hubBots),
    ),
  ]);
}

function segmentToJson(segment: ComposerDocSegment): JSONContent {
  if (segment.type === "text") return { type: "text", text: segment.text };
  if (segment.type === "hardBreak") return { type: "hardBreak" };
  return { type: COMPOSER_TOKEN_NODE_NAME, attrs: segment.attrs };
}

/** Initial editor content, built without a schema (the editor does not exist yet). */
export function buildComposerDocJsonContent(
  prompt: string,
  terminalContexts: ReadonlyArray<TerminalContextDraft>,
  mentionReferences: ReadonlyArray<ProviderMentionReference> = [],
  hubBots: readonly HubBotMentionSource[] = [],
): JSONContent {
  return {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: collectComposerDocSegments(
          prompt,
          terminalContexts,
          mentionReferences,
          hubBots,
        ).map(segmentToJson),
      },
    ],
  };
}

export interface ComposerDocSnapshot {
  value: string;
  terminalContextIds: string[];
  /** Collapsed length: every character, line break and chip counts as one unit. */
  length: number;
}

function serializeParagraph(paragraph: PMNode, snapshot: ComposerDocSnapshot): void {
  paragraph.forEach((child) => {
    if (child.isText) {
      snapshot.value += child.text ?? "";
      snapshot.length += child.nodeSize;
      return;
    }
    if (child.type.name === "hardBreak") {
      snapshot.value += "\n";
      snapshot.length += 1;
      return;
    }
    if (child.type.name === COMPOSER_TOKEN_NODE_NAME) {
      if (child.attrs.kind === "terminal-context") {
        const context = child.attrs.context as TerminalContextDraft | null;
        if (context) snapshot.terminalContextIds.push(context.id);
      }
      // Expanded prompt text comes from the token's attrs: an inline atom stores no text.
      snapshot.value += composerTokenNodeText(child as never);
      snapshot.length += 1;
      return;
    }
    snapshot.value += child.textContent;
    snapshot.length += child.nodeSize;
  });
}

export function serializeComposerDoc(doc: PMNode): ComposerDocSnapshot {
  const snapshot: ComposerDocSnapshot = { value: "", terminalContextIds: [], length: 0 };
  for (let index = 0; index < doc.childCount; index += 1) {
    if (index > 0) {
      snapshot.value += "\n";
      snapshot.length += 1;
    }
    serializeParagraph(doc.child(index), snapshot);
  }
  return snapshot;
}

/** Document alias for the serializer, keeping call sites short. */
export function readComposerDoc(doc: PMNode): ComposerDocSnapshot {
  return serializeComposerDoc(doc);
}

/** Document position of a collapsed cursor offset (the paragraph opens at position 1). */
export function composerPosFromOffset(doc: PMNode, offset: number): number {
  const size = doc.child(0)?.content.size ?? 0;
  return 1 + Math.max(0, Math.min(size, Math.floor(offset)));
}

export function composerOffsetFromPos(doc: PMNode, pos: number): number {
  const size = doc.child(0)?.content.size ?? 0;
  return Math.max(0, Math.min(size, Math.floor(pos) - 1));
}

/**
 * Expanded cursor offset for a document position. Chips are one collapsed unit but
 * contribute their raw token text length, so this walks children instead of using
 * the collapsed `pos - 1` mapping.
 */
export function composerExpandedOffsetFromPos(doc: PMNode, pos: number): number {
  const paragraph = doc.child(0);
  if (!paragraph) return 0;
  let expanded = 0;
  let childPos = 1;
  for (const child of paragraph.content.content) {
    const childEnd = childPos + child.nodeSize;
    const tokenText =
      child.type.name === COMPOSER_TOKEN_NODE_NAME
        ? composerTokenNodeText(child as never)
        : child.type.name === "hardBreak"
          ? "\n"
          : child.textContent;
    if (pos <= childPos) return expanded;
    if (pos < childEnd) return expanded + Math.min(pos - childPos, tokenText.length);
    expanded += tokenText.length;
    childPos = childEnd;
  }
  return expanded;
}

/** Converts plain pasted text into inline nodes, turning `\n` into hard breaks. */
export function textToInlineNodes(schema: Schema, text: string): PMNode[] {
  const segments: ComposerDocSegment[] = [];
  appendTextWithBreaks(text, segments);
  return segments.map((segment) => segmentToNode(schema, segment));
}
