# Decisions: rencana implementasi

Status: fase 1, 2, dan progres kapsul async + indikator antrean request sudah
diimplementasi (lihat §10). Fase 3 penuh (strip chips + Jump untuk kartu async,
yang butuh draft state terangkat) belum dikerjakan. Perubahan ini menyentuh UI
dan sudah diotorisasi lewat permintaan "lanjut" dan "gas" setelah plan ini
ditinjau (AGENTS.md).

**TL;DR:** Fondasi Decisions sudah ada di Fhra (tombol jawaban, paging
‹1/3›, badge Recommended, shortcut digit, draft tersimpan). Yang belum ada
dan jadi inti rencana ini: (1) Enter kirim semua jawaban sekaligus, termasuk
lompat ke pertanyaan yang belum dijawab dan ⌘Enter untuk kirim sebagian;
(2) picks tampil sebagai chips di atas composer. Paste screenshot per
pertanyaan ditunda dengan alasan teknis tertulis di bawah.

## 1. Acuan perilaku Threadbear

Threadbear mendefinisikan soal-soal agen (satu kartu, satu soal aktif,
paging ‹1 of 3›):

- Klik tombol jawaban → pindah ke soal berikutnya yang belum punya jawaban.
- Return di kotak jawaban → soal berikutnya yang belum dijawab; bila semua
  sudah punya jawaban, kirim semuanya sebagai satu pesan, dengan teks
  message box yang sudah diketik di akhir.
- Return di message box kosong → sama, memakai picks yang ada.
- ⌘Return → kirim dengan sebagian soal belum dijawab.
- Card yang ter-scroll keluar dari view digantikan slim sticky bar di atas
  message box dengan tombol Jump ↓; picks tampil sebagai chips di atas box.
- "Something else" membuka kotak jawaban sendiri per soal; screenshot bisa
  di-paste/drop ke kotak itu dan masuk sebagai chip di posisi kursor.

## 2. Kondisi Fhra sekarang (terverifikasi di kode)

| Perilaku                                            | Lokasi                                                                                                                                           | Catatan                                                                                                             |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| Satu request aktif ditampilkan; request lain antre  | `ComposerPendingUserInputPanel.tsx:30` (`pendingUserInputs[0]`), render `ChatView.tsx:6588-6605`                                                 | Tidak ada indikator "1 of 2 requests"                                                                               |
| Paging ‹1 of 3› + Prev/Next                         | `UserInputQuestionForm.tsx:151-180`                                                                                                              | Sudah sesuai                                                                                                        |
| Tombol jawaban + badge Recommended + deskripsi opsi | `UserInputQuestionForm.tsx:187-223`, `ComposerChoiceRow`                                                                                         | Deskripsi opsi sudah dirender (stacked), bukan tooltip                                                              |
| Shortcut digit 1–9                                  | `UserInputQuestionForm.tsx:92-123`                                                                                                               | Lebih dari Threadbear                                                                                               |
| Auto-advance 200 ms setelah pilih                   | `UserInputQuestionForm.tsx:72-84` (hanya permukaan composer)                                                                                     | Kartu async `autoAdvance=false`                                                                                     |
| Enter di composer                                   | `useChatComposerCommands.ts:626-640` → `onSend` → cabang pending `useChatTurnSubmission.ts:347-381` → `advanceActivePendingUserInput(overrides)` | Submit hanya bila pertanyaan aktif adalah yang terakhir                                                             |
| ⌘Enter saat pending                                 | `useChatComposerCommands.ts:631-639`                                                                                                             | Hanya membalik followUpBehavior; cabang pending mengabaikannya — tidak ada kirim sebagian                           |
| Jawaban lengkap wajib                               | `pendingUserInput.ts:124-147` (`buildPendingUserInputAnswers` → `null` bila ada kosong)                                                          | Kirim sebagian sudah didukung plumbing: `omitNullPendingUserInputAnswers` (`useChatPendingInteractions.ts:298-300`) |
| Draft per pertanyaan persisten                      | `pendingUserInput.ts`, `usePendingUserInputDrafts.ts`                                                                                            | Jawaban kustom per soal tersimpan                                                                                   |
| Footer: tombol Next/Submit                          | `ChatComposerFooter.tsx:246-300`, disabled via `isLastQuestion`                                                                                  | "Submit answers" hanya muncul di soal terakhir                                                                      |
| Hint footer kartu                                   | `UserInputQuestionForm.tsx:237-242`                                                                                                              | "↵ submit" hanya di soal terakhir                                                                                   |
| Kartu async (transcript)                            | `AsyncUserInputCard.tsx`                                                                                                                         | State lokal; kapsul hanya tampilkan jumlah soal; submit butuh semua terjawab (`:192-199`)                           |
| Gambar saat pending                                 | `ChatView.tsx:4398-4444`                                                                                                                         | Paste/drop gambar ditolak dengan toast `attachImagesAfterAnsweringPlanQuestions`                                    |
| Kontrak jawaban                                     | `orchestration.ts:570`                                                                                                                           | `ProviderUserInputAnswers` = record string \| string[]; tidak ada tempat untuk lampiran                             |

