// FILE: customEndpointTools.test.ts
// Purpose: Verifies the custom endpoint workspace tools: read pages files,
//          grep/glob search, writes, edits and patches stay inside the
//          workspace, bash follows the session's policy, and webfetch refuses
//          private addresses.
// Layer: Server provider tests
// Exports: Vitest suites for customEndpointTools.ts

import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import {
  BackgroundShellRegistry,
  customEndpointToolDefinitions,
  executeCustomEndpointTool,
  globToRegExp,
  webfetchUrl,
  type CustomEndpointToolHost,
} from "./customEndpointTools.ts";

let workspace: string;

beforeAll(async () => {
  workspace = await mkdtemp(join(tmpdir(), "fhra-endpoint-unit-"));
});

afterAll(async () => {
  await rm(workspace, { recursive: true, force: true });
});

function host(overrides: Partial<CustomEndpointToolHost> = {}): CustomEndpointToolHost {
  return { cwd: workspace, runtimeMode: "full-access", ...overrides };
}

function toolNames(overrides: Partial<CustomEndpointToolHost> = {}): string[] {
  return customEndpointToolDefinitions(host(overrides)).map((tool) => tool.name);
}

const publicLookup = async (hostname: string): Promise<ReadonlyArray<string>> =>
  hostname === "127.0.0.1" ? ["127.0.0.1"] : ["93.184.216.34"];

describe("customEndpointToolDefinitions", () => {
  const allTools = [
    "read",
    "grep",
    "glob",
    "write",
    "edit",
    "apply_patch",
    "bash",
    "bash_output",
    "webfetch",
  ];

  it("offers every tool in full access", () => {
    expect(toolNames()).toEqual(allTools);
  });

  it("keeps every tool offered when the session requires approval, gated per call", () => {
    expect(toolNames({ runtimeMode: "approval-required" })).toEqual(allTools);
  });

  it("keeps shell and writes offered in a workspace-write sandbox", () => {
    expect(toolNames({ sandboxMode: "workspace-write" })).toEqual(allTools);
  });

  it("withholds writes and bash in a read-only sandbox", () => {
    expect(toolNames({ sandboxMode: "read-only" })).toEqual(["read", "grep", "glob", "webfetch"]);
  });

  it("withholds every tool without a workspace", () => {
    expect(customEndpointToolDefinitions(host({ cwd: "" }))).toEqual([]);
  });
});

describe("executeCustomEndpointTool files", () => {
  it("reads a file with line numbers", async () => {
    await writeFile(join(workspace, "lines.txt"), "alpha\nbeta\n", "utf8");
    const output = await executeCustomEndpointTool(host(), {
      name: "read",
      args: { path: "lines.txt" },
    });
    expect(output).toContain("1: alpha");
    expect(output).toContain("2: beta");
  });

  it("refuses a path outside the workspace", async () => {
    const output = await executeCustomEndpointTool(host(), {
      name: "read",
      args: { path: "../outside.txt" },
    });
    expect(output).toContain("outside the workspace");
  });

  it("writes nested files and edits them", async () => {
    const written = await executeCustomEndpointTool(host(), {
      name: "write",
      args: { path: "nested/edited.txt", content: "one two two" },
    });
    expect(written).toContain("Wrote");
    const edited = await executeCustomEndpointTool(host(), {
      name: "edit",
      args: { path: "nested/edited.txt", oldString: "two", newString: "three", replaceAll: true },
    });
    expect(edited).toContain("2 occurrence");
    expect(await readFile(join(workspace, "nested/edited.txt"), "utf8")).toBe("one three three");
  });

  it("reports an ambiguous edit instead of guessing", async () => {
    await writeFile(join(workspace, "ambiguous.txt"), "same same", "utf8");
    const output = await executeCustomEndpointTool(host(), {
      name: "edit",
      args: { path: "ambiguous.txt", oldString: "same", newString: "other" },
    });
    expect(output).toContain("matches 2 times");
    expect(await readFile(join(workspace, "ambiguous.txt"), "utf8")).toBe("same same");
  });

  it("refuses writes in a read-only sandbox", async () => {
    const output = await executeCustomEndpointTool(host({ sandboxMode: "read-only" }), {
      name: "write",
      args: { path: "blocked.txt", content: "nope" },
    });
    expect(output).toContain("not allowed");
  });
});

