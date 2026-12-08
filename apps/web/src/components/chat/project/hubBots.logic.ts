// FILE: hubBots.logic.ts
// Purpose: Pure helpers behind the Hubs panel's bots — the roster edits the
//          "New bot" dialog makes (a bot is a Hub worker role with a name, its
//          instructions and an optional pinned model) and the configure payload
//          that saves them without dropping the rest of the Hub's settings.
// Layer: Chat panel logic
// Exports: HubBotDraft, HUB_BOT_NAME_MAX_CHARS, HUB_BOT_INSTRUCTIONS_MAX_CHARS,
//          HUB_BOT_COUNT_MAX, hubBotRoles, resolveHubBotDraft,
//          resolveHubBotDefaultModel, validateHubBotDraft, addHubBot,
//          updateHubBot, removeHubBot, applyHubBotTemplate,
//          buildHubBotsConfigureInput
// Depends on: the Hub role contracts and the group settings draft builders.

import {
  HUB_ROLE_BRIEF_MAX_LENGTH,
  HUB_ROLE_LABEL_MAX_LENGTH,
  HUB_ROLES_MAX,
  hubRoleIdFromLabel,
  type HubRole,
  type ModelSelection,
  type ProjectAgentConfig,
  type ProjectAgentConfigureInput,
  type ProjectId,
} from "@fhra/contracts";

import {
  buildGroupConfigureInput,
  buildGroupSettingsBaseline,
  modelSelectionsEqual,
} from "../group/groupSettingsDialog.logic";

export const HUB_BOT_NAME_MAX_CHARS = HUB_ROLE_LABEL_MAX_LENGTH;
export const HUB_BOT_INSTRUCTIONS_MAX_CHARS = HUB_ROLE_BRIEF_MAX_LENGTH;
/** The roster carries the coordinator too, so the bots share its ceiling. */
export const HUB_BOT_COUNT_MAX = HUB_ROLES_MAX - 1;

/**
 * The editable surface of one bot. A bot is the worker-facing half of a Hub
 * role: the coordinator binds to `coordinator` roles, and every `worker` role
 * is a bot it can route work to.
 */
export interface HubBotDraft {
  readonly name: string;
  readonly instructions: string;
  readonly modelSelection: ModelSelection;
  readonly readOnly: boolean;
}

/** The hub's bots, in roster order — the coordinator is not one of them. */
export function hubBotRoles(roles: readonly HubRole[]): readonly HubRole[] {
  return roles.filter((role) => role.kind === "worker");
}

/** The model a bot without its own pinned model runs on. */
export function resolveHubBotDefaultModel(input: {
  readonly config: ProjectAgentConfig | null | undefined;
  readonly defaultModelSelection: ModelSelection | null | undefined;
}): ModelSelection | null {
  return input.config?.workerRouting?.modelSelection ?? input.defaultModelSelection ?? null;
}

export function resolveHubBotDraft(input: {
  readonly bot: HubRole;
  readonly defaultModelSelection: ModelSelection;
}): HubBotDraft {
  return {
    name: input.bot.label,
    instructions: input.bot.brief,
    // A bot without a pin follows the Hub's default, which is what the dialog
    // shows as its starting selection.
    modelSelection: input.bot.modelSelection ?? input.defaultModelSelection,
    readOnly: input.bot.readOnly === true,
  };
}

