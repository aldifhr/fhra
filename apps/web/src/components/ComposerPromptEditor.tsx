// FILE: ComposerPromptEditor.tsx
// Purpose: Controlled, plain-text prompt editor for chat and task composers.
// Layer: Web composer / Tiptap editor
// Exports: ComposerPromptEditor, ComposerPromptEditorHandle, ComposerPromptEditorProps
//
// The public contract is unchanged from the Lexical implementation: `value` is the
// expanded prompt (chips included as their raw token text), `cursor` is a collapsed
// offset in the prompt where every chip counts as one character, and all DOM hooks
// used by the surrounding composer (`data-testid`, one `<p>`, `aria-placeholder`,
// the wrapper as `parentElement`) stay the same.

import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { TextSelection, type Transaction } from "@tiptap/pm/state";
import type { ClipboardEventHandler, Ref } from "react";
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import type { ProviderMentionReference } from "@fhra/contracts";

import {
  clampCollapsedComposerCursor,
  collapseExpandedComposerCursor,
  expandCollapsedComposerCursor,
  isCollapsedCursorAdjacentToInlineToken,
  type ComposerCommandKey,
} from "~/composer-logic";
import type { HubBotMentionSource } from "~/composer-editor-mentions";
import type { TerminalContextDraft } from "~/lib/terminalContext";
import { createComposerThreadMentionSourcesSelector } from "~/storeSelectors";
import { resolveThreadDisplayProvider } from "~/lib/threadDisplayProvider";
import { useStore } from "~/store";
import { cn } from "~/lib/utils";

import { ComposerPredictionGhost } from "./ComposerPredictionGhost";
import {
  COMPOSER_EDITOR_CONTENT_RESET_CLASS_NAME,
  COMPOSER_EDITOR_MIN_HEIGHT_CLASS_NAME,
  COMPOSER_EDITOR_TYPOGRAPHY_CLASS_NAME,
  COMPOSER_PLACEHOLDER_TEXT_CLASS_NAME,
} from "./chat/composerPickerStyles";
import { ComposerToken, isComposerTokenNode } from "./composer-tiptap/ComposerToken";
import {
  buildComposerDoc,
  buildComposerDocJsonContent,
  composerExpandedOffsetFromPos,
  composerOffsetFromPos,
  composerPosFromOffset,
  serializeComposerDoc,
} from "./composer-tiptap/composerDoc";
import { createComposerBehaviorExtension } from "./composer-tiptap/composerBehavior";

const EMPTY_MENTION_REFERENCES: ReadonlyArray<ProviderMentionReference> = [];
const EMPTY_HUB_BOTS: readonly HubBotMentionSource[] = [];

function terminalContextSignature(contexts: ReadonlyArray<TerminalContextDraft>): string {
  return contexts
    .map((context) =>
      [
        context.id,
        context.threadId,
        context.terminalId,
        context.terminalLabel,
        context.lineStart,
        context.lineEnd,
        context.createdAt,
        context.text,
      ].join("\u001f"),
    )
    .join("\u001e");
}

function mentionReferencesSignature(mentions: ReadonlyArray<ProviderMentionReference>): string {
  return mentions.map((mention) => `${mention.name}\u0000${mention.path}`).join("\u0001");
}

function hubBotsSignature(bots: readonly HubBotMentionSource[]): string {
  return bots.map((bot) => `${bot.id}\u0000${bot.label}`).join("\u0001");
}

function clampExpandedCursor(value: string, cursor: number): number {
  if (!Number.isFinite(cursor)) return value.length;
  return Math.max(0, Math.min(value.length, Math.floor(cursor)));
}

interface ComposerSnapshot {
  value: string;
  cursor: number;
  expandedCursor: number;
  selectionCollapsed: boolean;
  terminalContextIds: string[];
}

