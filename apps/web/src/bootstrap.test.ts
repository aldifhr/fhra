import * as FS from "node:fs";
import * as Path from "node:path";

import { describe, expect, it } from "vitest";

import {
  FHRA_WORDMARK_FONT_FAMILY,
  FHRA_WORDMARK_FONT_SIZE_PX,
  FHRA_WORDMARK_FONT_WEIGHT,
  FHRA_WORDMARK_LETTER_SPACING_EM,
  FHRA_WORDMARK_TEXT,
} from "./components/FhraLoadingWordmark";

const WEB_ROOT = Path.resolve(import.meta.dirname, "..");
const INDEX_SOURCE = FS.readFileSync(Path.join(WEB_ROOT, "index.html"), "utf8");
const BOOTSTRAP_SOURCE = FS.readFileSync(Path.join(import.meta.dirname, "bootstrap.ts"), "utf8");
const BOOT_WARMUP_SOURCES = ["bootWarmupCss.ts", "bootWarmupCore.ts", "bootWarmupRouter.ts"].map(
  (file) => FS.readFileSync(Path.join(import.meta.dirname, file), "utf8"),
);
const MAIN_SOURCE = FS.readFileSync(Path.join(import.meta.dirname, "main.tsx"), "utf8");

describe("renderer bootstrap ordering", () => {
  it("migrates desktop storage before loading modules that hydrate app stores", () => {
    expect(INDEX_SOURCE).toContain('<script type="module" src="/src/bootstrap.ts"></script>');

    const migrationImportIndex = BOOTSTRAP_SOURCE.indexOf('import "./storageOriginMigration";');
    const signedOutBootstrapIndex = BOOTSTRAP_SOURCE.indexOf("bootstrapSignedOutScreen()");
    const pairingBootstrapIndex = BOOTSTRAP_SOURCE.indexOf("bootstrapPairingSession()");
    const appImportIndex = BOOTSTRAP_SOURCE.indexOf('import("./main")');
    expect(migrationImportIndex).toBeGreaterThanOrEqual(0);
    expect(signedOutBootstrapIndex).toBeGreaterThan(migrationImportIndex);
    expect(pairingBootstrapIndex).toBeGreaterThan(migrationImportIndex);
    expect(pairingBootstrapIndex).toBeGreaterThan(signedOutBootstrapIndex);
    expect(appImportIndex).toBeGreaterThan(migrationImportIndex);
    expect(appImportIndex).toBeGreaterThan(pairingBootstrapIndex);

    expect(MAIN_SOURCE).not.toContain('import "./storageOriginMigration";');
    // Boot warmup slices run before bootstrapExecutionContext() resolves, so they must stay
    // free of execution-scoped stores and routing modules.
    for (const source of BOOT_WARMUP_SOURCES) {
      expect(source).not.toMatch(
        /["']\.\/(?:store|composerDraftStore|appSettings|router|main|lib\/hosts)/u,
      );
    }
  });

  it("paints the startup wordmark outside the app root that React clears", () => {
    const appRootIndex = INDEX_SOURCE.indexOf('<div id="root"></div>');
    const bootSplashIndex = INDEX_SOURCE.indexOf('id="app-boot-splash"');
    expect(appRootIndex).toBeGreaterThanOrEqual(0);
    // A wordmark painted inside #root blinks out at React's first commit, before the route
    // splash exists; the app fades it out itself (see lib/bootSplash.ts).
    expect(bootSplashIndex).toBeGreaterThan(appRootIndex);
  });

  it("paints the app's own wordmark on the boot face", () => {
    // The boot face is markup only, so its lockup is a copy: a change to the wordmark has
    // to land in both, or the loading face reflows once React takes over.
    expect(INDEX_SOURCE).toContain(
      `<span class="app-boot-splash__wordmark">${FHRA_WORDMARK_TEXT}</span>`,
    );

    const bootStyles = INDEX_SOURCE.slice(
      INDEX_SOURCE.indexOf(".app-boot-splash__wordmark {"),
      INDEX_SOURCE.indexOf("@keyframes app-boot-splash-ink"),
    );
    expect(bootStyles).toContain(`font-family: ${FHRA_WORDMARK_FONT_FAMILY};`);
    expect(bootStyles).toContain(`font-size: ${FHRA_WORDMARK_FONT_SIZE_PX}px;`);
    expect(bootStyles).toContain(`font-weight: ${FHRA_WORDMARK_FONT_WEIGHT};`);
    expect(bootStyles).toContain(`letter-spacing: ${FHRA_WORDMARK_LETTER_SPACING_EM}em;`);
  });
});
