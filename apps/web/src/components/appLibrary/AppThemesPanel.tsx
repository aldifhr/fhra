// FILE: AppThemesPanel.tsx
// Purpose: The Themes tab of `/apps`: theme packs bundled with apps, with live
//          previews, inline app installs, and applying the pack through the theme store.
// Layer: Apps UI surface section
// Exports: AppThemesPanel

import { useMemo, useState } from "react";

import {
  appById,
  availableThemes,
  isAppInstalled,
  themeMatchesPack,
  type AppTheme,
} from "~/appLibrary.logic";
import { useAppLibraryStore } from "~/appLibraryStore";
import { useTheme } from "~/hooks/useTheme";
import { useTranslation } from "~/i18n";
import { CentralIcon } from "~/lib/central-icons";
import { cn } from "~/lib/utils";
import { DEFAULT_CHROME_THEME_BY_VARIANT } from "~/theme/theme.logic";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { SearchInput } from "../ui/search-input";

function Swatch({
  surface,
  ink,
  accent,
  label,
}: {
  surface: string;
  ink: string;
  accent: string;
  label: string;
}) {
  return (
    <div
      className="flex h-24 flex-1 flex-col justify-between rounded-lg border border-black/10 p-3"
      style={{ backgroundColor: surface, color: ink }}
      aria-label={label}
    >
      <div className="flex items-center justify-between">
        <span className="h-2 w-8 rounded-full" style={{ backgroundColor: accent }} />
        <span className="size-2 rounded-full opacity-30" style={{ backgroundColor: ink }} />
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="h-1.5 w-3/4 rounded-full opacity-70" style={{ backgroundColor: ink }} />
        <span className="h-1.5 w-1/2 rounded-full opacity-40" style={{ backgroundColor: ink }} />
      </div>
    </div>
  );
}

type ThemePreviewVariant = "both" | "light" | "dark";

function ThemePreview({ theme, variant }: { theme: AppTheme; variant: ThemePreviewVariant }) {
  const showLight = variant !== "dark";
  const showDark = variant !== "light";
  return (
    <div className="flex gap-1">
      {showLight ? (
        <Swatch
          surface={theme.light.surface}
          ink={theme.light.ink}
          accent={theme.light.accent}
          label={`${theme.name} light`}
        />
      ) : null}
      {showDark ? (
        <Swatch
          surface={theme.dark.surface}
          ink={theme.dark.ink}
          accent={theme.dark.accent}
          label={`${theme.name} dark`}
        />
      ) : null}
    </div>
  );
}