## 3. Gap dan keputusan desain

| #   | Gap                                                                                                                                                       | Keputusan                                                                                                                                                                                                                                                                                                              |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| G1  | Enter di soal 1 dari 3 hanya maju ke soal 2, walau ketiganya sudah terjawab. Submit hanya terjadi di soal terakhir.                                       | Enter berniat submit: lengkap → kirim semua; belum lengkap → lompat ke soal pertama yang belum dijawab.                                                                                                                                                                                                                |
| G2  | Tidak ada kirim sebagian (⌘Enter). User harus menjawab semua atau Cancel (kosong).                                                                        | ⌘/Ctrl+Enter kirim yang sudah terjawab saja. Adapter provider menerima record parsial: Claude `remapAnswersToClaudeQuestionText` melewati kunci yang ada; risk tercatat di risiko.                                                                                                                                     |
| G3  | Picks di soal lain tidak terlihat saat user berada di soal aktif (kartu sinkron maupun async ter-collapse).                                               | Chips picks di atas editor composer, klik = lompat ke soal itu.                                                                                                                                                                                                                                                        |
| G4  | Auto-advance setelah klik opsi saat ini submit diam-diam bila soal itu terakhir (termasuk single-question). Ini berbeda dari Threadbear ("Return sends"). | **Keputusan diperlukan.** Rekomendasi: auto-advance tidak pernah submit (klik = navigasi saja), submit hanya lewat Enter/tombol Submit yang selalu terlihat. Single-question kehilangan one-click-submit — perubahan perilaku yang terlihat, perlu persetujuan. Alternatif: pertahankan hanya untuk request satu soal. |
| G5  | Paste screenshot per soal tidak mungkin mengikuti jawaban.                                                                                                | **Ditiunda.** Opsi A (follow-up send) memecah jadi dua turn dan mengandalkan urutan; risiko tinggi. Opsi B (kontrak baru) tidak didukung protokol provider. Pertahankan blokir saat ini; catat sebagai pekerjaan terpisah bila dibutuhkan.                                                                             |
| G6  | Beberapa request antre tidak terindikasi.                                                                                                                 | Fase 2 opsional: label "1 of 2 requests" di header kartu.                                                                                                                                                                                                                                                              |

## 4. Perubahan per file

### 4.1 Logika murni — `apps/web/src/pendingUserInput.ts`

Tambahkan tanpa mengubah signature yang ada:

- `buildPartialPendingUserInputAnswers(questions, drafts)` → `{ answers, missingQuestionIds }`: entri hanya untuk soal yang punya jawaban via `resolvePendingUserInputAnswer`; `customAnswerId` diperlakukan sama seperti `buildPendingUserInputAnswers`.
- `nextUnansweredQuestionIndex(questions, drafts, fromIndex)` → indeks soal pertama yang belum terjawab setelah `fromIndex` (wrap ke awal, lalu `null` bila semua terjawab).
- Perluasan `PendingUserInputProgress`: tambah `firstUnansweredQuestionIndex: number | null` (diisi dari helper di atas dengan `fromIndex = -1`).

