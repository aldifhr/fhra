// FILE: SkillsPanel.tsx
// Purpose: The Skills tab of `/apps`: searchable skill cards grouped by origin, with
//          provider badges, enabled/disabled filters, bulk toggles, and per-skill switches.
// Layer: Skills UI surface section
// Exports: SkillsPanel

import { useMemo, useState } from "react";

import { useTranslation } from "~/i18n";
import { PlusIcon, SkillCubeIcon } from "~/lib/icons";
import { cn } from "~/lib/utils";

import { AddSkillDialog } from "./AddSkillDialog";
import { SkillProviderStack } from "./SkillProviderStack";
import { useSkillsCatalog } from "./useSkillsCatalog";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { CopyTextButton } from "../ui/copyTextButton";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "../ui/empty";
import { SearchInput } from "../ui/search-input";
import { Skeleton } from "../ui/skeleton";
import { Switch } from "../ui/switch";

function SkillCardSkeleton() {
  return (
    <div className="rounded-xl border border-[color:var(--color-border)] p-4">
      <div className="flex items-start gap-3">
        <Skeleton className="size-9 shrink-0 rounded-lg" />
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <Skeleton className="h-3 w-2/3" />
          <Skeleton className="h-2.5 w-full" />
          <Skeleton className="h-2.5 w-4/5" />
        </div>
      </div>
    </div>
  );
}

type SkillFilter = "all" | "enabled" | "disabled";