export interface ComposerPromptEditorHandle {
  blur: () => void;
  focus: () => void;
  focusAt: (cursor: number) => void;
  focusAtEnd: () => void;
  isFocused: () => boolean;
  readSnapshot: () => ComposerSnapshot;
}

export interface ComposerPromptEditorProps {
  value: string;
  cursor: number;
  terminalContexts: ReadonlyArray<TerminalContextDraft>;
  mentionReferences?: ReadonlyArray<ProviderMentionReference> | undefined;
  /**
   * Hub bots for `@Bot` chips: a token matching one of these labels renders as a
   * bot chip (robot icon) instead of a file/folder mention. Only set in Hub
   * coordinator chats, where the roster is known.
   */
  hubBots?: readonly HubBotMentionSource[] | undefined;
  disabled: boolean;
  placeholder: string;
  /**
   * A predicted next message to show instead of the placeholder while the editor is empty:
   * dimmed ghost text followed by a Tab key chip. It never enters the editor document or
   * the draft; the owner decides what Tab does with it.
   */
  prediction?: string | null | undefined;
  ariaLabel?: string | undefined;
  className?: string | undefined;
  /** One-line field for the single-row composer: one line tall, placeholder truncated. */
  singleLine?: boolean | undefined;
  onRemoveTerminalContext: (contextId: string) => void;
  /**
   * Invoked when a sufficiently large text paste should collapse into an attachment
   * card instead of inserting raw text. When omitted, pastes insert as text.
   */
  onCollapsePastedText?: ((text: string) => void) | undefined;
  onChange: (
    nextValue: string,
    nextCursor: number,
    expandedCursor: number,
    cursorAdjacentToMention: boolean,
    terminalContextIds: string[],
  ) => void;
  onCommandKeyDown?: ((key: ComposerCommandKey, event: KeyboardEvent) => boolean) | undefined;
  onPaste: ClipboardEventHandler<HTMLElement>;
}

interface ComposerDisplayProps {
  readonly ariaLabel: string | undefined;
  readonly className: string | undefined;
  readonly singleLine: boolean | undefined;
}

const COMPOSER_EDITOR_BASE_CLASS_NAME = cn(
  "block max-h-[200px] w-full overflow-y-auto whitespace-pre-wrap break-words bg-transparent text-foreground outline-none focus:outline-none",
  COMPOSER_EDITOR_TYPOGRAPHY_CLASS_NAME,
  COMPOSER_EDITOR_MIN_HEIGHT_CLASS_NAME,
  COMPOSER_EDITOR_CONTENT_RESET_CLASS_NAME,
);

