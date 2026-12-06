import * as FS from "node:fs";
import * as Path from "node:path";
import * as VM from "node:vm";

import { describe, expect, it } from "vitest";

import {
  FHRA_WORDMARK_FONT_FAMILY,
  FHRA_WORDMARK_FONT_SIZE_PX,
  FHRA_WORDMARK_FONT_WEIGHT,
  FHRA_WORDMARK_LETTER_SPACING_EM,
  FHRA_WORDMARK_TEXT,
} from "./components/FhraLoadingWordmark";
import { FHRA_THEME_SEEDS } from "./theme/theme.seed.generated";

const WEB_ROOT = Path.resolve(import.meta.dirname, "..");
const INDEX_SOURCE = FS.readFileSync(Path.join(WEB_ROOT, "index.html"), "utf8");
const BOOTSTRAP_SOURCE = FS.readFileSync(Path.join(import.meta.dirname, "bootstrap.ts"), "utf8");
const BOOT_WARMUP_SOURCES = ["bootWarmupCss.ts", "bootWarmupCore.ts", "bootWarmupRouter.ts"].map(
  (file) => FS.readFileSync(Path.join(import.meta.dirname, file), "utf8"),
);
const MAIN_SOURCE = FS.readFileSync(Path.join(import.meta.dirname, "main.tsx"), "utf8");

// Runs index.html's inline pre-paint theme script against the tiny DOM surface it touches, so
// its resolution is covered without a browser.
function runBootThemeScript({
  stored,
  systemDark = false,
}: {
  stored: string | null;
  systemDark?: boolean;
}) {
  const script = INDEX_SOURCE.match(/<script>([\s\S]*?)<\/script>/)?.[1];
  if (!script) throw new Error("index.html no longer has an inline boot theme script");
  const classes = new Set<string>();
  const properties = new Map<string, string>();
  VM.runInNewContext(script, {
    document: {
      documentElement: {
        classList: {
          toggle: (name: string, force?: boolean) =>
            force ? classes.add(name) : classes.delete(name),
        },
        style: {
          setProperty: (name: string, value: string) => properties.set(name, value),
        },
      },
    },
    localStorage: { getItem: (key: string) => (key === "fhra:theme" ? stored : null) },
    window: { matchMedia: () => ({ matches: systemDark }) },
    // Rejects anything a browser would not accept as a color, like the real CSS API.
    CSS: { supports: (_property: string, value: string) => /^#[0-9a-f]{6}$/iu.test(value) },
  });
  return {
    dark: classes.has("dark"),
    surface: properties.get("--boot-splash-surface"),
    ink: properties.get("--boot-splash-ink"),
  };
}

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

  it("wears the applied theme pack on the boot face", () => {
    const result = runBootThemeScript({
      stored: JSON.stringify({
        mode: "dark",
        chromeThemes: {
          dark: { surface: "#102030", ink: "#e0e0e0" },
          light: { surface: "#ffffff", ink: "#000000" },
        },
      }),
    });

    expect(result).toEqual({ dark: true, surface: "#102030", ink: "#e0e0e0" });
  });

  it("falls back to Fhra's seed when no pack is stored", () => {
    expect(runBootThemeScript({ stored: null, systemDark: true })).toEqual({
      dark: true,
      surface: FHRA_THEME_SEEDS.dark.surface,
      ink: FHRA_THEME_SEEDS.dark.ink,
    });
    expect(runBootThemeScript({ stored: "light" })).toEqual({
      dark: false,
      surface: FHRA_THEME_SEEDS.light.surface,
      ink: FHRA_THEME_SEEDS.light.ink,
    });
  });

  it("ignores a stored color the browser cannot parse", () => {
    const result = runBootThemeScript({
      stored: JSON.stringify({
        mode: "light",
        chromeThemes: { light: { surface: "not-a-color", ink: "#123456" } },
      }),
    });

    expect(result.surface).toBe(FHRA_THEME_SEEDS.light.surface);
    expect(result.ink).toBe("#123456");
  });

  it("paints the boot face from the resolved theme variables", () => {
    const splashStyles = INDEX_SOURCE.slice(
      INDEX_SOURCE.indexOf(".app-boot-splash {"),
      INDEX_SOURCE.indexOf(".app-boot-splash__wordmark {"),
    );

    expect(splashStyles).toContain("background: var(--boot-splash-surface");
    expect(splashStyles).toContain("color: var(--boot-splash-ink");
  });
});
