// FILE: AppLibraryView.tsx
// Purpose: The `/apps` route: one library surface with Apps, Themes, Fonts, Plugins, and
//          Skills tabs. Apps install from a local catalog (nothing is downloaded); Themes
//          apply theme packs bundled with installed apps; Fonts list every interface and
//          code face with a live preview and apply one to the theme pack; Plugins connect
//          MCP servers and list the plugins each provider already exposes; Skills manage
//          the reusable skill folders discovered across providers.
// Layer: Apps UI route surface
// Exports: AppLibraryView, AppLibraryTab, parseAppLibraryTab

import { useMemo, useState } from "react";

import {
  APP_CATALOG,
  APP_CATEGORY_LABELS,
  canUninstallApp,
  filterApps,
  isAppInstalled,
  type AppCategory,
} from "~/appLibrary.logic";
import { useAppLibraryStore } from "~/appLibraryStore";
import { useTranslation } from "~/i18n";
import { CentralIcon } from "~/lib/central-icons";
import { SearchIcon } from "~/lib/icons";
import { cn } from "~/lib/utils";
import { SkillsPanel } from "../skills/SkillsPanel";
import { LibrarySurface } from "../LibrarySurface";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "../ui/empty";
import { SearchInput } from "../ui/search-input";
import { SurfaceTabBar } from "../ui/surface-tabs";
import { AppFontsPanel } from "./AppFontsPanel";
import { AppPluginsPanel } from "./AppPluginsPanel";
import { AppThemesPanel } from "./AppThemesPanel";

export type AppLibraryTab = "apps" | "themes" | "fonts" | "plugins" | "skills";

export function parseAppLibraryTab(raw: unknown): AppLibraryTab | undefined {
  return raw === "apps" ||
    raw === "themes" ||
    raw === "fonts" ||
    raw === "plugins" ||
    raw === "skills"
    ? raw
    : undefined;
}

const CATEGORIES: readonly AppCategory[] = ["workspace", "design", "productivity", "developer"];
const APPS_PANEL_ID = "app-library-panel";

