import type {
  HubRole,
  McpConnector,
  ProjectEntry,
  ProviderAgentDescriptor,
  ProviderArtifactsState,
  ProviderInstanceId,
  ProviderNativeCommandDescriptor,
  ProviderKind,
  ProviderMentionReference,
  ProviderPluginDescriptor,
  ProviderSkillDescriptor,
} from "@fhra/contracts";
import { getAgentMentionAutocompleteAliases } from "@fhra/contracts";
import {
  buildCommandSearchFields,
  buildPluginSearchFields,
  buildSkillSearchFields,
  isInstalledProviderPlugin,
  normalizeProviderDiscoveryText,
  rankProviderDiscoveryItems,
} from "~/lib/providerDiscovery";
import {
  LOCAL_FOLDER_MENTION_NAME,
  matchesLocalFolderMentionShortcut,
} from "~/lib/localFolderMentions";
import { basenameOfPath } from "../file-icons";
import type { ComposerTrigger } from "../composer-logic";
import {
  filterComposerSlashCommands,
  getAvailableComposerSlashCommands,
  getProviderNativeSlashCommandSearchTerms,
  shouldHideProviderNativeCommandFromComposerMenu,
} from "../composerSlashCommands";
import { mcpConnectorMentionPath } from "@fhra/shared/mcpConnectors";

import type { ComposerCommandItem } from "../components/chat/ComposerCommandMenu";
import type { ProviderModelOption } from "../providerModelOptions";
import { getClaudeArtifactCommandNotice } from "../lib/claudeArtifactCommands";
import { compareProvidersByOrder } from "../providerOrdering";
import { t, useTranslation } from "~/i18n";

type ComposerPluginSuggestion = {
  plugin: ProviderPluginDescriptor;
  mention: ProviderMentionReference;
};

export type SearchableModelOption = {
  provider: ProviderKind;
  instanceId: ProviderInstanceId;
  providerLabel: string;
  slug: string;
  name: string;
  searchSlug: string;
  searchName: string;
  searchProvider: string;
  searchUpstreamProvider: string;
};

export function buildHubBotComposerItems(
  roles: readonly HubRole[] | undefined,
  query: string,
  translate: typeof t = t,
): ComposerCommandItem[] {
  return rankProviderDiscoveryItems(
    (roles ?? []).filter((role) => role.kind === "worker"),
    query,
    (role) => [{ value: role.label }, { value: role.id }],
  ).map((role) => ({
    id: `hub-bot:${role.id}`,
    type: "hub-bot" as const,
    botId: role.id,
    label: `@${role.label}`,
    mention: `@${role.label}`,
    description: translate("workspace:hubBotMentionDescription", { value0: role.label }),
  }));
}

export function buildSearchableModelOptions(input: {
  providerOptions: ReadonlyArray<{
    value: ProviderKind;
    label: string;
    instanceId?: ProviderInstanceId | undefined;
  }>;
  modelOptionsByProvider: Record<ProviderKind, ReadonlyArray<ProviderModelOption>>;
  modelOptionsByProviderInstance?:
    | Partial<Record<ProviderInstanceId, ReadonlyArray<ProviderModelOption>>>
    | undefined;
  providerOrder: readonly ProviderKind[];
  hiddenProviders: readonly ProviderKind[];
  protectedProviders: readonly ProviderKind[];
  lockedProvider?: ProviderKind | null;
}): SearchableModelOption[] {
  const hiddenProviderSet = new Set(input.hiddenProviders);
  const protectedProviderSet = new Set(input.protectedProviders);
  return input.providerOptions
    .toSorted((left, right) =>
      compareProvidersByOrder(input.providerOrder, left.value, right.value),
    )
    .filter((option) =>
      input.lockedProvider
        ? option.value === input.lockedProvider
        : protectedProviderSet.has(option.value) || !hiddenProviderSet.has(option.value),
    )
    .flatMap((option) => {
      const instanceId = option.instanceId ?? option.value;
      return (
        input.modelOptionsByProviderInstance?.[instanceId] ??
        input.modelOptionsByProvider[option.value]
      ).map(({ slug, name, upstreamProviderId, upstreamProviderName }) => ({
        provider: option.value,
        instanceId,
        providerLabel: option.label,
        slug,
        name,
        searchSlug: slug.toLowerCase(),
        searchName: name.toLowerCase(),
        searchProvider: option.label.toLowerCase(),
        searchUpstreamProvider: (upstreamProviderName ?? upstreamProviderId ?? "").toLowerCase(),
      }));
    });
}

