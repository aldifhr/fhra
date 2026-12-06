// FILE: connectionUnavailableScreen.ts
// Purpose: Paints the terminal screen shown when the app bundle or its host connection fails
//          after the boot splash. The app's own CSS never loads on this path, so the screen
//          carries its own styles and reuses the signed-out and pairing surface.
// Layer: Web boot presentation
// Exports: renderConnectionUnavailableScreen
import { t } from "~/i18n/bootTranslator";

import { releaseBootSplash } from "./lib/bootSplash";

const STYLE_ELEMENT_ID = "fhra-connection-unavailable-style";

interface ConnectionUnavailableScreenInput {
  /** The computer the workspace belongs to, when one is known. */
  readonly label?: string | null;
  /** The failure the app hit, kept behind "Technical details". */
  readonly detail?: string | null;
  /** Leaves the remote workspace and reopens this computer. */
  readonly onReturn: () => void;
  readonly onRetry: () => void;
}

const SCREEN_STYLES = `
.fhra-unavailable {
  min-height: 100vh;
  box-sizing: border-box;
  display: grid;
  place-items: center;
  padding: 32px;
  background: #10110f;
  color: #f3f0e8;
  font-family: 'DM Sans', system-ui, sans-serif;
}
.fhra-unavailable__card {
  position: relative;
  width: min(100%, 560px);
  overflow: hidden;
  border: 1px solid #373a34;
  background: #171915;
  padding: clamp(30px, 6vw, 56px);
  box-shadow: 12px 12px 0 #080907;
}
.fhra-unavailable__accent {
  position: absolute;
  inset: 0 0 auto auto;
  width: 128px;
  height: 8px;
  background: #d6ff55;
}
.fhra-unavailable__eyebrow {
  margin: 0 0 22px;
  color: #d6ff55;
  font: 600 12px/1.2 'Geist Mono', monospace;
  letter-spacing: .16em;
  text-transform: uppercase;
}
.fhra-unavailable__title {
  margin: 0;
  color: #fffdf7;
  font-size: clamp(32px, 7vw, 52px);
  font-weight: 600;
  line-height: .98;
  letter-spacing: -.045em;
  overflow-wrap: anywhere;
}
.fhra-unavailable__title:focus {
  outline: none;
}
.fhra-unavailable__body {
  margin: 24px 0 0;
  color: #b8bbb2;
  font-size: 16px;
  line-height: 1.6;
}
.fhra-unavailable__details {
  margin-top: 26px;
  border-top: 1px solid #373a34;
  padding-top: 16px;
}
.fhra-unavailable__summary {
  color: #9da096;
  cursor: pointer;
  font: 600 12px/1.2 'Geist Mono', monospace;
  letter-spacing: .12em;
  text-transform: uppercase;
}
.fhra-unavailable__summary:focus-visible {
  outline: 2px solid #d6ff55;
  outline-offset: 3px;
}
.fhra-unavailable__pre {
  max-height: 200px;
  margin: 14px 0 0;
  overflow: auto;
  border: 1px solid #2a2d27;
  background: #10110f;
  padding: 12px;
  color: #9da096;
  font: 12px/1.6 'Geist Mono', monospace;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.fhra-unavailable__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin-top: 28px;
}
.fhra-unavailable__actions button {
  min-height: 42px;
  padding: 10px 20px;
  border: 1px solid transparent;
  font: 600 14px/1 'DM Sans', system-ui, sans-serif;
  cursor: pointer;
}
.fhra-unavailable__actions button:focus-visible {
  outline: 2px solid #d6ff55;
  outline-offset: 2px;
}
.fhra-unavailable__actions .fhra-unavailable__retry {
  border-color: #d6ff55;
  background: #d6ff55;
  color: #10110f;
}
.fhra-unavailable__actions .fhra-unavailable__retry:hover {
  border-color: #c2e84b;
  background: #c2e84b;
}
.fhra-unavailable__actions .fhra-unavailable__return {
  border-color: #5c6155;
  background: transparent;
  color: #f3f0e8;
}
.fhra-unavailable__actions .fhra-unavailable__return:hover {
  border-color: #6b7063;
  background: #22251f;
}
.fhra-unavailable__hint {
  margin: 22px 0 0;
  color: #777b70;
  font-size: 13px;
  line-height: 1.5;
}
`;

export function renderConnectionUnavailableScreen(input: ConnectionUnavailableScreenInput): void {
  const root = document.getElementById("root");
  if (!root) return;

  if (document.getElementById(STYLE_ELEMENT_ID) === null) {
    const style = document.createElement("style");
    style.id = STYLE_ELEMENT_ID;
    style.textContent = SCREEN_STYLES;
    document.head.append(style);
  }

  const label = input.label?.trim() || null;
  document.title = label
    ? `${label} · ${t("common:connectionUnavailable")}`
    : t("common:connectionUnavailableFhra");

  root.innerHTML = `
    <main role="alert" aria-live="assertive" class="fhra-unavailable">
      <section class="fhra-unavailable__card" aria-labelledby="fhra-unavailable-title">
        <span aria-hidden="true" class="fhra-unavailable__accent"></span>
        <p class="fhra-unavailable__eyebrow"></p>
        <h1 id="fhra-unavailable-title" class="fhra-unavailable__title" tabindex="-1"></h1>
        <p class="fhra-unavailable__body"></p>
        <details class="fhra-unavailable__details">
          <summary class="fhra-unavailable__summary"></summary>
          <pre class="fhra-unavailable__pre"></pre>
        </details>
        <div class="fhra-unavailable__actions">
          <button type="button" class="fhra-unavailable__retry"></button>
          <button type="button" class="fhra-unavailable__return"></button>
        </div>
        <p class="fhra-unavailable__hint"></p>
      </section>
    </main>`;

  const eyebrow = root.querySelector<HTMLElement>(".fhra-unavailable__eyebrow")!;
  eyebrow.textContent = t("common:connectionUnavailable");

  const title = root.querySelector<HTMLElement>(".fhra-unavailable__title")!;
  title.textContent = label ?? t("common:fhraCouldNotStart");

  const body = root.querySelector<HTMLElement>(".fhra-unavailable__body")!;
  body.textContent = label
    ? `${t("common:fhraCouldNotReachThisComputer")} ${t("common:itMayBeOfflineOrAsleep")}`
    : `${t("common:fhraCouldNotOpenThisWorkspace")} ${t("common:theComputerMayBeOfflineOrAsleep")}`;

  const details = root.querySelector<HTMLDetailsElement>(".fhra-unavailable__details")!;
  const summary = root.querySelector<HTMLElement>(".fhra-unavailable__summary")!;
  const technical = root.querySelector<HTMLElement>(".fhra-unavailable__pre")!;
  const detail = input.detail?.trim();
  if (detail) {
    summary.textContent = t("common:technicalDetails");
    technical.textContent = detail;
  } else {
    details.remove();
  }

  const retry = root.querySelector<HTMLButtonElement>(".fhra-unavailable__retry")!;
  retry.textContent = t("common:common_retry");
  retry.addEventListener("click", input.onRetry);

  const local = root.querySelector<HTMLButtonElement>(".fhra-unavailable__return")!;
  local.textContent = t("common:returnToThisComputer");
  local.addEventListener("click", input.onReturn);

  root.querySelector<HTMLElement>(".fhra-unavailable__hint")!.textContent = t(
    "common:ifRetryKeepsFailing",
  );

  releaseBootSplash();
  title.focus();
}