export function AppThemesPanel({
  query,
  onQueryChange,
}: {
  query: string;
  onQueryChange: (query: string) => void;
}) {
  const { t } = useTranslation();
  const installedAppIds = useAppLibraryStore((state) => state.installedAppIds);
  const installApp = useAppLibraryStore((state) => state.installApp);
  const { lightTheme, darkTheme, updateThemePack, resetAllThemes, isDefaultActiveTheme } =
    useTheme();
  const [installedOnly, setInstalledOnly] = useState(false);
  const [previewVariant, setPreviewVariant] = useState<ThemePreviewVariant>("both");

  const themeApp = (theme: AppTheme) => appById(theme.appId);
  const normalizedQuery = query.trim().toLowerCase();
  const themes = useMemo(() => {
    const available = availableThemes(installedAppIds, { installedOnly });
    if (normalizedQuery.length === 0) return available;
    return available.filter((theme) => {
      const app = appById(theme.appId);
      return (
        theme.name.toLowerCase().includes(normalizedQuery) ||
        theme.description.toLowerCase().includes(normalizedQuery) ||
        (app?.name.toLowerCase().includes(normalizedQuery) ?? false)
      );
    });
  }, [installedAppIds, installedOnly, normalizedQuery]);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-ui-sm text-muted-foreground">
          {t("workspace:appThemes_themeCount", { count: themes.length, value0: themes.length })}
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <div className="w-full max-w-56 sm:w-56">
            <SearchInput
              value={query}
              onChange={(event) => onQueryChange(event.currentTarget.value)}
              placeholder={t("workspace:appThemes_searchPlaceholder")}
              aria-label={t("workspace:appThemes_searchPlaceholder")}
            />
          </div>
          <div
            className="flex items-center gap-1"
            role="group"
            aria-label={t("workspace:appThemes_previewLabel")}
          >
            {(["both", "light", "dark"] as const).map((variant) => (
              <Button
                key={variant}
                variant={previewVariant === variant ? "secondary" : "ghost"}
                size="sm"
                shape="capsule"
                aria-pressed={previewVariant === variant}
                onClick={() => setPreviewVariant(variant)}
              >
                {variant === "both"
                  ? t("settings:both")
                  : variant === "light"
                    ? t("settings:theme_lightTheme")
                    : t("settings:theme_darkTheme")}
              </Button>
            ))}
          </div>
          <Button
            variant={installedOnly ? "secondary" : "outline"}
            size="sm"
            shape="capsule"
            aria-pressed={installedOnly}
            onClick={() => setInstalledOnly((current) => !current)}
          >
            {t("workspace:appThemes_installedOnly")}
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <div className="flex flex-col gap-3 rounded-lg border border-[color:var(--color-border)] p-4">
          <div className="flex h-24 gap-1">
            {previewVariant === "dark" ? null : (
              <Swatch
                surface={DEFAULT_CHROME_THEME_BY_VARIANT.light.surface}
                ink={DEFAULT_CHROME_THEME_BY_VARIANT.light.ink}
                accent={DEFAULT_CHROME_THEME_BY_VARIANT.light.accent}
                label={`${t("workspace:appThemes_default")} light`}
              />
            )}
            {previewVariant === "light" ? null : (
              <Swatch
                surface={DEFAULT_CHROME_THEME_BY_VARIANT.dark.surface}
                ink={DEFAULT_CHROME_THEME_BY_VARIANT.dark.ink}
                accent={DEFAULT_CHROME_THEME_BY_VARIANT.dark.accent}
                label={`${t("workspace:appThemes_default")} dark`}
              />
            )}
          </div>
          <div className="flex flex-1 flex-col gap-1">
            <h2 className="text-ui font-medium text-foreground">
              {t("workspace:appThemes_default")}
            </h2>
            <p className="text-ui-sm leading-relaxed text-muted-foreground">
              {t("workspace:appThemes_defaultDescription")}
            </p>
          </div>
          <div className="flex items-center justify-between gap-2">
            <Badge variant="outline" size="sm" className="font-normal text-muted-foreground">
              Fhra
            </Badge>
            {isDefaultActiveTheme ? (
              <Badge variant="success" size="sm" className="font-normal">
                {t("workspace:appThemes_applied")}
              </Badge>
            ) : (
              <Button variant="outline" size="sm" shape="capsule" onClick={() => resetAllThemes()}>
                {t("workspace:appThemes_apply")}
              </Button>
            )}
          </div>
        </div>

        {themes.map((theme) => {
          const app = themeApp(theme);
          const appInstalled = app !== null && isAppInstalled(app, installedAppIds);
          const applied =
            themeMatchesPack(theme, lightTheme, "light") &&
            themeMatchesPack(theme, darkTheme, "dark");
          return (
            <div
              key={theme.id}
              className={cn(
                "flex flex-col gap-3 rounded-lg border p-4 transition-colors",
                applied
                  ? "border-[color:var(--color-border-focus)]"
                  : "border-[color:var(--color-border)]",
              )}
            >
              <ThemePreview theme={theme} variant={previewVariant} />
              <div className="flex flex-1 flex-col gap-1">
                <div className="flex items-center gap-2">
                  <h2 className="text-ui font-medium text-foreground">{theme.name}</h2>
                  <Badge variant="outline" size="sm" className="font-normal text-muted-foreground">
                    {t("workspace:appThemes_from", { value0: app?.name ?? "" })}
                  </Badge>
                </div>
                <p className="text-ui-sm leading-relaxed text-muted-foreground">
                  {theme.description}
                </p>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-1.5 text-ui-xs text-muted-foreground">
                  {app ? (
                    <>
                      <CentralIcon name={app.icon} className="size-3.5" />
                      <span className="truncate">{app.name}</span>
                    </>
                  ) : null}
                </span>
                {applied ? (
                  <Badge variant="success" size="sm" className="font-normal">
                    {t("workspace:appThemes_applied")}
                  </Badge>
                ) : appInstalled ? (
                  <Button
                    variant="outline"
                    size="sm"
                    shape="capsule"
                    onClick={() => {
                      updateThemePack("light", theme.light);
                      updateThemePack("dark", theme.dark);
                    }}
                  >
                    {t("workspace:appThemes_apply")}
                  </Button>
                ) : app ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    shape="capsule"
                    onClick={() => installApp(app.id)}
                  >
                    {t("workspace:appThemes_addApp", { value0: app.name })}
                  </Button>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>

      {themes.length === 0 ? (
        <p className="text-ui-sm text-muted-foreground">
          {t("workspace:appThemes_noResults")} {t("workspace:appThemes_noResultsDescription")}
        </p>
      ) : null}
    </div>
  );
}