export function SkillsPanel({
  query,
  onQueryChange,
}: {
  query: string;
  onQueryChange: (query: string) => void;
}) {
  const { t } = useTranslation();
  const [filter, setFilter] = useState<SkillFilter>("all");
  const [addingSkill, setAddingSkill] = useState(false);
  const {
    catalogQuery,
    disabledSkillNames,
    skillSections,
    setSkillEnabled,
    setSkillsEnabled,
    totalSkills,
    enabledSkills,
  } = useSkillsCatalog();
  const fhraSkillsDir = catalogQuery.data?.fhraSkillsDir;

  const normalizedSearch = query.trim().toLowerCase();
  const filteredSections = useMemo(
    () =>
      skillSections
        .map((section) => ({
          ...section,
          groups: section.groups.filter((group) => {
            const enabled = !disabledSkillNames.has(group.key);
            if (filter === "enabled" && !enabled) return false;
            if (filter === "disabled" && enabled) return false;
            if (normalizedSearch.length === 0) return true;
            return (
              group.displayName.toLowerCase().includes(normalizedSearch) ||
              group.primarySkill.name.toLowerCase().includes(normalizedSearch) ||
              group.description.toLowerCase().includes(normalizedSearch) ||
              group.sources.some((source) =>
                source.originInfo.label.toLowerCase().includes(normalizedSearch),
              )
            );
          }),
        }))
        .filter((section) => section.groups.length > 0),
    [disabledSkillNames, filter, normalizedSearch, skillSections],
  );
  const visibleSkillNames = useMemo(
    () =>
      filteredSections.flatMap((section) => section.groups.map((group) => group.primarySkill.name)),
    [filteredSections],
  );
  const visibleEnabledCount = useMemo(
    () =>
      filteredSections.reduce(
        (count, section) =>
          count + section.groups.filter((group) => !disabledSkillNames.has(group.key)).length,
        0,
      ),
    [disabledSkillNames, filteredSections],
  );
  const visibleDisabledCount = visibleSkillNames.length - visibleEnabledCount;

  const statusLabel = catalogQuery.isLoading
    ? t("settings:skills_scanning")
    : t("settings:skillsEnabledOf", {
        enabled: enabledSkills,
        total: totalSkills,
        count: totalSkills,
      });

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <Badge
            variant="outline"
            className="rounded-full px-2 font-normal tracking-normal text-muted-foreground"
          >
            {statusLabel}
          </Badge>
          <div
            className="flex items-center gap-1"
            role="group"
            aria-label={t("settings:skills_filterAll")}
          >
            {(
              [
                ["all", t("settings:skills_filterAll")],
                ["enabled", t("settings:skills_filterEnabled")],
                ["disabled", t("settings:skills_filterDisabled")],
              ] as const
            ).map(([id, label]) => (
              <Button
                key={id}
                variant={filter === id ? "secondary" : "ghost"}
                size="sm"
                shape="capsule"
                aria-pressed={filter === id}
                onClick={() => setFilter(id)}
              >
                {label}
              </Button>
            ))}
          </div>
        </div>
        <div className="flex w-full items-center gap-2 sm:w-auto">
          <div className="w-full max-w-64 flex-1 sm:w-64">
            <SearchInput
              value={query}
              onChange={(event) => onQueryChange(event.currentTarget.value)}
              placeholder={t("common:searchSkills")}
              aria-label={t("common:searchSkills")}
            />
          </div>
          <Button variant="outline" size="sm" onClick={() => setAddingSkill(true)}>
            <PlusIcon className="size-3.5" aria-hidden="true" />
            {t("settings:skills_addSkill")}
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-ui-xs text-muted-foreground">
          {t("settings:skills_showing", { value0: visibleSkillNames.length })}
        </span>
        <div className="flex items-center gap-1.5">
          <Button
            variant="outline"
            size="sm"
            shape="capsule"
            disabled={visibleDisabledCount === 0}
            onClick={() => setSkillsEnabled(visibleSkillNames, true)}
          >
            {t("settings:skills_bulkEnable", { value0: visibleDisabledCount })}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            shape="capsule"
            disabled={visibleEnabledCount === 0}
            onClick={() => setSkillsEnabled(visibleSkillNames, false)}
          >
            {t("settings:skills_bulkDisable", { value0: visibleEnabledCount })}
          </Button>
        </div>
      </div>

      {fhraSkillsDir ? (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[color:var(--color-border)] px-3 py-2.5">
          <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
            <SkillCubeIcon className="size-3.5" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-ui-xs font-medium text-muted-foreground">
              {t("settings:skills_fhraSkillsFolder")}
            </p>
            <code className="block truncate text-ui-sm text-foreground" title={fhraSkillsDir}>
              {fhraSkillsDir}
            </code>
          </div>
          <CopyTextButton
            text={fhraSkillsDir}
            label={t("settings:skills_fhraSkillsFolder")}
            iconOnly
          />
        </div>
      ) : null}

      {catalogQuery.isError ? (
        <Empty className="min-h-72">
          <EmptyMedia variant="icon">
            <SkillCubeIcon aria-hidden="true" />
          </EmptyMedia>
          <EmptyHeader>
            <EmptyTitle>{t("settings:skills_discoveryFailed")}</EmptyTitle>
            <EmptyDescription>
              {t("settings:fhraCouldNotScanTheSkillFoldersRetryAfter")}
            </EmptyDescription>
          </EmptyHeader>
          <Button variant="outline" size="sm" onClick={() => void catalogQuery.refetch()}>
            {t("common:common_retry")}
          </Button>
        </Empty>
      ) : catalogQuery.isLoading ? (
        <div
          role="status"
          aria-label={t("chat:loadingSkills")}
          className="grid gap-3 sm:grid-cols-2"
        >
          {Array.from({ length: 6 }, (_, index) => (
            <SkillCardSkeleton key={index} />
          ))}
        </div>
      ) : totalSkills === 0 ? (
        <Empty className="min-h-72">
          <EmptyMedia variant="icon">
            <SkillCubeIcon aria-hidden="true" />
          </EmptyMedia>
          <EmptyHeader>
            <EmptyTitle>{t("common:plugin_noSkillsFound")}</EmptyTitle>
            <EmptyDescription>{t("settings:addASkillFolderContainingASKILLMdTo")}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : filteredSections.length === 0 ? (
        <Empty className="min-h-72">
          <EmptyMedia variant="icon">
            <SkillCubeIcon aria-hidden="true" />
          </EmptyMedia>
          <EmptyHeader>
            <EmptyTitle>
              {normalizedSearch.length === 0 && filter !== "all"
                ? t("settings:skills_filterEmpty")
                : t("common:noSkillsMatchThisSearch")}
            </EmptyTitle>
            <EmptyDescription>
              {normalizedSearch.length === 0 && filter !== "all"
                ? t("settings:skills_filterEmptyDescription")
                : t("chat:noMatchingSkill")}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <div className="flex flex-col gap-8">
          {filteredSections.map((section) => (
            <section key={section.key} className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-3 px-1">
                <h2 className="text-ui-sm font-medium text-muted-foreground">{section.title}</h2>
                <span className="text-ui-xs tabular-nums text-muted-foreground">
                  {section.groups.length}
                </span>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {section.groups.map((group) => {
                  const enabled = !disabledSkillNames.has(group.key);
                  return (
                    <article
                      key={group.key}
                      className={cn(
                        "flex min-w-0 flex-col rounded-xl border border-[color:var(--color-border)] p-4 transition-colors",
                        enabled
                          ? "bg-[var(--color-background-elevated-primary-opaque)]"
                          : "opacity-70",
                      )}
                    >
                      <div className="flex min-w-0 items-start gap-3">
                        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                          <SkillCubeIcon className="size-4" aria-hidden="true" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex min-w-0 items-center gap-2">
                            <h3 className="truncate text-ui font-medium text-foreground">
                              {group.displayName}
                            </h3>
                            {group.sources.length > 1 ? (
                              <Badge
                                variant="outline"
                                size="sm"
                                title={`${group.sources.length} ${t("settings:copies")}`}
                                aria-label={`${group.sources.length} ${t("settings:copies")}`}
                              >
                                {group.sources.length}
                              </Badge>
                            ) : null}
                          </div>
                          <p className="mt-1 line-clamp-2 text-ui-sm leading-relaxed text-muted-foreground">
                            {group.description}
                          </p>
                        </div>
                        <Switch
                          checked={enabled}
                          onCheckedChange={(checked) =>
                            setSkillEnabled(group.primarySkill.name, Boolean(checked))
                          }
                          aria-label={t("settings:enableTheSkill", {
                            value0: group.displayName,
                          })}
                        />
                      </div>
                      <div className="mt-4 flex min-w-0 items-center gap-2 border-t border-[color:var(--color-border)] pt-3">
                        <SkillProviderStack providers={group.providers} />
                        <span className="min-w-0 truncate text-ui-xs text-muted-foreground">
                          {group.sources
                            .map((source) => source.originInfo.label)
                            .filter((label, index, all) => all.indexOf(label) === index)
                            .join(" · ")}
                        </span>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      <AddSkillDialog
        open={addingSkill}
        onOpenChange={setAddingSkill}
        onInstalled={(name) => {
          // A fetched SKILL.md is untrusted until the user reviews it, so a fresh install
          // starts disabled like any other opt-in skill.
          setSkillEnabled(name, false);
          void catalogQuery.refetch();
        }}
      />
    </div>
  );
}
