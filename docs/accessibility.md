# Accessibility in the workspace

Fhra's interface is keyboard-first and screen-reader-conscious. These are the rules the
transcript follows; when you add a surface, match them rather than inventing a local variant.

## The conversation is a named region

The transcript's scroll container is the region (`role="region"`, labelled "Conversation")
and it accepts programmatic focus. The virtualized list owns that container, so the props
live in `CHAT_TRANSCRIPT_REGION_PROPS` in
[chatTranscriptTarget.ts](../apps/web/src/lib/chatTranscriptTarget.ts) and
[MessagesTimeline.tsx](../apps/web/src/components/chat/MessagesTimeline.tsx) applies them.
Do not wrap the transcript in a second landmark: one region per transcript.

## Skip to conversation

`SkipToTranscriptLink` is the shell's first tab stop, so a keyboard user can step past the
rail and the sidebar. It is rendered by the chat route (`_chat.tsx`) inside `ChatShell`,
before any other child.

- It is a `<button>`, not a `#hash` link: split panes mount two transcripts (a shared
  element id would be invalid HTML), and the router owns the address bar.
- It appears only while a transcript can take focus, so it is never a control that does
  nothing. The transcript registers itself in `chatTranscriptTarget.ts`; the control reads
  that registry through `useSyncExternalStore`.
- `ChatTranscriptPane` registers the list's scroll container, because the list exposes its
  scroll methods rather than the DOM node. A pane that unmounts after another has taken
  over cannot unregister the newer one.

## Response announcements

`ChatTranscriptAnnouncement` is one polite live region that speaks response lifecycle, not
response text:

- "Assistant is responding." when an answer starts streaming.
- "Assistant response ready." when that answer stops streaming.

The text is never announced: the rows stay readable, and streaming a token into a live
region would speak every fragment of every answer.

- Only transitions are announced. Opening a thread, or switching to another one, is the
  baseline, and an answer that arrives already complete is history (a loaded conversation,
  an import, a notice) — an old conversation never replays its answers.
- Every announcement needs its own transition, so the same sentence is never set twice in
  a row and the live region speaks each one.

The decision lives in
[chatTranscriptAnnouncements.logic.ts](../apps/web/src/components/chat/chatTranscriptAnnouncements.logic.ts)
and is covered by `chatTranscriptAnnouncements.logic.test.ts` (rules) and
`ChatTranscriptAnnouncement.browser.tsx` (live region).

## Board announcements

The task board and each whiteboard own one polite live region of their own, beside
their canvas rather than in the transcript:

- `KanbanProjectBoardView` speaks each card move it performs: a draft reordered in
  the draft column, and a draft that was sent to In progress. A pointer user sees the
  card jump; a keyboard or screen-reader user hears which card moved.
- `WhiteboardBoardView` speaks where a sticky note landed. Its wording carries the
  coordinates, because the same sentence twice would not announce the second move.
- Both boards are usable without a pointer. A board card is picked up and dropped with
  Space and moved with the arrow keys (dnd-kit's keyboard sensor); a focused sticky
  note moves with Alt+Arrow, and Enter selects it. Keys typed into a note's own fields
  edit text, never the board.

## The command palette

`CommandPalette` (⌘⇧P, Ctrl+Shift+P elsewhere) is one dialog for commands, surfaces,
Settings rows, notes, and boards. It reuses the ⌘P palette's primitives, so arrow
keys, Enter, and Escape behave the same way, and closing it returns focus to where it
started. Its entries come from `commandPalette.logic.ts`, which holds no React:
grouping and ranking are unit-tested there.

## Checks

```sh
cd apps/web
bun run test -- src/lib/chatTranscriptTarget.test.ts \
  src/components/chat/chatTranscriptAnnouncements.logic.test.ts \
  src/components/commandPalette.logic.test.ts
bun run test:browser -- src/components/chat/SkipToTranscriptLink.browser.tsx \
  src/components/chat/ChatTranscriptAnnouncement.browser.tsx \
  src/components/chat/MessagesTimeline.scrollTarget.browser.tsx
```

Browser tests launch Chromium through Playwright, so they need to run outside the command
sandbox on this Mac.

## When you change a surface

- Add a live region only for state a sighted user sees change, and one per surface:
  `role="status"` with `aria-live="polite"`. Never stream text into it.
- Use the `text-ui` tokens from [index.css](../apps/web/src/index.css) for any new copy and
  put its wording in `packages/shared/src/locales/en/`.
- Keep `focus-visible` styling on every control you add; do not remove a focus ring to make
  a control look quieter.