export function useComposerCommandMenuItems(input: {
  composerTrigger: ComposerTrigger | null;
  provider: ProviderKind;
  providerPlugins: readonly ComposerPluginSuggestion[];
  providerNativeCommands: readonly ProviderNativeCommandDescriptor[];
  providerSkills: readonly ProviderSkillDescriptor[];
  workspaceEntries: readonly ProjectEntry[];
  searchableModelOptions: readonly SearchableModelOption[];
  supportsFastSlashCommand: boolean;
  canOfferCompactCommand: boolean;
  canOfferReviewCommand: boolean;
  canOfferForkCommand: boolean;
  canOfferExportCommand: boolean;
  surfaceAppSlashCommands?: ReadonlySet<string>;
  /** Artifact publishing state reported by provider command discovery. */
  providerArtifacts?: ProviderArtifactsState | undefined;
  dynamicAgents: readonly ProviderAgentDescriptor[];
  /** Bots offered as `@Name` mentions in a Hub coordinator composer. */
  hubBots?: readonly HubRole[] | undefined;
  /** Connected connectors this provider's sessions receive. */
  connectors?: readonly McpConnector[];
}): ComposerCommandItem[] {
  const { t } = useTranslation();

  const {
    composerTrigger,
    provider,
    providerPlugins,
    providerNativeCommands,
    providerSkills,
    workspaceEntries,
    searchableModelOptions,
    supportsFastSlashCommand,
    canOfferCompactCommand,
    canOfferReviewCommand,
    canOfferForkCommand,
    canOfferExportCommand,
    surfaceAppSlashCommands,
    providerArtifacts,
    dynamicAgents,
    hubBots,
    connectors,
  } = input;

  if (!composerTrigger) return [];

  // Keep trigger-specific discovery outside ChatView so the view mostly orchestrates state.
  if (composerTrigger.kind === "mention") {
    const query = normalizeProviderDiscoveryText(composerTrigger.query);

    const agentItems: ComposerCommandItem[] = (() => {
      // Use dynamic agents when available, fallback to static
      if (dynamicAgents.length > 0) {
        return rankProviderDiscoveryItems(dynamicAgents, query, ({ name, displayName }) => [
          { value: name },
          { value: displayName },
        ]).map(({ name, displayName }) => ({
          id: `agent:${provider}:${name}`,
          type: "agent" as const,
          provider,
          alias: name,
          color: "violet" as const,
          label: `@${name}`,
          description: displayName,
        }));
      }
      // Static fallback
      return rankProviderDiscoveryItems(
        getAgentMentionAutocompleteAliases(provider),
        query,
        ({ alias, displayName }) => [{ value: alias }, { value: displayName }],
      ).map(({ alias, displayName, color }) => ({
        id: `agent:${provider}:${alias}`,
        type: "agent" as const,
        provider,
        alias,
        color,
        label: `@${alias}`,
        description: displayName,
      }));
    })();

    const connectorItems = rankProviderDiscoveryItems(connectors ?? [], query, (connector) => [
      { value: connector.name },
      { value: connector.presetId ?? "", weight: 200 },
    ]).map((connector) => ({
      id: `connector:${connector.connectorId}`,
      type: "connector" as const,
      connectorName: connector.name,
      mention: { name: connector.name, path: mcpConnectorMentionPath(connector.serverName) },
      label: connector.name,
      // Host only: some servers keep an API key in the URL path.
      description:
        connector.transport === "stdio" ? connector.command : new URL(connector.url).host,
    }));
    const pluginItems = rankProviderDiscoveryItems(
      providerPlugins.filter(({ plugin }) => isInstalledProviderPlugin(plugin)),
      query,
      ({ plugin }) => buildPluginSearchFields(plugin),
    ).map(({ plugin, mention }) => ({
      id: `plugin:${plugin.id}`,
      type: "plugin" as const,
      plugin,
      mention,
      label: plugin.interface?.displayName ?? plugin.name,
      description: plugin.interface?.shortDescription ?? plugin.source.path,
    }));
    const localRootItems =
      matchesLocalFolderMentionShortcut(composerTrigger.query) && composerTrigger.query !== "/"
        ? [
            {
              id: "local-root",
              type: "local-root" as const,
              label: `@${LOCAL_FOLDER_MENTION_NAME}`,
              description: t("common:browseFoldersOnThisComputer"),
            },
          ]
        : [];
    const pathItems = workspaceEntries.map((entry) => ({
      id: `path:${entry.kind}:${entry.path}`,
      type: "path" as const,
      path: entry.path,
      pathKind: entry.kind,
      label: basenameOfPath(entry.path),
      description: entry.parentPath ?? "",
    }));
    const roleItems = buildHubBotComposerItems(hubBots, composerTrigger.query, t);
    // Mention suggestions ordered by intent: Hub bots first (they route the
    // whole request, and only a Hub coordinator composer feeds them), then
    // connectors, plugins, local context (files/folders), then subagents.
    // Chats are intentionally not offered here.
    return [
      ...roleItems,
      ...connectorItems,
      ...pluginItems,
      ...localRootItems,
      ...pathItems,
      ...agentItems,
    ];
  }

  if (composerTrigger.kind === "slash-command") {
    const query = normalizeProviderDiscoveryText(composerTrigger.query);
    const availableCommands = getAvailableComposerSlashCommands({
      provider,
      supportsFastSlashCommand,
      canOfferCompactCommand,
      canOfferReviewCommand,
      canOfferForkCommand,
      canOfferExportCommand,
      providerNativeCommandNames: providerNativeCommands.map((command) => command.name),
    });
    const visibleAppCommands = surfaceAppSlashCommands
      ? availableCommands.filter((command) => surfaceAppSlashCommands.has(command))
      : availableCommands;
    const visibleAppCommandSet = new Set(visibleAppCommands);
    const builtInItems = filterComposerSlashCommands(composerTrigger.query, visibleAppCommands).map(
      (definition) => ({
        id: `slash:${definition.command}`,
        type: "slash-command" as const,
        command: definition.command,
        label: definition.label,
        description: t(definition.description),
        source: definition.source,
      }),
    );
    const providerCommandItems = providerNativeCommands
      .filter(
        (command) =>
          !shouldHideProviderNativeCommandFromComposerMenu(provider, command.name, {
            availableAppCommands: visibleAppCommandSet,
          }),
      )
      .map((command) => ({
        command,
        aliasFields: getProviderNativeSlashCommandSearchTerms(provider, command.name).map(
          (term) => ({
            value: term,
          }),
        ),
      }));
    const rankedProviderCommandItems = rankProviderDiscoveryItems(
      providerCommandItems,
      query,
      ({ command, aliasFields }) => [...aliasFields, ...buildCommandSearchFields(command)],
    ).map(({ command }) => ({
      id: `provider-command:${provider}:${command.name}`,
      type: "provider-native-command" as const,
      provider,
      command: command.name,
      label: `/${command.name}`,
      description: command.description ?? t("common:runNativeCommand", { value0: provider }),
      notice: getClaudeArtifactCommandNotice(
        {
          provider,
          command: command.name,
          artifacts: providerArtifacts,
        },
        t,
      ),
    }));
    // `/` is the universal picker surface; provider dispatch can adapt the
    // visible slash token to backend-specific skill syntax when needed.
    const skillItems: ComposerCommandItem[] = rankProviderDiscoveryItems(
      providerSkills,
      query,
      buildSkillSearchFields,
    ).map((skill) => ({
      id: `skill:${skill.path}`,
      type: "skill" as const,
      skill,
      label: skill.interface?.displayName ?? skill.name,
      description: skill.interface?.shortDescription ?? skill.description ?? skill.path,
    }));
    return [...builtInItems, ...rankedProviderCommandItems, ...skillItems];
  }

  if (composerTrigger.kind === "skill") {
    const query = normalizeProviderDiscoveryText(composerTrigger.query);
    return rankProviderDiscoveryItems(providerSkills, query, buildSkillSearchFields).map(
      (skill) => ({
        id: `skill:${skill.path}`,
        type: "skill" as const,
        skill,
        label: skill.interface?.displayName ?? skill.name,
        description: skill.interface?.shortDescription ?? skill.description ?? skill.path,
      }),
    );
  }

  return rankProviderDiscoveryItems(searchableModelOptions, composerTrigger.query, (option) => [
    { value: option.name },
    { value: option.slug },
    { value: option.searchName },
    { value: option.searchSlug },
    { value: option.providerLabel, weight: 200 },
    { value: option.searchProvider, weight: 200 },
    { value: option.searchUpstreamProvider, weight: 200 },
  ]).map(({ provider, instanceId, providerLabel, slug, name }) => ({
    id: `model:${instanceId}:${slug}`,
    type: "model" as const,
    provider,
    instanceId,
    model: slug,
    label: name,
    description: `${providerLabel} · ${slug}`,
  }));
}