function normalizeName(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

function hasTakenLabel(
  roles: readonly HubRole[],
  draft: HubBotDraft,
  botId: string | null,
): boolean {
  const target = normalizeName(draft.name);
  return hubBotRoles(roles).some(
    (role) => role.id !== botId && normalizeName(role.label) === target,
  );
}

/**
 * Client-side bot check so a bad name surfaces next to the form instead of as a
 * raw server decode failure. The server stays authoritative.
 */
export function validateHubBotDraft(input: {
  readonly roles: readonly HubRole[];
  /** The bot being edited; `null` while creating one. */
  readonly botId: string | null;
  readonly draft: HubBotDraft;
}): string | null {
  const name = input.draft.name.trim();
  if (name.length === 0) return "Give the bot a name.";
  if (name.length > HUB_BOT_NAME_MAX_CHARS) {
    return `A bot name can be at most ${HUB_BOT_NAME_MAX_CHARS} characters.`;
  }
  if (hasTakenLabel(input.roles, input.draft, input.botId)) {
    return `Another bot is already called '${name}'.`;
  }
  if (input.draft.instructions.length > HUB_BOT_INSTRUCTIONS_MAX_CHARS) {
    return `A bot's instructions can be at most ${HUB_BOT_INSTRUCTIONS_MAX_CHARS.toLocaleString("en-US")} characters.`;
  }
  if (input.botId === null && hubBotRoles(input.roles).length >= HUB_BOT_COUNT_MAX) {
    return `A hub can have at most ${HUB_BOT_COUNT_MAX} bots.`;
  }
  return null;
}

/**
 * A bot's role. The model is pinned only when the draft picks one the Hub's
 * thread model default does not already resolve to, so "Use default" keeps
 * following that default instead of freezing today's model.
 */
export function hubBotRoleFromDraft(input: {
  readonly draft: HubBotDraft;
  readonly id: string;
  readonly defaultModelSelection: ModelSelection;
}): HubRole {
  const pinnedModel = modelSelectionsEqual(input.draft.modelSelection, input.defaultModelSelection)
    ? null
    : input.draft.modelSelection;
  return {
    ...(pinnedModel ? { modelSelection: pinnedModel } : {}),
    id: input.id,
    label: input.draft.name.trim().slice(0, HUB_BOT_NAME_MAX_CHARS),
    kind: "worker",
    brief: input.draft.instructions.trim(),
    ...(input.draft.readOnly ? { readOnly: true } : {}),
  };
}

export type HubBotRosterResult =
  | { readonly ok: true; readonly roles: readonly HubRole[] }
  | { readonly ok: false; readonly error: string };

export function addHubBot(input: {
  readonly roles: readonly HubRole[];
  readonly draft: HubBotDraft;
  readonly defaultModelSelection: ModelSelection;
}): HubBotRosterResult {
  const error = validateHubBotDraft({
    roles: input.roles,
    botId: null,
    draft: input.draft,
  });
  if (error) return { ok: false, error };
  const bot = hubBotRoleFromDraft({
    draft: input.draft,
    id: hubRoleIdFromLabel(
      input.draft.name,
      input.roles.map((role) => role.id),
    ),
    defaultModelSelection: input.defaultModelSelection,
  });
  return { ok: true, roles: [...input.roles, bot] };
}

export function updateHubBot(input: {
  readonly roles: readonly HubRole[];
  readonly botId: string;
  readonly draft: HubBotDraft;
  readonly defaultModelSelection: ModelSelection;
}): HubBotRosterResult {
  const existing = input.roles.find((role) => role.id === input.botId);
  if (!existing) return { ok: false, error: "This bot is no longer in the hub's roster." };
  const error = validateHubBotDraft({ roles: input.roles, botId: input.botId, draft: input.draft });
  if (error) return { ok: false, error };
  const next = hubBotRoleFromDraft({
    draft: input.draft,
    id: existing.id,
    defaultModelSelection: input.defaultModelSelection,
  });
  // Fields the dialog does not edit (repository scope, capability ceiling)
  // survive the edit, exactly as the Hub settings save keeps them. The model and
  // the read-only flag are dropped when the draft no longer sets them.
  const { modelSelection: _previousModel, readOnly: _previousReadOnly, ...rest } = existing;
  const updated: HubRole = {
    ...rest,
    label: next.label,
    brief: next.brief,
    ...(next.modelSelection ? { modelSelection: next.modelSelection } : {}),
    ...(next.readOnly ? { readOnly: true } : {}),
  };
  return {
    ok: true,
    roles: input.roles.map((role) => (role.id === input.botId ? updated : role)),
  };
}

export function removeHubBot(input: {
  readonly roles: readonly HubRole[];
  readonly botId: string;
}): readonly HubRole[] {
  return input.roles.filter((role) => role.kind !== "worker" || role.id !== input.botId);
}

/**
 * Applies a full roster template to a hub: the template's bots replace the
 * current workers, and the coordinator stays whatever the hub already had.
 * Overlapping bot ids are replaced in place so a template never duplicates an
 * existing bot. The first template bot may be the coordinator; the hub's own
 * coordinator is kept.
 */
export function applyHubBotTemplate(input: {
  readonly roles: readonly HubRole[];
  readonly template: readonly HubRole[];
}): readonly HubRole[] {
  const coordinator = input.roles.find((role) => role.kind === "coordinator") ?? null;
  const bots: HubRole[] = [];
  for (const candidate of input.template) {
    if (candidate.kind === "coordinator") continue;
    const existing = bots.findIndex((role) => role.id === candidate.id);
    if (existing >= 0) bots[existing] = candidate;
    else bots.push(candidate);
  }
  return coordinator ? [coordinator, ...bots] : bots;
}

/**
 * The configure payload a bot save sends. It is built from the Hub settings
 * baseline, so the goal, the coordinator model, the library and the limits ride
 * along unchanged, and the expected revision keeps a concurrent settings save
 * from being overwritten.
 */
export function buildHubBotsConfigureInput(input: {
  readonly projectId: ProjectId;
  readonly projectName: string;
  readonly requestId: string;
  readonly config: ProjectAgentConfig | null;
  readonly roles: readonly HubRole[];
  readonly defaultModelSelection: ModelSelection;
}): ProjectAgentConfigureInput {
  const baseline = buildGroupSettingsBaseline({
    config: input.config,
    projectName: input.projectName,
    defaultModelSelection: input.defaultModelSelection,
  });
  return buildGroupConfigureInput({
    projectId: input.projectId,
    requestId: input.requestId,
    mode: "edit",
    draft: { ...baseline.draft, roles: input.roles },
    baseline,
    ...(input.config ? { expectedRevision: input.config.revision } : {}),
    projectRemoteName: input.projectName,
  });
}