Tidak ada perubahan kontrak server untuk fase 1–2: dispatch parsial sudah
didukung `onRespondToUserInput` (`useChatPendingInteractions.ts:298-300`).

### 4.2 Hook — `apps/web/src/components/chat/useChatPendingInteractions.ts`

- `onAdvanceActivePendingUserInput(answerOverrides?, options?: { allowSubmit?: boolean })`:
  - `allowSubmit: false` (dipakai auto-advance kartu dan tombol Next): hanya navigasi ke `nextUnansweredQuestionIndex`; bila tidak ada, tetap di tempat (tidak submit).
  - `allowSubmit: true` (default, dipakai jalur Enter/form): bila `buildPendingUserInputAnswers` lengkap → `onRespondToUserInput`; bila belum → lompat ke `firstUnansweredQuestionIndex`.
  - Ganti cabang `isLastQuestion` di `:488-498` dengan logika ini. Pertahankan perilaku override jawaban aktif 200 ms dari auto-advance.
- Baru: `onSubmitActivePendingUserInputPartially()` — bangun jawaban parsial dari draft aktif (termasuk teks composer hidup untuk soal aktif, pola yang sama dengan `useChatTurnSubmission.ts:354-381`), lalu `onRespondToUserInput(requestId, partialAnswers, lifecycleGeneration)`. Bila tidak ada jawaban sama sekali, no-op (Cancel tetap jalur terpisah).
- Baru: `onSelectPendingUserInputQuestion(index)` — wrapper `setActivePendingUserInputQuestionIndex` untuk chips.
- Ekspos ketiganya di return object.

### 4.3 Routing Enter — `useChatComposerCommands.ts`, `useChatTurnSubmission.ts`

- `useChatComposerCommands.ts:626-640`: bila `activePendingProgress` ada dan
  key Enter dengan meta/ctrl → panggil prop baru
  `onSubmitPendingUserInputPartially()` dan return handled, sebelum jalur
  `onSend` normal. Enter biasa tetap lewat `onSend` (allowSubmit default).
- `useChatTurnSubmission.ts:347-381`: cabang pending tidak berubah selain
  meneruskan intent; `lateComposerSendHandlers.advanceActivePendingUserInput`
  menimpa signature baru (tipe `LateComposerSendHandlers` di `chatSendTypes.ts`
  ikut diperbarui).
- Antrian kirim (queued turn) yang menyentuh pending lewat handler yang sama
  tetap bekerja: intent submit berlaku, dan hanya soal aktif yang disentuh.

### 4.4 UI kartu — `UserInputQuestionForm.tsx`, `ComposerPendingUserInputPanel.tsx`

- Hint footer (`:237-242`): teks "↵ submit" bila `progress.isComplete`,
  selain itu "↵ next". Tambah hint "⌘↵ send answered" bila ada ≥1 terjawab
  dan belum lengkap.
- Tombol Next di header (`:170-178`): tetap navigasi murni, tidak submit.
- Panel meneruskan callback baru (`onSelectQuestion`, dan bila perlu label
  antrean request untuk G6).

### 4.5 Chips picks di composer

Komponen baru `apps/web/src/components/chat/ComposerPendingUserInputPicks.tsx`:

- Props: `questions`, `draftAnswers`, `activeQuestionIndex`, `isResponding`,
  `onSelectQuestion(index)`.
- Render hanya bila `questions.length > 1` dan ≥1 soal terjawab. Satu chip
  per soal terjawab: chip nomor (`rounded-full`, pola `ComposerChoiceRow`),
  label jawaban terpotong (CSS `truncate`, `max-w`), `title` = teks soal +
  jawaban penuh, `aria-label` lokalized. Klik → `onSelectQuestion`.
  Multi-select: gabung label dengan ", ". Jawaban kustom: teks kustom.
  Soal aktif ditandai (fill) agar posisi jelas.
