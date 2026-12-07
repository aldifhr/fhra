import { describe, expect, it } from "vitest";
import { Schema } from "effect";

import {
  ACCOUNT_ENDPOINT_URL_MAX_LENGTH,
  ACCOUNT_NAME_MAX_LENGTH,
  AccountHost,
  AccountHostEndpoint,
  UpdateHostRequest,
} from "./account";

const decodeAccountHost = Schema.decodeUnknownSync(AccountHost);

function hostPayload(overrides: Record<string, unknown> = {}) {
  return {
    id: "host_1",
    environmentId: "env-1",
    name: "My Laptop",
    platform: "darwin",
    kind: "local",
    endpoints: [],
    ownerUserId: "user_1",
    discoverable: true,
    linked: true,
    keyGeneration: 2,
    createdAt: "2026-08-01T00:00:00.000Z",
    lastSeenAt: "2026-08-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("AccountHostEndpoint", () => {
  it("rejects an invalid transport literal", () => {
    expect(() =>
      Schema.decodeUnknownSync(AccountHostEndpoint)({
        url: "https://example.com",
        transport: "vpn",
      }),
    ).toThrow();
  });

  it("bounds each endpoint URL", () => {
    const prefix = "https://";
    const atLimit = `${prefix}${"a".repeat(ACCOUNT_ENDPOINT_URL_MAX_LENGTH - prefix.length)}`;
    expect(
      Schema.decodeUnknownSync(AccountHostEndpoint)({ url: atLimit, transport: "lan" }).url,
    ).toHaveLength(ACCOUNT_ENDPOINT_URL_MAX_LENGTH);
    expect(() =>
      Schema.decodeUnknownSync(AccountHostEndpoint)({ url: `${atLimit}a`, transport: "lan" }),
    ).toThrow();
  });
});

describe("UpdateHostRequest", () => {
  it("bounds the host name", () => {
    const decode = Schema.decodeUnknownSync(UpdateHostRequest);
    expect(decode({ name: "a".repeat(ACCOUNT_NAME_MAX_LENGTH) }).name).toHaveLength(
      ACCOUNT_NAME_MAX_LENGTH,
    );
    expect(() => decode({ name: "a".repeat(ACCOUNT_NAME_MAX_LENGTH + 1) })).toThrow();
  });
});

describe("AccountHost", () => {
  it("requires ownership and link state after the keypair cutover", () => {
    expect(decodeAccountHost(hostPayload())).toMatchObject({
      ownerUserId: "user_1",
      discoverable: true,
      linked: true,
      keyGeneration: 2,
    });
    const { ownerUserId: _omitted, ...withoutOwner } = hostPayload();
    expect(() => decodeAccountHost(withoutOwner)).toThrow();
  });

  it("rejects the retired public endpoint transport", () => {
    expect(() =>
      decodeAccountHost(
        hostPayload({ endpoints: [{ url: "https://relay.example.com", transport: "public" }] }),
      ),
    ).toThrow();
  });
});