function ComposerPromptEditorInner({
  value,
  cursor,
  terminalContexts,
  mentionReferences,
  hubBots,
  disabled,
  placeholder,
  prediction,
  ariaLabel,
  className,
  singleLine,
  onRemoveTerminalContext,
  onCollapsePastedText,
  onChange,
  onCommandKeyDown,
  onPaste,
  editorRef,
}: ComposerPromptEditorProps & { editorRef: Ref<ComposerPromptEditorHandle> }) {
  const mentions = mentionReferences ?? EMPTY_MENTION_REFERENCES;
  const bots = hubBots ?? EMPTY_HUB_BOTS;
  const initialCursor = clampCollapsedComposerCursor(value, cursor);
  const terminalContextsSignature = terminalContextSignature(terminalContexts);
  const mentionsSignature = mentionReferencesSignature(mentions);
  const botsSignature = hubBotsSignature(bots);

  const [initialContent] = useState(() =>
    buildComposerDocJsonContent(value, terminalContexts, mentions, bots),
  );

  const editorInstanceRef = useRef<ReturnType<typeof useEditor>>(null);
  const callbacksRef = useRef({
    onChange,
    onCommandKeyDown,
    onRemoveTerminalContext,
    onCollapsePastedText,
  });
  const isApplyingControlledUpdateRef = useRef(false);
  const displayRef = useRef<ComposerDisplayProps>({ ariaLabel, className, singleLine });
  const snapshotRef = useRef<ComposerSnapshot>({
    value,
    cursor: initialCursor,
    expandedCursor: expandCollapsedComposerCursor(value, initialCursor),
    selectionCollapsed: true,
    terminalContextIds: terminalContexts.map((context) => context.id),
  });
  const terminalContextsSignatureRef = useRef(terminalContextsSignature);
  const mentionsSignatureRef = useRef(mentionsSignature);
  const botsSignatureRef = useRef(botsSignature);
  const initializedSelectionRef = useRef(false);
  const restoreFocusOnEnableRef = useRef(false);
  const previousDisabledRef = useRef(disabled);

  const behaviorRefs = useMemo(
    () => ({
      callbacks: callbacksRef,
      applyingControlledUpdate: isApplyingControlledUpdateRef,
    }),
    [],
  );

  const editorProps = useMemo(
    () => ({
      attributes: () => {
        const display = displayRef.current;
        return {
          "data-testid": "composer-editor",
          dir: "auto",
          "aria-label": display.ariaLabel ?? "",
          class: cn(
            COMPOSER_EDITOR_BASE_CLASS_NAME,
            display.singleLine && "min-h-[1lh]",
            display.className,
          ),
        };
      },
    }),
    [],
  );

  const behaviorExtension = useMemo(
    () => createComposerBehaviorExtension(behaviorRefs),
    [behaviorRefs],
  );
  const extensions = useMemo(
    () => [
      StarterKit.configure({
        blockquote: false,
        bold: false,
        bulletList: false,
        code: false,
        codeBlock: false,
        dropcursor: false,
        gapcursor: false,
        heading: false,
        horizontalRule: false,
        italic: false,
        link: false,
        listItem: false,
        listKeymap: false,
        orderedList: false,
        strike: false,
        trailingNode: false,
        underline: false,
      }),
      ComposerToken,
      behaviorExtension,
    ],
    [behaviorExtension],
  );

  const readSnapshotFromEditor = useCallback((): ComposerSnapshot => {
    const instance = editorInstanceRef.current;
    if (!instance) return snapshotRef.current;
    const docInfo = serializeComposerDoc(instance.state.doc);
    const fallbackCursor = clampCollapsedComposerCursor(docInfo.value, snapshotRef.current.cursor);
    const fallbackExpandedCursor = clampExpandedCursor(
      docInfo.value,
      snapshotRef.current.expandedCursor,
    );
    const selectionCollapsed = instance.state.selection.empty;
    const selectionFrom = instance.state.selection.from;
    return {
      value: docInfo.value,
      cursor: selectionCollapsed
        ? clampCollapsedComposerCursor(
            docInfo.value,
            composerOffsetFromPos(instance.state.doc, selectionFrom),
          )
        : fallbackCursor,
      expandedCursor: selectionCollapsed
        ? clampExpandedCursor(
            docInfo.value,
            composerExpandedOffsetFromPos(instance.state.doc, selectionFrom),
          )
        : fallbackExpandedCursor,
      selectionCollapsed,
      terminalContextIds: docInfo.terminalContextIds,
    };
  }, []);

  const handleTransaction = useCallback(
    ({ transaction }: { transaction: Transaction }) => {
      if (isApplyingControlledUpdateRef.current) return;
      if (transaction.getMeta("composerControlled")) return;
      if (!transaction.docChanged && !transaction.selectionSet) return;

      const nextSnapshot = readSnapshotFromEditor();
      const previous = snapshotRef.current;
      const unchanged =
        previous.value === nextSnapshot.value &&
        previous.cursor === nextSnapshot.cursor &&
        previous.expandedCursor === nextSnapshot.expandedCursor &&
        previous.terminalContextIds.length === nextSnapshot.terminalContextIds.length &&
        previous.terminalContextIds.every(
          (id, index) => id === nextSnapshot.terminalContextIds[index],
        );
      if (unchanged) return;

      snapshotRef.current = nextSnapshot;
      // Keep the historical quirk: adjacency is checked against the expanded value
      // with the collapsed cursor.
      const cursorAdjacentToMention =
        isCollapsedCursorAdjacentToInlineToken(nextSnapshot.value, nextSnapshot.cursor, "left") ||
        isCollapsedCursorAdjacentToInlineToken(nextSnapshot.value, nextSnapshot.cursor, "right");
      callbacksRef.current.onChange(
        nextSnapshot.value,
        nextSnapshot.cursor,
        nextSnapshot.expandedCursor,
        cursorAdjacentToMention,
        nextSnapshot.terminalContextIds,
      );
    },
    [readSnapshotFromEditor],
  );

  const editor = useEditor(
    {
      immediatelyRender: true,
      injectCSS: false,
      editable: true,
      content: initialContent,
      extensions,
      editorProps,
      shouldRerenderOnTransaction: false,
      onTransaction: handleTransaction,
    },
    [],
  );
  useLayoutEffect(() => {
    editorInstanceRef.current = editor;
  }, [editor]);

  // The placeholder belongs to an empty editor, not to an empty `value` prop: while typing,
  // the controlled value can lag one transaction behind the document.
  const editorIsEmpty = useEditorState({
    editor,
    selector: ({ editor: instance }) => instance.isEmpty,
    equalityFn: Object.is,
  });
  const showEmptyDecoration = editorIsEmpty === true;

  const threadMentionSources = useStore(
    useMemo(() => createComposerThreadMentionSourcesSelector(), []),
  );
  const providerByThreadId = useMemo(
    () => new Map(threadMentionSources.map((source) => [source.id as string, source.provider])),
    [threadMentionSources],
  );

  useEffect(() => {
    callbacksRef.current = {
      onChange,
      onCommandKeyDown,
      onRemoveTerminalContext,
      onCollapsePastedText,
    };
  }, [onChange, onCommandKeyDown, onRemoveTerminalContext, onCollapsePastedText]);

  useLayoutEffect(() => {
    displayRef.current = { ariaLabel, className, singleLine };
    if (!editor) return;
    editor.setOptions({ editorProps });
    editor.view.dom.setAttribute("aria-placeholder", prediction || placeholder);
  }, [editor, editorProps, ariaLabel, className, singleLine, prediction, placeholder]);

  useEffect(() => {
    if (!editor) return;
    if (disabled) {
      const root = editor.view.dom;
      restoreFocusOnEnableRef.current = Boolean(
        root && document.hasFocus() && document.activeElement === root,
      );
      editor.setEditable(false, false);
      return;
    }
    editor.setEditable(true, false);
  }, [disabled, editor]);

  // Passive so it runs after the editable effect above: focusing a still-read-only root
  // would be a no-op when the composer is re-enabled.
  useEffect(() => {
    const wasDisabled = previousDisabledRef.current;
    previousDisabledRef.current = disabled;
    if (wasDisabled === disabled || disabled || !editor || !restoreFocusOnEnableRef.current) {
      return;
    }
    restoreFocusOnEnableRef.current = false;
    const root = editor.view.dom;
    if (
      document.hasFocus() &&
      (document.activeElement === document.body || document.activeElement === root)
    ) {
      root.focus();
    }
  }, [disabled, editor]);

  useLayoutEffect(() => {
    if (!editor || initializedSelectionRef.current) return;
    initializedSelectionRef.current = true;
    const tr = editor.state.tr;
    tr.setSelection(
      TextSelection.create(
        editor.state.doc,
        composerPosFromOffset(editor.state.doc, initialCursor),
      ),
    );
    tr.setMeta("composerControlled", true);
    editor.view.dispatch(tr);
  }, [editor, initialCursor]);

  useEffect(() => {
    if (!editor || providerByThreadId.size === 0) return;
    const stale: Array<{ pos: number; provider: string }> = [];
    editor.state.doc.descendants((node, pos) => {
      if (!isComposerTokenNode(node)) return;
      const threadId = node.attrs.threadId;
      if (!threadId) return;
      const provider = providerByThreadId.get(threadId);
      if (provider && provider !== node.attrs.provider) stale.push({ pos, provider });
    });
    if (stale.length === 0) return;
    const tr = editor.state.tr;
    for (const item of stale) {
      const attrs = editor.state.doc.nodeAt(item.pos)?.attrs;
      if (!attrs) continue;
      tr.setNodeMarkup(item.pos, undefined, { ...attrs, provider: item.provider });
    }
    tr.setMeta("composerControlled", true);
    tr.setMeta("addToHistory", false);
    editor.view.dispatch(tr);
  }, [editor, providerByThreadId]);

  useLayoutEffect(() => {
    if (!editor) return;
    const normalizedCursor = clampCollapsedComposerCursor(value, cursor);
    const previous = snapshotRef.current;
    const contextsChanged = terminalContextsSignatureRef.current !== terminalContextsSignature;
    const mentionsChanged = mentionsSignatureRef.current !== mentionsSignature;
    const botsChanged = botsSignatureRef.current !== botsSignature;
    if (
      previous.value === value &&
      previous.cursor === normalizedCursor &&
      !contextsChanged &&
      !mentionsChanged &&
      !botsChanged
    ) {
      return;
    }

    snapshotRef.current = {
      value,
      cursor: normalizedCursor,
      expandedCursor: expandCollapsedComposerCursor(value, normalizedCursor),
      selectionCollapsed: true,
      terminalContextIds: terminalContexts.map((context) => context.id),
    };
    terminalContextsSignatureRef.current = terminalContextsSignature;
    mentionsSignatureRef.current = mentionsSignature;
    botsSignatureRef.current = botsSignature;

    const root = editor.view.dom;
    const isFocused = Boolean(root && document.hasFocus() && document.activeElement === root);
    const shouldRewrite =
      previous.value !== value || contextsChanged || mentionsChanged || botsChanged;
    if (!shouldRewrite && !isFocused) return;

    const tr = editor.state.tr;
    if (shouldRewrite) {
      const nextDoc = buildComposerDoc(
        editor.state.schema,
        value,
        terminalContexts,
        mentions,
        bots,
      );
      tr.replaceWith(0, editor.state.doc.content.size, nextDoc.content);
    }
    if (shouldRewrite || isFocused) {
      tr.setSelection(
        TextSelection.create(tr.doc, composerPosFromOffset(tr.doc, normalizedCursor)),
      );
    }
    tr.setMeta("composerControlled", true);
    tr.setMeta("addToHistory", false);
    isApplyingControlledUpdateRef.current = true;
    editor.view.dispatch(tr);
    queueMicrotask(() => {
      isApplyingControlledUpdateRef.current = false;
    });
  }, [
    cursor,
    editor,
    value,
    mentions,
    mentionsSignature,
    terminalContexts,
    terminalContextsSignature,
    bots,
    botsSignature,
  ]);

  const focusAt = useCallback((nextCursor: number) => {
    const instance = editorInstanceRef.current;
    if (!instance) return;
    const boundedCursor = clampCollapsedComposerCursor(snapshotRef.current.value, nextCursor);
    instance.view.dom.focus();
    const tr = instance.state.tr;
    tr.setSelection(
      TextSelection.create(
        instance.state.doc,
        composerPosFromOffset(instance.state.doc, boundedCursor),
      ),
    );
    tr.setMeta("composerControlled", true);
    instance.view.dispatch(tr);
    snapshotRef.current = {
      value: snapshotRef.current.value,
      cursor: boundedCursor,
      expandedCursor: expandCollapsedComposerCursor(snapshotRef.current.value, boundedCursor),
      selectionCollapsed: true,
      terminalContextIds: snapshotRef.current.terminalContextIds,
    };
    callbacksRef.current.onChange(
      snapshotRef.current.value,
      boundedCursor,
      snapshotRef.current.expandedCursor,
      false,
      snapshotRef.current.terminalContextIds,
    );
  }, []);

  const blurEditor = useCallback(() => {
    editorInstanceRef.current?.view.dom.blur();
  }, []);

  const isEditorFocused = useCallback(() => {
    const root = editorInstanceRef.current?.view.dom;
    return Boolean(
      root &&
      typeof document !== "undefined" &&
      document.hasFocus() &&
      document.activeElement === root,
    );
  }, []);

  const readSnapshot = useCallback(() => {
    const snapshot = readSnapshotFromEditor();
    snapshotRef.current = snapshot;
    return snapshot;
  }, [readSnapshotFromEditor]);

  useImperativeHandle(
    editorRef,
    () => ({
      blur: blurEditor,
      focus: () => focusAt(snapshotRef.current.cursor),
      focusAt,
      focusAtEnd: () => {
        focusAt(
          collapseExpandedComposerCursor(
            snapshotRef.current.value,
            snapshotRef.current.value.length,
          ),
        );
      },
      isFocused: isEditorFocused,
      readSnapshot,
    }),
    [blurEditor, focusAt, isEditorFocused, readSnapshot],
  );

  return (
    <>
      {/* With a prediction, the editor and its ghost text share one grid cell, so the field is
          as tall as whichever is taller: the ghost's rows grow the composer instead of
          spilling over the controls below. */}
      <div className={cn("relative", showEmptyDecoration && prediction && "grid")}>
        <EditorContent
          editor={editor}
          onPaste={onPaste}
          className={cn("relative", showEmptyDecoration && prediction && "col-start-1 row-start-1")}
        >
          {showEmptyDecoration && terminalContexts.length === 0 && !prediction ? (
            <div
              className={cn(
                "pointer-events-none absolute inset-0",
                COMPOSER_PLACEHOLDER_TEXT_CLASS_NAME,
                COMPOSER_EDITOR_TYPOGRAPHY_CLASS_NAME,
                singleLine && "truncate",
              )}
              dir="auto"
              data-testid="composer-placeholder"
            >
              {placeholder}
            </div>
          ) : null}
        </EditorContent>
        {showEmptyDecoration && terminalContexts.length === 0 && prediction ? (
          <ComposerPredictionGhost
            suggestion={prediction}
            layoutKey={singleLine ? "row" : "block"}
            className="col-start-1 row-start-1 self-start"
          />
        ) : null}
      </div>
    </>
  );
}

export const ComposerPromptEditor = forwardRef<
  ComposerPromptEditorHandle,
  ComposerPromptEditorProps
>(function ComposerPromptEditor(
  {
    value,
    cursor,
    terminalContexts,
    mentionReferences,
    hubBots,
    disabled,
    placeholder,
    prediction,
    ariaLabel,
    className,
    singleLine,
    onRemoveTerminalContext,
    onCollapsePastedText,
    onChange,
    onCommandKeyDown,
    onPaste,
  },
  ref,
) {
  return (
    <ComposerPromptEditorInner
      value={value}
      cursor={cursor}
      terminalContexts={terminalContexts}
      mentionReferences={mentionReferences}
      hubBots={hubBots}
      disabled={disabled}
      placeholder={placeholder}
      prediction={prediction}
      ariaLabel={ariaLabel}
      className={className}
      singleLine={singleLine}
      onRemoveTerminalContext={onRemoveTerminalContext}
      onChange={onChange}
      onPaste={onPaste}
      editorRef={ref}
      {...(onCollapsePastedText ? { onCollapsePastedText } : {})}
      {...(onCommandKeyDown ? { onCommandKeyDown } : {})}
    />
  );
});