- Chip memakai kelas yang sudah ada (`COMPOSER_ATTACHMENT_CHIP_CLASS_NAME`
  dari `composerInlineChip`) agar seri dengan `BrowserAnnotationChip` /
  `AttachmentSummaryChip`; jangan buat gaya baru.
- Render di `ChatView.tsx` di dalam composer surface, tepat di atas editor
  (blok yang sama dengan `ComposerReferenceAttachments` `ChatView.tsx:6791`,
  di dalam gating yang terpisah), hanya saat `activePendingProgress` aktif.
  Perhatikan AGENTS.md: pakai token `text-ui-*`, bukan ukuran fixed.

Untuk kartu async, chips di composer butuh draft state terangkat dari
`AsyncUserInputCard` (saat ini lokal). **Fase 3 opsional:** pindahkan draft
async ke `composerDraftStore` keyed by thread+messageId, lalu strip yang sama
menampilkan picks async + tombol Jump
(`timelineControllerRef.current?.scrollToMessage(messageId)`,
`ChatView.tsx:946/2295`). Tanpa itu, paritas minimum fase 1: kapsul kartu
async menampilkan progres ("2 of 3 answered").

### 4.6 Footer — `ChatComposerFooter.tsx`

- Label aksi utama digerakkan oleh `progress.isComplete`, bukan
  `isLastQuestion`: lengkap → "Submit answers" (ikon panah kirim di mode
  single-row); belum → "Next question" (chevron). Ikon spinner saat
  responding tetap.
- Disabled: nonaktif hanya bila responding, atau bila belum lengkap **dan**
  tidak bisa maju dari soal aktif (`!canAdvance` dan soal aktif belum
  terjawab). Saat lengkap selalu aktif klik.
- Ikon/label `aria-label` mengikuti.

### 4.7 i18n

Key baru di `packages/shared/src/locales/en/chat.json` (namespace `chat`):

- `composerPendingUserInputPanel_sendAnsweredHint` ("⌘↵ send answered")
- `composerPendingUserInputPanel_picksLabel` ("Answers so far")
- `composerPendingUserInputPanel_jumpToQuestion` ("Go to question {{value0}}")
- `pendingUserInputAsync_answeredProgress` ("{{value0}} of {{value1}} answered") — fase 3 kapsul

Jalankan `bun run i18n:check`; locale lain terisi dari fallback English
hingga diterjemahkan (pola repo saat ini).

### 4.8 Hal yang sengaja tidak disentuh

- Draft persistence & expired-draft recovery (`usePendingUserInputDrafts`,
  `pendingUserInputRecovery`) — tetap.
- Cancel = kirim `{}` (`onCancelActivePendingUserInput`) — tetap.
- Shortcut digit 1–9 — tetap.
- Blokir lampiran saat pending (G5) — tetap untuk fase ini.
- Kontrak `ProviderUserInputAnswers`, event `user-input.requested/resolved`,
  dan semua adapter provider — tidak berubah.

## 5. Risiko

| Risiko                                                         | Mitigasi                                                                                                                                                                                                                                                                                                                          |
| -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Provider menolak jawaban parsial (⌘Enter)                      | Claude lolos secara struktur (remap melewati kunci yang ada). Adapter lain belum terverifikasi satu per satu — sebelum rilis, uji manual satu run per provider utama (Claude, Codex) dengan mode parsial. Bila satu provider menolak, gate parsial per provider lewat capability bila tersedia, atau turunkan ke "navigasi saja". |
| Auto-advance tidak lagi submit (G4)                            | Keputusan eksplisit user sebelum implementasi. Bila ditolak, pertahankan submit hanya untuk request satu soal; logika `allowSubmit` per-card berubah, bukan per-intent.                                                                                                                                                           |
| Enter yang tadinya "maju" kini melompat ke soal kosong pertama | Draft teks pada soal aktif sudah tersimpan sebelum lompat (override live-text di `useChatTurnSubmission.ts:354-381`); belum pernah hilang. Tambah test regresi untuk ini.                                                                                                                                                         |
| Chips menumpuk lebar pada 8+ soal                              | `flex-wrap` + truncate; baris dibatasi, tidak scroll horizontal.                                                                                                                                                                                                                                                                  |
| Draft async (fase 3) hilang saat virtualisasi                  | MessagesTimeline tidak divirtualisasi (AGENTS.md); state lokal aman untuk fase 1.                                                                                                                                                                                                                                                 |