describe("executeCustomEndpointTool search", () => {
  beforeAll(async () => {
    await writeFile(join(workspace, "search.ts"), "const Alpha = 1;\nconst beta = 2;\n", "utf8");
    await writeFile(join(workspace, "search.md"), "Alpha in markdown\n", "utf8");
  });

  it("greps with a case-sensitive regular expression", async () => {
    const output = await executeCustomEndpointTool(host(), {
      name: "grep",
      args: { pattern: "Alpha" },
    });
    expect(output).toContain("search.ts:1: const Alpha = 1;");
    expect(output).toContain("search.md:1: Alpha in markdown");
    expect(output).not.toContain("beta");
  });

  it("filters files with include", async () => {
    const output = await executeCustomEndpointTool(host(), {
      name: "grep",
      args: { pattern: "Alpha", include: "*.md" },
    });
    expect(output).toContain("search.md");
    expect(output).not.toContain("search.ts");
  });

  it("ignores case when asked", async () => {
    const output = await executeCustomEndpointTool(host(), {
      name: "grep",
      args: { pattern: "alpha", caseSensitive: false },
    });
    expect(output).toContain("search.ts:1:");
  });

  it("reports an invalid regular expression", async () => {
    const output = await executeCustomEndpointTool(host(), {
      name: "grep",
      args: { pattern: "(" },
    });
    expect(output).toContain("Invalid regular expression");
  });

  it("globs files by pattern", async () => {
    const output = await executeCustomEndpointTool(host(), {
      name: "glob",
      args: { pattern: "search.*" },
    });
    expect(output.split("\n").toSorted()).toEqual(["search.md", "search.ts"]);
  });

  it("matches double-star patterns", () => {
    const matcher = globToRegExp("src/**/*.{ts,tsx}");
    expect(matcher.test("src/a.ts")).toBe(true);
    expect(matcher.test("src/deep/b.tsx")).toBe(true);
    expect(matcher.test("src/a.md")).toBe(false);
  });
});

describe("executeCustomEndpointTool apply_patch", () => {
  it("adds, updates, moves and deletes files in one patch", async () => {
    const output = await executeCustomEndpointTool(host(), {
      name: "apply_patch",
      args: {
        patchText: [
          "*** Begin Patch",
          "*** Add File: patch/added.txt",
          "+first",
          "+second",
          "*** Update File: patch/added.txt",
          "@@",
          " first",
          "-second",
          "+changed",
          "*** Move to: patch/moved.txt",
          "*** Add File: patch/deleted.txt",
          "+temporary",
          "*** Delete File: patch/deleted.txt",
          "*** End Patch",
        ].join("\n"),
      },
    });
    expect(output).toBe(
      [
        "A patch/added.txt",
        "M patch/added.txt -> patch/moved.txt",
        "A patch/deleted.txt",
        "D patch/deleted.txt",
      ].join("\n"),
    );
    expect(await readFile(join(workspace, "patch/moved.txt"), "utf8")).toBe("first\nchanged\n");
  });

  it("reports a hunk that does not match and leaves the file untouched", async () => {
    await writeFile(join(workspace, "patch-unmatched.txt"), "keep me\n", "utf8");
    const output = await executeCustomEndpointTool(host(), {
      name: "apply_patch",
      args: {
        patchText: [
          "*** Begin Patch",
          "*** Update File: patch-unmatched.txt",
          "@@",
          "-missing line",
          "+replacement",
          "*** End Patch",
        ].join("\n"),
      },
    });
    expect(output).toContain("Hunk not found");
    expect(await readFile(join(workspace, "patch-unmatched.txt"), "utf8")).toBe("keep me\n");
  });
});

