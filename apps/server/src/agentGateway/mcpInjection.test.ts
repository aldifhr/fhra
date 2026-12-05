import { assert, describe, it } from "@effect/vitest";

import {
  configHasTomlTableHeader,
  extractManagedCodexConfigSection,
  mergeShellEnvPolicyExclude,
  FHRA_MANAGED_CODEX_CONFIG_BEGIN,
  FHRA_MANAGED_CODEX_CONFIG_END,
} from "../codexProcessEnv.ts";
import {
  buildAcpFhraMcpServers,
  buildClaudeMcpServers,
  buildCodexMcpConfigToml,
  buildCodexMcpThreadConfig,
  buildOpenCodeConnectorMcpServers,
  buildOpenCodeMcpServer,
  callAgentGatewayMcpTool,
  listAgentGatewayMcpTools,
  FHRA_AGENT_GATEWAY_TOKEN_ENV,
} from "./mcpInjection.ts";

const connection = {
  url: "http://127.0.0.1:3773/mcp",
  bearerToken: "sagw_abc.def",
};

const stdioProxy = {
  command: "/usr/local/bin/node",
  args: ["/state/agent-gateway-mcp-proxy.mjs"],
};

describe("agent gateway MCP injection", () => {
  it("builds a codex config block that references the token env var, not the token", () => {
    const block = buildCodexMcpConfigToml(connection.url);
    assert.include(block, "[mcp_servers.fhra]");
    assert.include(block, `url = "${connection.url}"`);
    assert.include(block, `bearer_token_env_var = "${FHRA_AGENT_GATEWAY_TOKEN_ENV}"`);
    assert.notInclude(block, connection.bearerToken);
  });

  it("merges the token exclusion into a user-defined shell environment policy", () => {
    const withExclude = [
      "[shell_environment_policy]",
      'exclude = ["AWS_*"]',
      "",
      "[model]",
      'name = "gpt-5.5"',
    ].join("\n");
    const merged = mergeShellEnvPolicyExclude(withExclude, FHRA_AGENT_GATEWAY_TOKEN_ENV);
    assert.include(merged, `exclude = ["${FHRA_AGENT_GATEWAY_TOKEN_ENV}", "AWS_*"]`);

    // Idempotent: the var is not added twice.
    assert.equal(mergeShellEnvPolicyExclude(merged, FHRA_AGENT_GATEWAY_TOKEN_ENV), merged);

    // A policy table without an exclude key gains one.
    const withoutExclude = ["[shell_environment_policy]", 'inherit = "core"'].join("\n");
    const gained = mergeShellEnvPolicyExclude(withoutExclude, FHRA_AGENT_GATEWAY_TOKEN_ENV);
    assert.include(gained, `exclude = ["${FHRA_AGENT_GATEWAY_TOKEN_ENV}"]`);
    assert.include(gained, 'inherit = "core"');

    // No policy table: unchanged (the managed section appends its own).
    assert.equal(
      mergeShellEnvPolicyExclude('[model]\nname = "gpt-5.5"', FHRA_AGENT_GATEWAY_TOKEN_ENV),
      '[model]\nname = "gpt-5.5"',
    );
  });

  it("ignores commented and unrelated token references when merging shell exclusions", () => {
    const commentedExample = [
      "[shell_environment_policy]",
      `# exclude = ["${FHRA_AGENT_GATEWAY_TOKEN_ENV}"]`,
      'exclude = ["AWS_*"]',
    ].join("\n");
    const mergedCommentedExample = mergeShellEnvPolicyExclude(
      commentedExample,
      FHRA_AGENT_GATEWAY_TOKEN_ENV,
    );
    assert.include(
      mergedCommentedExample,
      `exclude = ["${FHRA_AGENT_GATEWAY_TOKEN_ENV}", "AWS_*"]`,
    );

    const unrelatedString = [
      "[shell_environment_policy]",
      `note = "keep ${FHRA_AGENT_GATEWAY_TOKEN_ENV} private"`,
      'exclude = ["AWS_*"]',
    ].join("\n");
    const mergedUnrelatedString = mergeShellEnvPolicyExclude(
      unrelatedString,
      FHRA_AGENT_GATEWAY_TOKEN_ENV,
    );
    assert.include(mergedUnrelatedString, `exclude = ["${FHRA_AGENT_GATEWAY_TOKEN_ENV}", "AWS_*"]`);
  });

  it("recognizes only active exact entries in multiline shell exclusion arrays", () => {
    const existing = [
      "[shell_environment_policy]",
      "exclude = [",
      '  "AWS_*",',
      `  "${FHRA_AGENT_GATEWAY_TOKEN_ENV}",`,
      "]",
    ].join("\n");
    assert.equal(mergeShellEnvPolicyExclude(existing, FHRA_AGENT_GATEWAY_TOKEN_ENV), existing);

    const tokenOnlyInComment = [
      "[shell_environment_policy]",
      "exclude = [",
      `  # "${FHRA_AGENT_GATEWAY_TOKEN_ENV}",`,
      '  "AWS_*",',
      "]",
    ].join("\n");
    const merged = mergeShellEnvPolicyExclude(tokenOnlyInComment, FHRA_AGENT_GATEWAY_TOKEN_ENV);
    assert.include(merged, `exclude = ["${FHRA_AGENT_GATEWAY_TOKEN_ENV}",`);
  });

  it("detects real TOML table headers, ignoring comments and strings", () => {
    assert.isTrue(configHasTomlTableHeader('[mcp_servers.fhra]\nurl = "x"', "[mcp_servers.fhra]"));
    assert.isTrue(
      configHasTomlTableHeader("  [mcp_servers.fhra]  # managed", "[mcp_servers.fhra]"),
    );
    assert.isTrue(
      configHasTomlTableHeader("  [ mcp_servers.fhra ]  # managed", "[mcp_servers.fhra]"),
    );
    assert.isTrue(configHasTomlTableHeader("  [ mcp_servers . fhra ]", "[mcp_servers.fhra]"));
    assert.isTrue(configHasTomlTableHeader('[mcp_servers."fhra"]', "[mcp_servers.fhra]"));
    assert.isTrue(configHasTomlTableHeader("['mcp_servers'.'fhra']", "[mcp_servers.fhra]"));
    assert.isTrue(configHasTomlTableHeader('[mcp_servers."syn\\u0061ra"]', "[mcp_servers.fhra]"));
    assert.isTrue(
      configHasTomlTableHeader('["shell_environment_policy"]', "[shell_environment_policy]"),
    );
    assert.isFalse(configHasTomlTableHeader('["mcp_servers.fhra"]', "[mcp_servers.fhra]"));
    assert.isFalse(configHasTomlTableHeader('[mcp_servers."syn\\qara"]', "[mcp_servers.fhra]"));
    // A commented-out example block must not count as the table being present.
    assert.isFalse(configHasTomlTableHeader("# [mcp_servers.fhra]", "[mcp_servers.fhra]"));
    assert.isFalse(
      configHasTomlTableHeader('note = "see [mcp_servers.fhra] docs"', "[mcp_servers.fhra]"),
    );
  });

  it("round-trips the managed section through the overlay markers", () => {
    const section = buildCodexMcpConfigToml(connection.url);
    const overlayConfig = [
      '[model]\nname = "gpt-5.5"',
      "",
      FHRA_MANAGED_CODEX_CONFIG_BEGIN,
      section,
      FHRA_MANAGED_CODEX_CONFIG_END,
      "",
    ].join("\n");
    // A rewrite without appendConfigToml recovers the block so concurrent env
    // preps (version checks, text generation) don't strip the session's MCP entry.
    assert.equal(extractManagedCodexConfigSection(overlayConfig), section);
    assert.isUndefined(extractManagedCodexConfigSection('[model]\nname = "gpt-5.5"\n'));
  });

  it("builds a claude http server entry with the bearer header", () => {
    const servers = buildClaudeMcpServers(connection);
    assert.deepEqual(servers, {
      fhra: {
        type: "http",
        url: connection.url,
        headers: { Authorization: `Bearer ${connection.bearerToken}` },
      },
    });
  });

  it("builds an authenticated OpenCode remote MCP config with OAuth disabled", () => {
    assert.deepEqual(buildOpenCodeMcpServer(connection), {
      type: "remote",
      url: connection.url,
      enabled: true,
      headers: { Authorization: `Bearer ${connection.bearerToken}` },
      oauth: false,
    });
  });

  it("loads and invokes the canonical gateway catalog for native-tool providers", async () => {
    const requests: Array<{ readonly authorization: string | null; readonly body: unknown }> = [];
    const fetch = async (_input: string | URL | Request, init?: RequestInit) => {
      const body: unknown = JSON.parse(String(init?.body));
      requests.push({
        authorization: new Headers(init?.headers).get("Authorization"),
        body,
      });
      const request = body as { readonly id: string; readonly method: string };
      return Response.json({
        jsonrpc: "2.0",
        id: request.id,
        result:
          request.method === "tools/list"
            ? {
                tools: [
                  {
                    name: "fhra_list_threads",
                    description: "List Fhra threads.",
                    inputSchema: { type: "object", properties: {} },
                  },
                ],
              }
            : { content: [{ type: "text", text: "ok" }] },
      });
    };

    assert.deepEqual(await listAgentGatewayMcpTools({ connection, fetch }), [
      {
        name: "fhra_list_threads",
        description: "List Fhra threads.",
        inputSchema: { type: "object", properties: {} },
      },
    ]);
    assert.deepEqual(
      await callAgentGatewayMcpTool({
        connection,
        name: "fhra_list_threads",
        arguments: { limit: 2 },
        fetch,
      }),
      { content: [{ type: "text", text: "ok" }] },
    );
    assert.deepEqual(
      requests.map((request) => request.authorization),
      [`Bearer ${connection.bearerToken}`, `Bearer ${connection.bearerToken}`],
    );
    assert.deepEqual((requests[1]?.body as { readonly params: unknown }).params, {
      name: "fhra_list_threads",
      arguments: { limit: 2 },
    });
  });

  it("uses the ACP http transport when the agent advertises support", () => {
    const servers = buildAcpFhraMcpServers({
      connection,
      initializeResult: { agentCapabilities: { mcpCapabilities: { http: true } } },
      stdioProxy,
    });
    assert.deepEqual(servers, [
      {
        type: "http",
        name: "fhra",
        url: connection.url,
        headers: [{ name: "Authorization", value: `Bearer ${connection.bearerToken}` }],
      },
    ]);
  });

  it("falls back to a Node-mode stdio proxy when http is not advertised", () => {
    const servers = buildAcpFhraMcpServers({
      connection,
      initializeResult: {},
      stdioProxy,
    });
    assert.deepEqual(servers, [
      {
        name: "fhra",
        command: stdioProxy.command,
        args: stdioProxy.args,
        env: [
          { name: "FHRA_AGENT_GATEWAY_URL", value: connection.url },
          { name: FHRA_AGENT_GATEWAY_TOKEN_ENV, value: connection.bearerToken },
          { name: "ELECTRON_RUN_AS_NODE", value: "1" },
        ],
      },
    ]);
  });
});