## 6. Rencana pengujian

Unit (`apps/web/src/pendingUserInput.test.ts`, pola yang ada):

- `nextUnansweredQuestionIndex`: skip terjawab, wrap, semua terjawab → null.
- `buildPartialPendingUserInputAnswers`: hanya soal terjawab, customAnswerId, missing list benar.
- Progress: `firstUnansweredQuestionIndex` untuk campuran terjawab/kosong.

Browser (`apps/web/src/components/chat/`, pola `AsyncUserInputCard.browser.tsx`
dan `useChatPendingInteractions.browser.tsx`):

- Form: chips tampil untuk soal terjawab saja; klik chip memanggil
  `onSelectQuestion` dengan indeks benar; hint footer berubah complete/incomplete; ⌘↵ hint tampil hanya saat parsial tersedia.
- Hook/ChatView: Enter dengan semua terjawab (soal bukan terakhir) memanggil
  `onRespondToUserInput` sekali dengan jawaban lengkap; Enter dengan satu
  kosong melompat ke soal kosong itu tanpa dispatch; ⌘Enter meng-dispatch
  hanya yang terjawab; auto-advance klik opsi tidak dispatch (sesuai G4).
- Footer (`ChatComposerFooter.browser.tsx`): label Submit saat lengkap di
  soal mana pun; disabled benar.
- Async (bila fase 3): kapsul tampilkan progres; Enter di textarea tetap
  menavigasi/submit sesuai model yang sama.
- Isolation: restore store & mock di `afterEach` (AGENTS.md), seed shuffle
  hijau.

Verifikasi akhir (sesuai AGENTS.md):

```bash
bun run fmt:check
bun run lint
bun run typecheck
bun run i18n:check
bun run test            # atau suite web terpengaruh bila memang cukup
```

## 7. Urutan implementasi

| Fase         | Isi                                                                                                  | Perkiraan relatif        |
| ------------ | ---------------------------------------------------------------------------------------------------- | ------------------------ |
| 1            | Logika murni + hook intent + routing Enter/⌘Enter + footer + hint + unit test + browser test inti    | Kecil–sedang, 1 PR       |
| 2            | Chips picks di composer (sinkron) + browser test                                                     | Kecil, bisa PR yang sama |
| 3 (opsional) | Kapsul progres async; lalu, hanya bila diminta, draft async terangkat + strip/Jump untuk kartu async | Sedang                   |
| Opsional     | Indikator antrean request (G6), paste screenshot (G5, butuh desain turn terpisah)                    | Terpisah                 |

## 8. Keputusan yang perlu dari user sebelum implementasi

1. **G4:** auto-advance berhenti submit (Threadbear murni), atau pertahankan
   submit untuk request satu soal? Rekomendasi: murni Threadbear, submit
   selalu lewat Enter/tombol Submit yang terlihat.
2. **G5:** paste screenshot per soal — tunda (rekomendasi), atau kerjakan
   pendekatan follow-up-send sekarang?
3. **Fase 3:** paritas kartu async (kapsul progres saja, atau strip/Jump)?

## 9. Di luar cakupan

- Options/Reviews board dengan anotasi gambar (fitur terpisah berikutnya).
- Secret card.
- Heading kartu "Decisions needed" (Threadbear) — Fhra menampilkan teks
  soal langsung; tidak ada nilai tambah terbukti.