describe("executeCustomEndpointTool bash", () => {
  it("runs bash in full access", async () => {
    const output = await executeCustomEndpointTool(host(), {
      name: "bash",
      args: { command: "echo from-bash && pwd" },
    });
    expect(output).toContain("exit code: 0");
    expect(output).toContain("from-bash");
  });

  it("refuses bash until the call is approved when the session requires approval", async () => {
    const refused = await executeCustomEndpointTool(host({ runtimeMode: "approval-required" }), {
      name: "bash",
      args: { command: "echo nope" },
    });
    expect(refused).toContain("requires approval");

    const approved = await executeCustomEndpointTool(host({ runtimeMode: "approval-required" }), {
      name: "bash",
      args: { command: "echo approved" },
      approved: true,
    });
    expect(approved).toContain("exit code: 0");
    expect(approved).toContain("approved");
  });

  it("refuses an unapproved write in approval-required mode", async () => {
    const refused = await executeCustomEndpointTool(host({ runtimeMode: "approval-required" }), {
      name: "write",
      args: { path: "approval.txt", content: "gated" },
    });
    expect(refused).toContain("requires approval");
    const approved = await executeCustomEndpointTool(host({ runtimeMode: "approval-required" }), {
      name: "write",
      args: { path: "approval.txt", content: "gated" },
      approved: true,
    });
    expect(approved).toContain("Wrote");
    expect(await readFile(join(workspace, "approval.txt"), "utf8")).toBe("gated");
  });
});

function shellIdOf(started: string): string {
  const match = /Started background command (\S+)/u.exec(started);
  if (!match?.[1]) throw new Error(`no shell id in: ${started}`);
  return match[1];
}

describe("executeCustomEndpointTool background bash", () => {
  const shells = new BackgroundShellRegistry();
  const backgroundHost = (): CustomEndpointToolHost => host({ shells });

  afterEach(() => {
    shells.stopAll();
  });

  it("starts a command in the background and reads its output", async () => {
    const started = await executeCustomEndpointTool(backgroundHost(), {
      name: "bash",
      args: { command: "printf 'one\\ntwo\\n'", background: true },
    });
    const output = await executeCustomEndpointTool(backgroundHost(), {
      name: "bash_output",
      args: { shellId: shellIdOf(started), waitMs: 2_000 },
    });
    expect(output).toContain("one");
    expect(output).toContain("two");
    expect(output).toContain("exited (code 0)");
  });

  it("writes stdin to a running command", async () => {
    const started = await executeCustomEndpointTool(backgroundHost(), {
      name: "bash",
      args: { command: "cat", background: true },
    });
    const output = await executeCustomEndpointTool(backgroundHost(), {
      name: "bash_output",
      args: { shellId: shellIdOf(started), input: "hello\n", waitMs: 500 },
    });
    expect(output).toContain("hello");
    expect(output).toContain("status: running");
  });

  it("stops a running command", async () => {
    const started = await executeCustomEndpointTool(backgroundHost(), {
      name: "bash",
      args: { command: "sleep 30", background: true },
    });
    const output = await executeCustomEndpointTool(backgroundHost(), {
      name: "bash_output",
      args: { shellId: shellIdOf(started), stop: true, waitMs: 3_000 },
    });
    expect(output).toContain("exited");
  });

  it("reports an unknown shell id", async () => {
    const output = await executeCustomEndpointTool(backgroundHost(), {
      name: "bash_output",
      args: { shellId: "missing" },
    });
    expect(output).toContain("Unknown background command");
  });
});

describe("webfetchUrl", () => {
  it("converts an HTML page to markdown", async () => {
    const fetch = vi.fn(
      async () =>
        new Response('<html><body><h1>Title</h1><p>Hello <a href="/x">link</a></p></body></html>', {
          status: 200,
          headers: { "content-type": "text/html" },
        }),
    );
    const output = await webfetchUrl(
      "https://example.com/page",
      { format: "markdown" },
      { fetch, lookup: publicLookup },
    );
    expect(output).toContain("# Title");
    expect(output).toContain("[link](/x)");
  });

  it("refuses a private address", async () => {
    const fetch = vi.fn();
    await expect(
      webfetchUrl(
        "http://localhost:3000/",
        {},
        {
          fetch,
          lookup: async () => ["127.0.0.1"],
        },
      ),
    ).rejects.toThrow(/private or loopback/);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("refuses a non-HTTP URL", async () => {
    await expect(webfetchUrl("file:///etc/passwd", {}, { lookup: publicLookup })).rejects.toThrow(
      /http/,
    );
  });

  it("re-checks the redirect target", async () => {
    const fetch = vi.fn(
      async () =>
        new Response(null, {
          status: 302,
          headers: { location: "http://127.0.0.1:8080/secret" },
        }),
    );
    await expect(
      webfetchUrl("https://example.com/", {}, { fetch, lookup: publicLookup }),
    ).rejects.toThrow(/private or loopback/);
  });
});
