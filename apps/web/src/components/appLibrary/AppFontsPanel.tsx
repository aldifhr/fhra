// FILE: AppFontsPanel.tsx
// Purpose: The Fonts tab of `/apps`: every interface and code face Fhra can render,
//          with live previews, and applying one to the theme's UI or code face.
// Layer: Apps UI surface section
// Exports: AppFontsPanel

import { useMemo, useState } from "react";

import {
  FONT_CATALOG,
  FONT_KIND_LABELS,
  filterFonts,
  fontMatchesPack,
  type AppFontKind,
  type AppFontTarget,
  type CatalogFont,
} from "~/appLibrary.logic";
import { useTheme } from "~/hooks/useTheme";
import { useTranslation } from "~/i18n";
import { SearchIcon } from "~/lib/icons";
import { cn } from "~/lib/utils";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "../ui/empty";
import { SearchInput } from "../ui/search-input";

const KINDS: readonly AppFontKind[] = ["interface", "display", "code"];

// Preview copy per face kind, so a code face is shown on code and a display face on
// the kind of line it is meant for.
const FONT_PREVIEW_SAMPLE: Record<AppFontKind, string> = {
  interface: "The quick brown fox",
  display: "Field notes",
  code: "const face = 'mono'",
};

function previewScale(kind: AppFontKind) {
  return kind === "display" ? "text-ui-xl" : kind === "code" ? "text-ui-lg" : "text-ui";
}

function FontPreview({ font }: { font: CatalogFont }) {
  return (
    <div
      className="flex h-24 flex-col justify-center gap-2 rounded-lg border border-[color:var(--color-border)] bg-muted px-3 py-2.5"
      style={{ fontFamily: font.family }}
    >
      <span className={cn("leading-none text-foreground", previewScale(font.kind))}>
        {FONT_PREVIEW_SAMPLE[font.kind]}
      </span>
      <span className="text-ui-sm leading-none text-muted-foreground">Aa Bb Cc 0123</span>
    </div>
  );
}

export function AppFontsPanel({
  query,
  onQueryChange,
}: {
  query: string;
  onQueryChange: (query: string) => void;
}) {
  const { t } = useTranslation();
  const { lightTheme, darkTheme, systemUiFont, setSystemUiFont, updateThemeFonts } = useTheme();
  const [kind, setKind] = useState<AppFontKind | null>(null);

  // Counts follow the query only, so a kind chip tells how many faces it would show.
  const queryMatches = useMemo(() => filterFonts(FONT_CATALOG, { query, kind: null }), [query]);
  const fonts = useMemo(
    () => (kind === null ? queryMatches : queryMatches.filter((font) => font.kind === kind)),
    [kind, queryMatches],
  );
  const kindCounts = useMemo(() => {
    const counts = new Map<AppFontKind, number>();
    for (const font of queryMatches) {
      counts.set(font.kind, (counts.get(font.kind) ?? 0) + 1);
    }
    return counts;
  }, [queryMatches]);

  // Both variants are written so the face holds when the appearance flips, as the
  // Themes tab does with a pack. The interface font also clears the "use system UI
  // font" override, which would otherwise keep rendering the native stack.
  const applyFont = (font: CatalogFont, target: AppFontTarget) => {
    if (target === "ui") setSystemUiFont(false);
    const patch = target === "ui" ? { ui: font.family } : { code: font.family };
    updateThemeFonts("light", patch);
    updateThemeFonts("dark", patch);
  };

  const isApplied = (font: CatalogFont, target: AppFontTarget) => {
    if (target === "ui" && font.family === "system-ui") {
      return systemUiFont || fontMatchesPack(font, lightTheme, target);
    }
    if (target === "ui" && systemUiFont) return false;
    return fontMatchesPack(font, lightTheme, target) && fontMatchesPack(font, darkTheme, target);
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            variant={kind === null ? "secondary" : "ghost"}
            size="sm"
            shape="capsule"
            aria-pressed={kind === null}
            onClick={() => setKind(null)}
          >
            {t("workspace:apps_all")}
            <span className="text-ui-xs tabular-nums text-muted-foreground">
              {queryMatches.length}
            </span>
          </Button>
          {KINDS.map((id) => (
            <Button
              key={id}
              variant={kind === id ? "secondary" : "ghost"}
              size="sm"
              shape="capsule"
              aria-pressed={kind === id}
              onClick={() => setKind(kind === id ? null : id)}
            >
              {t(`workspace:${FONT_KIND_LABELS[id]}`)}
              <span className="text-ui-xs tabular-nums text-muted-foreground">
                {kindCounts.get(id) ?? 0}
              </span>
            </Button>
          ))}
        </div>
        <div className="w-full max-w-64 sm:w-64">
          <SearchInput
            value={query}
            onChange={(event) => onQueryChange(event.currentTarget.value)}
            placeholder={t("workspace:fonts_searchPlaceholder")}
            aria-label={t("workspace:fonts_searchPlaceholder")}
          />
        </div>
      </div>

      {fonts.length === 0 ? (
        <Empty className="min-h-64">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <SearchIcon aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>{t("workspace:fonts_noResults")}</EmptyTitle>
            <EmptyDescription>{t("workspace:fonts_noResultsDescription")}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {fonts.map((font) => (
            <li
              key={font.id}
              className="flex min-w-0 flex-col gap-3 rounded-lg border border-[color:var(--color-border)] p-4"
            >
              <FontPreview font={font} />
              <div className="flex flex-1 flex-col gap-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="truncate text-ui font-medium text-foreground">{font.name}</h2>
                  <Badge variant="outline" size="sm" className="font-normal text-muted-foreground">
                    {t(`workspace:${FONT_KIND_LABELS[font.kind]}`)}
                  </Badge>
                </div>
                <p className="text-ui-sm leading-relaxed text-muted-foreground">
                  {font.description}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Badge variant="outline" size="sm" className="font-normal text-muted-foreground">
                  {font.bundled ? t("workspace:fonts_bundled") : t("workspace:fonts_system")}
                </Badge>
                <div className="flex flex-wrap items-center gap-2">
                  {font.targets.map((target) =>
                    isApplied(font, target) ? (
                      <Badge key={target} variant="success" size="sm" className="font-normal">
                        {t("workspace:appThemes_applied")}
                      </Badge>
                    ) : (
                      <Button
                        key={target}
                        variant="outline"
                        size="sm"
                        shape="capsule"
                        onClick={() => applyFont(font, target)}
                      >
                        {target === "ui"
                          ? t("workspace:fonts_useForUi")
                          : t("workspace:fonts_useForCode")}
                      </Button>
                    ),
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