## 10. Catatan implementasi

Fase 1, 2, progres kapsul async, dan indikator antrean request selesai; fase 3
penuh (strip chips + Jump untuk kartu async) tidak dikerjakan.

| Perubahan                                                                                                                                        | File                                                                                                      |
| ------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------- |
| Helper murni `buildPartialPendingUserInputAnswers`, `nextUnansweredQuestionIndex`, field `firstUnansweredQuestionIndex`                          | `apps/web/src/pendingUserInput.ts`                                                                        |
| Intent submit/navigasi (`allowSubmit`), `onSubmitActivePendingUserInputPartially`, `onSelectActivePendingUserInputQuestion`, merge draft bersama | `apps/web/src/components/chat/useChatPendingInteractions.ts`                                              |
| Routing ⌘/Ctrl+Enter ke kirim sebagian; Enter tetap `onSend` dengan `allowSubmit: true`                                                          | `apps/web/src/components/chat/useChatComposerCommands.ts`, `useChatTurnSubmission.ts`, `chatSendTypes.ts` |
| Hint footer kartu: submit bila lengkap, next bila belum, ⌘↵ bila parsial tersedia                                                                | `apps/web/src/components/chat/UserInputQuestionForm.tsx`                                                  |
| Chips picks + lompat ke soal                                                                                                                     | `apps/web/src/components/chat/ComposerPendingUserInputPicks.tsx`, dipasang di `ChatView.tsx`              |
| Tombol footer mengikuti kelengkapan jawaban (`progress.isComplete`), bukan posisi soal                                                           | `apps/web/src/components/chat/ChatComposerFooter.tsx`, `ChatView.tsx`                                     |
| Key i18n `sendAnsweredHint`, `picksLabel`, `jumpToQuestion`                                                                                      | `packages/shared/src/locales/en/chat.json`                                                                |

Catatan tambahan kapsul async: plan menyebut "n of m answered", tetapi kartu
async sudah memilih opsi pertama secara default sehingga jumlah terjawab sudah
penuh saat kartu dibuka. Posisi soal adalah progres yang jujur tanpa mengubah
perilaku preselect. Key yang dipakai `pendingUserInputAsync_questionProgress`;
key `pendingUserInputAsync_answeredProgress` tidak ditambahkan. `AsyncUserInputCard`
juga tidak terpengaruh perubahan auto-advance karena memakai
`autoAdvance={false}` dan shortcut lokal.

Catatan deviasi kecil: `answersComplete` di footer sekarang memakai
`activePendingProgress.isComplete` (kelengkapan seluruh kartu), bukan
`Boolean(activePendingResolvedAnswers)` (jawaban soal aktif saja). Tanpa ini,
tombol tidak pernah berubah menjadi "Submit answers" saat soal aktif sudah
dijawab tetapi soal lain belum, dan sebaliknya tetap "Next" saat semua lengkap.

Tes yang ditambahkan:

- `apps/web/src/pendingUserInput.test.ts`: partial answers, next-unanswered
  (skip, wrap, all answered, empty), `firstUnansweredQuestionIndex`.
- `apps/web/src/components/chat/UserInputQuestionForm.test.tsx`: hint submit di
  soal mana pun saat lengkap, hint next + ⌘↵ saat parsial.
- `apps/web/src/components/chat/ComposerPendingUserInputPicks.browser.tsx`:
  chip per jawaban, klik memanggil `onSelectQuestion`, `aria-current`, dan
  tidak render untuk satu soal.
- `apps/web/src/components/chat/useChatPendingInteractions.decisions.browser.tsx`:
  submit penuh dari soal mana pun, lompat ke soal kosong tanpa dispatch,
  navigasi murni tidak submit, kirim parsial, dan lompat lewat chip.
- `apps/web/src/components/chat/AsyncUserInputCard.browser.tsx`: kapsul
  menampilkan "Question 2 of 2" setelah Next.