describe("connector injection", () => {
  const withConnectors = {
    ...connection,
    connectors: [
      {
        name: "supabase_connector",
        url: "http://127.0.0.1:3773/mcp/connectors/mcp_conn_1",
      },
    ],
  };
  const authorization = `Bearer ${connection.bearerToken}`;

  it("adds connector proxies to Claude next to fhra, with the session bearer", () => {
    assert.deepEqual(buildClaudeMcpServers(withConnectors), {
      fhra: { type: "http", url: connection.url, headers: { Authorization: authorization } },
      supabase_connector: {
        type: "http",
        url: "http://127.0.0.1:3773/mcp/connectors/mcp_conn_1",
        headers: { Authorization: authorization },
      },
    });
  });

  it("adds connector proxies only to Codex's per-thread config", () => {
    assert.deepEqual(buildCodexMcpThreadConfig(withConnectors), {
      mcp_servers: {
        fhra: { url: connection.url, http_headers: { Authorization: authorization } },
        supabase_connector: {
          url: "http://127.0.0.1:3773/mcp/connectors/mcp_conn_1",
          http_headers: { Authorization: authorization },
        },
      },
    });
    assert.notInclude(buildCodexMcpConfigToml(connection.url, "thread"), "connector");
  });

  it("adds connectors using the transport advertised by ACP agents", () => {
    const http = buildAcpFhraMcpServers({
      connection: withConnectors,
      initializeResult: { agentCapabilities: { mcpCapabilities: { http: true } } },
      stdioProxy,
    });
    assert.deepEqual(
      http.map((server) => server.name),
      ["fhra", "supabase_connector"],
    );
    const stdio = buildAcpFhraMcpServers({
      connection: withConnectors,
      initializeResult: {},
      stdioProxy,
    });
    assert.deepEqual(
      stdio.map((server) => server.name),
      ["fhra", "supabase_connector"],
    );
  });

  it("builds OpenCode remote entries for connectors with OAuth disabled", () => {
    assert.deepEqual(buildOpenCodeConnectorMcpServers(withConnectors), [
      {
        name: "supabase_connector",
        config: {
          type: "remote",
          url: "http://127.0.0.1:3773/mcp/connectors/mcp_conn_1",
          enabled: true,
          headers: { Authorization: authorization },
          oauth: false,
        },
      },
    ]);
    assert.deepEqual(buildOpenCodeConnectorMcpServers(connection), []);
  });
});