function AppsGallery({
  query,
  onQueryChange,
}: {
  query: string;
  onQueryChange: (query: string) => void;
}) {
  const { t } = useTranslation();
  const installedAppIds = useAppLibraryStore((state) => state.installedAppIds);
  const toggleApp = useAppLibraryStore((state) => state.toggleApp);
  const [category, setCategory] = useState<AppCategory | null>(null);
  const [installedOnly, setInstalledOnly] = useState(false);

  // Counts follow the query and the installed filter, not the selected category, so a
  // category chip tells how many matches it would show.
  const queryMatches = useMemo(
    () => filterApps(APP_CATALOG, { query, category: null, installedOnly, installedAppIds }),
    [query, installedOnly, installedAppIds],
  );
  const apps = useMemo(
    () =>
      category === null ? queryMatches : queryMatches.filter((app) => app.category === category),
    [category, queryMatches],
  );
  const categoryCounts = useMemo(() => {
    const counts = new Map<AppCategory, number>();
    for (const app of queryMatches) {
      counts.set(app.category, (counts.get(app.category) ?? 0) + 1);
    }
    return counts;
  }, [queryMatches]);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            variant={category === null ? "secondary" : "ghost"}
            size="sm"
            shape="capsule"
            aria-pressed={category === null}
            onClick={() => setCategory(null)}
          >
            {t("workspace:apps_all")}
            <span className="text-ui-xs tabular-nums text-muted-foreground">
              {queryMatches.length}
            </span>
          </Button>
          {CATEGORIES.map((id) => (
            <Button
              key={id}
              variant={category === id ? "secondary" : "ghost"}
              size="sm"
              shape="capsule"
              aria-pressed={category === id}
              onClick={() => setCategory(category === id ? null : id)}
            >
              {t(`workspace:${APP_CATEGORY_LABELS[id]}`)}
              <span className="text-ui-xs tabular-nums text-muted-foreground">
                {categoryCounts.get(id) ?? 0}
              </span>
            </Button>
          ))}
          <Button
            variant={installedOnly ? "secondary" : "ghost"}
            size="sm"
            shape="capsule"
            aria-pressed={installedOnly}
            onClick={() => setInstalledOnly((current) => !current)}
          >
            {t("workspace:apps_filterInstalled")}
          </Button>
        </div>
        <div className="w-full max-w-64 sm:w-64">
          <SearchInput
            value={query}
            onChange={(event) => onQueryChange(event.currentTarget.value)}
            placeholder={t("workspace:apps_searchPlaceholder")}
            aria-label={t("workspace:apps_searchPlaceholder")}
          />
        </div>
      </div>

      {apps.length === 0 ? (
        <Empty className="min-h-64">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <SearchIcon aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>{t("workspace:apps_noResults")}</EmptyTitle>
            <EmptyDescription>{t("workspace:apps_noResultsDescription")}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {apps.map((app) => {
            const installed = isAppInstalled(app, installedAppIds);
            return (
              <li
                key={app.id}
                className="flex min-w-0 flex-col gap-3 rounded-lg border border-[color:var(--color-border)] p-4"
              >
                <div className="flex items-start gap-3">
                  <span
                    className="flex size-10 shrink-0 items-center justify-center rounded-xl"
                    style={{
                      backgroundColor: `color-mix(in srgb, ${app.accent} 14%, transparent)`,
                      color: app.accent,
                    }}
                  >
                    <CentralIcon name={app.icon} className="size-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="truncate text-ui font-medium text-foreground">{app.name}</h2>
                      {app.builtIn ? (
                        <Badge
                          variant="outline"
                          size="sm"
                          className="font-normal text-muted-foreground"
                        >
                          {t("workspace:apps_builtIn")}
                        </Badge>
                      ) : (
                        <Badge
                          variant="outline"
                          size="sm"
                          className="font-normal text-muted-foreground"
                        >
                          {t("workspace:apps_preview")}
                        </Badge>
                      )}
                    </div>
                    <p className="text-ui-xs text-muted-foreground">
                      {t("workspace:apps_publisher", { value0: app.publisher })}
                    </p>
                  </div>
                </div>
                <p className="flex-1 text-ui-sm leading-relaxed text-muted-foreground">
                  {app.tagline}
                </p>
                <div className="flex items-center justify-between gap-2">
                  <Badge variant="outline" size="sm" className="font-normal text-muted-foreground">
                    {t(`workspace:${APP_CATEGORY_LABELS[app.category]}`)}
                  </Badge>
                  {canUninstallApp(app) ? (
                    <Button
                      variant={installed ? "outline" : "secondary"}
                      size="sm"
                      shape="capsule"
                      aria-pressed={installed}
                      onClick={() => toggleApp(app.id)}
                    >
                      {installed ? t("workspace:apps_added") : t("workspace:apps_add")}
                    </Button>
                  ) : (
                    <span
                      className={cn("text-ui-xs text-muted-foreground", installed && "opacity-100")}
                    >
                      {t("workspace:apps_installed")}
                    </span>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export function AppLibraryView({
  tab,
  query,
  onTabChange,
  onQueryChange,
}: {
  tab: AppLibraryTab;
  query: string;
  onTabChange: (tab: AppLibraryTab) => void;
  onQueryChange: (query: string) => void;
}) {
  const { t } = useTranslation();

  return (
    <LibrarySurface path="/apps">
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-6 py-8">
          <header className="flex flex-col gap-5">
            <div className="min-w-0">
              <h1 className="text-xl font-medium tracking-tight text-foreground">
                {t("workspace:apps_title")}
              </h1>
              <p className="mt-1.5 max-w-xl text-ui leading-relaxed text-muted-foreground">
                {tab === "apps"
                  ? t("workspace:apps_subtitle")
                  : tab === "themes"
                    ? t("workspace:appThemes_subtitle")
                    : tab === "fonts"
                      ? t("workspace:fonts_subtitle")
                      : tab === "plugins"
                        ? t("workspace:apps_pluginsSubtitle")
                        : t(
                            "settings:reviewReusableWorkflowsDiscoveredAcrossAllConfiguredProviders",
                          )}
              </p>
            </div>
            <SurfaceTabBar
              label={t("workspace:apps_title")}
              active={tab}
              onSelect={onTabChange}
              panelId={APPS_PANEL_ID}
              tabs={[
                { id: "apps", label: t("workspace:apps_tabApps") },
                { id: "themes", label: t("workspace:apps_tabThemes") },
                { id: "fonts", label: t("workspace:apps_tabFonts") },
                { id: "plugins", label: t("workspace:apps_tabPlugins") },
                { id: "skills", label: t("settings:nav_skills") },
              ]}
            />
          </header>

          <div
            id={APPS_PANEL_ID}
            role="tabpanel"
            aria-labelledby={`${APPS_PANEL_ID}-tab-${tab}`}
            tabIndex={0}
            className="flex flex-col focus-visible:outline-none"
          >
            {tab === "apps" ? (
              <AppsGallery query={query} onQueryChange={onQueryChange} />
            ) : tab === "themes" ? (
              <AppThemesPanel query={query} onQueryChange={onQueryChange} />
            ) : tab === "fonts" ? (
              <AppFontsPanel query={query} onQueryChange={onQueryChange} />
            ) : tab === "plugins" ? (
              <AppPluginsPanel />
            ) : (
              <SkillsPanel query={query} onQueryChange={onQueryChange} />
            )}
          </div>
        </div>
      </div>
    </LibrarySurface>
  );
}