- `apps/web/src/components/chat/ComposerPendingUserInputPanel.test.tsx`: label
  antrean hanya muncul untuk lebih dari satu request.

Verifikasi yang dijalankan:

```bash
bun run test src/pendingUserInput.test.ts
bun run test src/components/chat/UserInputQuestionForm.test.tsx
VITEST_BROWSER_API_PORT=51179 bun run test:browser \
  src/components/chat/ComposerPendingUserInputPicks.browser.tsx \
  src/components/chat/useChatPendingInteractions.browser.tsx \
  src/components/chat/useChatPendingInteractions.decisions.browser.tsx
VITEST_BROWSER_API_PORT=51180 bun run test:browser \
  src/components/chat/ChatComposerFooter.browser.tsx
VITEST_BROWSER_API_PORT=51181 bun run test:browser \
  src/components/chat/AsyncUserInputCard.browser.tsx
bun run test src/components/chat/ComposerPendingUserInputPanel.test.tsx
bun run typecheck
bun run i18n:check
```

Hasil: semua tes di atas lulus. Suite unit web penuh juga dijalankan belakangan:
6666 lulus, 11 skip, 6 gagal. Empat kegagalan berada di file yang tidak
disentuh perubahan ini (`Sidebar.tsx`, `useCommittedPathname.test.ts` x3) dan
dua kegagalan compiler bailout berada di `ChatView.tsx` /
`useChatTurnSubmission.ts`, yang juga berisi WIP reply-quote yang tidak
terkait di working tree yang sama; atribusi ke perubahan Decisions tidak
terbukti. Lint repo lulus (0 error). `typecheck` masih gagal hanya karena error
yang sudah ada di working tree (`composerDraftStore.persistence.test.ts:226`,
`replyQuote` tidak ada di `QueuedComposerPlanFollowUp`). `i18n:check` gagal
hanya karena 14 error lama di `en/onboarding.json` (rich slot
`<code>/<strong>/<folder>`); key baru di `chat.json` tidak dilaporkan.
`VITEST_BROWSER_API_PORT` dipakai karena port default 51100 sudah terpakai
proses lain di mesin ini.

## Verifikasi live (instance terisolasi, provider OpenCode "Faray Low")

Instance: `FHRA_HOME` scratch, server `:3899`, web `:5899`, project `live-test`.
Prompt pemicu: minta dua soal multiple-choice dalam satu request (theme +
layout density). Skenario dijalankan dengan Playwright terhadap UI sungguhan.

| Skenario                                                         | Hasil                                                                                         | Bukti                                                          |
| ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Kartu "1 of 2" muncul dari request agent                         | lulus                                                                                         | `shots/31.png`, `shots/40-card-q1.png`                         |
| Pilih opsi Q1 maju ke "2 of 2" tanpa submit                      | lulus                                                                                         | `shots/33.png`                                                 |
| Chip "1 Dark" muncul di composer, bisa diklik untuk lompat ke Q1 | lulus (aria-label "Answers so far" dan "Go to question 1" terverifikasi)                      | `shots/34.png`                                                 |
| Enter saat Q2 kosong hanya navigasi, tidak submit                | lulus                                                                                         | `shots/35.png`                                                 |
| Memilih opsi Q2 tidak submit diam-diam; footer jadi Submit       | lulus                                                                                         | `shots/36.png`                                                 |
| Enter setelah semua terjawab mengirim kedua jawaban              | lulus; balasan agent "Dark theme and Compact layout density noted."                           | `shots/37.png`                                                 |
| ⌘Enter dengan satu jawaban terisi mengirim parsial               | lulus; jawaban Q2 tercatat "No answer", balasan "Theme: Light. Layout density: not answered." | `shots/41-card-q2-picked-q1.png`, `shots/42-after-partial.png` |

Tidak ada error console/page selama skenario. Tidak ada perubahan kode dari
sesi live ini; hanya verifikasi.
