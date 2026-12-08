import { Schema } from "effect";

import {
  boundedTrimmedNonEmptyString,
  EnvironmentId,
  NonNegativeInt,
  TrimmedNonEmptyString,
} from "./baseSchemas";

/** Human-entered names: display name, workspace name, host name. */
export const ACCOUNT_NAME_MAX_LENGTH = 200;
/** A host endpoint URL. Real endpoint origins are tens of characters. */
export const ACCOUNT_ENDPOINT_URL_MAX_LENGTH = 2048;
/** How many endpoints one host may advertise; a real host has a handful. */
export const ACCOUNT_HOST_ENDPOINTS_MAX = 16;
/** A semver-ish app version string. */
export const ACCOUNT_APP_VERSION_MAX_LENGTH = 64;

const AccountNameString = boundedTrimmedNonEmptyString(ACCOUNT_NAME_MAX_LENGTH);
const AccountAppVersionString = boundedTrimmedNonEmptyString(ACCOUNT_APP_VERSION_MAX_LENGTH);

export const AccountHostTransport = Schema.Literals(["lan", "tailscale", "cloudflare"]);
export type AccountHostTransport = typeof AccountHostTransport.Type;

export const AccountHostEndpoint = Schema.Struct({
  url: boundedTrimmedNonEmptyString(ACCOUNT_ENDPOINT_URL_MAX_LENGTH),
  transport: AccountHostTransport,
});
export type AccountHostEndpoint = typeof AccountHostEndpoint.Type;

export const AccountHostPlatform = Schema.Literals(["darwin", "linux", "windows"]);
export type AccountHostPlatform = typeof AccountHostPlatform.Type;

export const AccountHostKind = Schema.Literals(["local", "ssh-managed"]);
export type AccountHostKind = typeof AccountHostKind.Type;

export const AccountHost = Schema.Struct({
  id: TrimmedNonEmptyString,
  environmentId: EnvironmentId,
  name: TrimmedNonEmptyString,
  platform: AccountHostPlatform,
  kind: AccountHostKind,
  endpoints: Schema.Array(AccountHostEndpoint),
  appVersion: Schema.optional(TrimmedNonEmptyString),
  ownerUserId: TrimmedNonEmptyString,
  discoverable: Schema.Boolean,
  linked: Schema.Boolean,
  keyGeneration: NonNegativeInt,
  mine: Schema.optional(Schema.Boolean),
  createdAt: TrimmedNonEmptyString,
  lastSeenAt: TrimmedNonEmptyString,
});
export type AccountHost = typeof AccountHost.Type;

export const UpdateHostRequest = Schema.Struct({
  name: Schema.optional(AccountNameString),
  discoverable: Schema.optional(Schema.Boolean),
  endpoints: Schema.optional(
    Schema.Array(AccountHostEndpoint).check(Schema.isMaxLength(ACCOUNT_HOST_ENDPOINTS_MAX)),
  ),
  appVersion: Schema.optional(AccountAppVersionString),
});
export type UpdateHostRequest = typeof UpdateHostRequest.Type;

export const ReplaceHostEndpointsRequest = Schema.Struct({
  endpoints: Schema.Array(AccountHostEndpoint).check(
    Schema.isMaxLength(ACCOUNT_HOST_ENDPOINTS_MAX),
  ),
  appVersion: Schema.optional(AccountAppVersionString),
});
export type ReplaceHostEndpointsRequest = typeof ReplaceHostEndpointsRequest.Type;

export const ListHostsResponse = Schema.Struct({
  hosts: Schema.Array(AccountHost),
});
export type ListHostsResponse = typeof ListHostsResponse.Type;
