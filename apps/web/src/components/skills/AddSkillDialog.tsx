// FILE: AddSkillDialog.tsx
// Purpose: Install a portable skill from a public GitHub repository: paste the source,
//          preview the fetched SKILL.md, then write it to the Fhra skills folder.
// Layer: Skills UI component
// Exports: AddSkillDialog

import type { ProviderSkillInstallPreview, ProviderSkillSearchResultItem } from "@fhra/contracts";
import { describeErrorMessage } from "@fhra/shared/errorMessages";
import { useId, useState } from "react";

import { useTranslation } from "~/i18n";
import { ensureNativeApi } from "~/nativeApi";

import { Button } from "../ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  dialogFieldLabelClassName,
} from "../ui/dialog";
import { Input } from "../ui/input";
import { Separator } from "../ui/separator";
import { toastManager } from "../ui/toast";

export interface AddSkillDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onInstalled: (name: string) => void;
}

/** State lives inside the popup, so closing the dialog resets the form. */
export function AddSkillDialog({ open, onOpenChange, onInstalled }: AddSkillDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="max-w-lg">
        <AddSkillDialogForm onOpenChange={onOpenChange} onInstalled={onInstalled} />
      </DialogPopup>
    </Dialog>
  );
}

function AddSkillDialogForm({
  onOpenChange,
  onInstalled,
}: {
  onOpenChange: (open: boolean) => void;
  onInstalled: (name: string) => void;
}) {
  const { t } = useTranslation();
  const sourceId = useId();
  const refId = useId();
  const searchId = useId();

  const [searchQuery, setSearchQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] =
    useState<ReadonlyArray<ProviderSkillSearchResultItem> | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [source, setSource] = useState("");
  const [ref, setRef] = useState("");
  const [preview, setPreview] = useState<ProviderSkillInstallPreview | null>(null);
  const [busy, setBusy] = useState<"preview" | "install" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const canSubmit = source.trim().length > 0 && busy === null;

  const readPreview = async (sourceOverride?: string) => {
    const nextSource = (sourceOverride ?? source).trim();
    if (!nextSource || busy !== null) return;
    if (sourceOverride) setSource(sourceOverride);
    setBusy("preview");
    setError(null);
    try {
      const next = await ensureNativeApi().provider.previewSkillInstall({
        source: nextSource,
        ...(ref.trim() ? { ref: ref.trim() } : {}),
      });
      setPreview(next);
    } catch (cause) {
      setError(describeErrorMessage(cause, t("settings:skills_previewFailed")));
    } finally {
      setBusy(null);
    }
  };

  const runSearch = async () => {
    const query = searchQuery.trim();
    if (query.length < 2 || searching) return;
    setSearching(true);
    setSearchError(null);
    try {
      const result = await ensureNativeApi().provider.searchSkills({ query });
      setSearchResults(result.results);
    } catch (cause) {
      setSearchResults(null);
      setSearchError(describeErrorMessage(cause, t("settings:skills_searchFailed")));
    } finally {
      setSearching(false);
    }
  };

  const install = async () => {
    if (!preview || busy !== null) return;
    setBusy("install");
    setError(null);
    try {
      const result = await ensureNativeApi().provider.installSkill({
        source: source.trim(),
        ...(ref.trim() ? { ref: ref.trim() } : {}),
      });
      toastManager.add({
        type: "success",
        title: t("settings:skills_installSuccess", { value0: result.name }),
      });
      onInstalled(result.name);
      onOpenChange(false);
    } catch (cause) {
      setError(describeErrorMessage(cause, t("settings:skills_installFailed")));
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>{t("settings:skills_installFromGitHub")}</DialogTitle>
        <DialogDescription>{t("settings:skills_installFromGitHubDescription")}</DialogDescription>
      </DialogHeader>
      <DialogPanel>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void runSearch();
          }}
          className="flex flex-col gap-2"
        >
          <label htmlFor={searchId} className={dialogFieldLabelClassName}>
            {t("settings:skills_searchSkillsSh")}
          </label>
          <div className="flex items-center gap-2">
            <Input
              id={searchId}
              value={searchQuery}
              onChange={(event) => {
                setSearchQuery(event.currentTarget.value);
                setSearchResults(null);
                setSearchError(null);
              }}
              placeholder={t("settings:skills_searchPlaceholder")}
              autoComplete="off"
              spellCheck={false}
              disabled={searching}
            />
            <Button
              type="submit"
              variant="outline"
              size="sm"
              disabled={searchQuery.trim().length < 2 || searching}
            >
              {searching ? t("settings:skills_searching") : t("settings:skills_searchAction")}
            </Button>
          </div>
          {searchError ? (
            <p role="alert" className="text-ui-sm text-destructive">
              {searchError}
            </p>
          ) : null}
          {searchResults ? (
            searchResults.length === 0 ? (
              <p className="text-ui-sm text-muted-foreground">{t("settings:skills_searchEmpty")}</p>
            ) : (
              <ul className="flex max-h-44 flex-col gap-0.5 overflow-y-auto rounded-xl border border-[color:var(--color-border)] p-1">
                {searchResults.map((result) => (
                  <li key={result.id}>
                    <button
                      type="button"
                      onClick={() => void readPreview(result.id)}
                      className="flex w-full flex-col gap-0.5 rounded-lg px-2.5 py-2 text-left hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
                    >
                      <span className="flex min-w-0 items-baseline justify-between gap-2">
                        <span className="truncate text-ui text-foreground">{result.name}</span>
                        {result.installs !== undefined ? (
                          <span className="shrink-0 text-ui-xs tabular-nums text-muted-foreground">
                            {result.installs.toLocaleString()}
                          </span>
                        ) : null}
                      </span>
                      <span className="truncate text-ui-xs text-muted-foreground">
                        {result.source}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )
          ) : null}
          <p className="text-ui-xs text-muted-foreground">{t("settings:skills_searchHint")}</p>
          <Separator className="my-1" />
        </form>

        <form
          onSubmit={(event) => {
            event.preventDefault();
            void readPreview();
          }}
          className="flex flex-col gap-3"
        >
          <div className="flex flex-col gap-1.5">
            <label htmlFor={sourceId} className={dialogFieldLabelClassName}>
              {t("settings:skills_repository")}
            </label>
            <Input
              id={sourceId}
              value={source}
              onChange={(event) => {
                setSource(event.currentTarget.value);
                setPreview(null);
                setError(null);
              }}
              placeholder={t("settings:skills_repositoryPlaceholder")}
              autoComplete="off"
              spellCheck={false}
              disabled={busy !== null}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={refId} className={dialogFieldLabelClassName}>
              {t("settings:skills_ref")}
            </label>
            <Input
              id={refId}
              value={ref}
              onChange={(event) => {
                setRef(event.currentTarget.value);
                setPreview(null);
                setError(null);
              }}
              placeholder={t("settings:skills_refPlaceholder")}
              autoComplete="off"
              spellCheck={false}
              disabled={busy !== null}
            />
          </div>

          {error ? (
            <p role="alert" className="text-ui-sm text-destructive">
              {error}
            </p>
          ) : null}

          {preview ? (
            <section className="flex flex-col gap-2 rounded-xl border border-[color:var(--color-border)] p-3">
              <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1">
                <span className="text-ui font-medium text-foreground">{preview.name}</span>
                <code className="min-w-0 truncate text-ui-xs text-muted-foreground">
                  {preview.repository}
                  {preview.skillPath === "." ? "" : `/${preview.skillPath}`}
                </code>
              </div>
              {preview.description ? (
                <p className="text-ui-sm leading-relaxed text-muted-foreground">
                  {preview.description}
                </p>
              ) : null}
              <pre className="max-h-56 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-muted p-2.5 text-ui-xs text-foreground">
                {preview.markdown}
              </pre>
              <p className="text-ui-xs text-muted-foreground">
                {preview.installed
                  ? t("settings:skills_alreadyInstalledHint")
                  : t("settings:skills_installDisabledNotice")}
              </p>
            </section>
          ) : null}
        </form>
      </DialogPanel>
      <DialogFooter>
        <Button
          variant="outline"
          onClick={() => {
            if (preview) {
              setPreview(null);
              return;
            }
            onOpenChange(false);
          }}
          disabled={busy !== null}
        >
          {preview ? t("common:app_back") : t("common:form_cancel")}
        </Button>
        {preview ? (
          <Button onClick={() => void install()} disabled={preview.installed || busy !== null}>
            {busy === "install"
              ? t("settings:skills_installLoading")
              : t("settings:skills_installAction")}
          </Button>
        ) : (
          <Button type="button" onClick={() => void readPreview()} disabled={!canSubmit}>
            {busy === "preview"
              ? t("settings:skills_previewLoading")
              : t("settings:skills_previewAction")}
          </Button>
        )}
      </DialogFooter>
    </>
  );
}
