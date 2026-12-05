// FILE: skillInstall.test.ts
// Purpose: Verifies GitHub source parsing (traversal and host rejection), name derivation
//          from SKILL.md frontmatter, and the on-disk install layout plus overwrite refusal.
// Layer: Server provider tests

import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { access, readFile } from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";

import type { ProviderSkillInstallPreview } from "@fhra/contracts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  buildSkillPreview,
  parseSkillSource,
  selectSkillPath,
  writeInstalledSkill,
} from "./skillInstall.ts";

describe("parseSkillSource", () => {
  it("accepts owner/repo with a skill folder", () => {
    expect(parseSkillSource("anthropics/skills/pdf")).toEqual({
      owner: "anthropics",
      repo: "skills",
      path: "pdf",
      ref: undefined,
    });
  });

  it("accepts a repository root and strips a clone suffix", () => {
    expect(parseSkillSource("https://github.com/vercel-labs/skills.git")).toEqual({
      owner: "vercel-labs",
      repo: "skills",
      path: "",
      ref: undefined,
    });
  });

  it("reads the ref and folder from a tree URL", () => {
    expect(parseSkillSource("https://github.com/owner/repo/tree/main/skills/foo")).toEqual({
      owner: "owner",
      repo: "repo",
      path: "skills/foo",
      ref: "main",
    });
  });

  it("treats a blob SKILL.md link as its folder", () => {
    expect(parseSkillSource("https://github.com/owner/repo/blob/v1.2.0/foo/SKILL.md")).toEqual({
      owner: "owner",
      repo: "repo",
      path: "foo",
      ref: "v1.2.0",
    });
  });

  it("prefers an explicit ref over the URL segment", () => {
    const parsed = parseSkillSource("https://github.com/owner/repo/tree/main/foo", "dev");
    expect(parsed.ref).toBe("dev");
    expect(parsed.path).toBe("foo");
  });

  it("maps a skills.sh directory link to owner/repo/skill", () => {
    expect(parseSkillSource("https://www.skills.sh/anthropics/skills/pdf")).toEqual({
      owner: "anthropics",
      repo: "skills",
      path: "pdf",
      ref: undefined,
    });
    expect(
      parseSkillSource("https://skills.sh/vercel-labs/agent-skills/vercel-react-native-skills"),
    ).toEqual({
      owner: "vercel-labs",
      repo: "agent-skills",
      path: "vercel-react-native-skills",
      ref: undefined,
    });
  });

  it("accepts a skills.sh link to a repository root", () => {
    expect(parseSkillSource("https://skills.sh/owner/repo")).toEqual({
      owner: "owner",
      repo: "repo",
      path: "",
      ref: undefined,
    });
  });

  it("does not read tree or blob as a ref in a skills.sh link", () => {
    expect(parseSkillSource("https://skills.sh/owner/repo/tree")).toMatchObject({
      path: "tree",
      ref: undefined,
    });
  });

  it("rejects non-GitHub hosts and traversal", () => {
    expect(() => parseSkillSource("https://gitlab.com/owner/repo")).toThrow(/github\.com/);
    expect(() => parseSkillSource("owner/repo/../../etc")).toThrow(/not supported/);
    expect(() => parseSkillSource("owner/..")).toThrow(/not a valid GitHub repository/);
    expect(() => parseSkillSource("owner/re po")).toThrow(/not a valid GitHub repository/);
    expect(() => parseSkillSource("")).toThrow(/Enter a GitHub/);
    expect(() => parseSkillSource("owner")).toThrow(/owner\/repo/);
  });
});

describe("selectSkillPath", () => {
  const paths = [
    "skills/react-native-skills/SKILL.md",
    "skills/pdf/SKILL.md",
    "plugins/office/skills/pdf-forms/SKILL.md",
  ];

  it("matches an exact skill folder", () => {
    expect(selectSkillPath(paths, "skills/pdf", "owner/repo")).toBe("skills/pdf/SKILL.md");
  });

  it("matches a unique skills.sh name that ends with the folder name", () => {
    expect(selectSkillPath(paths, "vercel-react-native-skills", "vercel-labs/agent-skills")).toBe(
      "skills/react-native-skills/SKILL.md",
    );
  });

  it("reports when no skill folder matches", () => {
    expect(() => selectSkillPath(paths, "missing", "owner/repo")).toThrow(/No SKILL\.md found/);
  });

  it("asks the reader to choose when several folders share the suffix", () => {
    const ambiguous = ["skills/native-skills/SKILL.md", "skills/react-native-skills/SKILL.md"];
    expect(() => selectSkillPath(ambiguous, "vercel-react-native-skills", "owner/repo")).toThrow(
      /Found 2 skills matching owner\/repo\/vercel-react-native-skills/,
    );
  });
});

describe("buildSkillPreview", () => {
  it("reads name and description from frontmatter", () => {
    const markdown = [
      "---",
      "name: pdf",
      "description: Work with PDF files.",
      "---",
      "",
      "# PDF",
    ].join("\n");
    expect(buildSkillPreview(markdown, { path: "document-skills/pdf", repo: "skills" })).toEqual({
      name: "pdf",
      description: "Work with PDF files.",
      markdown,
    });
  });

  it("falls back to the folder name and metadata description", () => {
    const markdown = ["---", "metadata:", "  short-description: Short.", "---", "Body"].join("\n");
    expect(buildSkillPreview(markdown, { path: "skills/release-notes", repo: "skills" })).toEqual({
      name: "release-notes",
      description: "Short.",
      markdown,
    });
  });

  it("normalizes a display name into a folder-safe name", () => {
    expect(buildSkillPreview("---\nname: PDF Tools\n---\n", { path: "", repo: "tools" }).name).toBe(
      "pdf-tools",
    );
  });

  it("rejects names that cannot be a folder", () => {
    expect(() => buildSkillPreview("---\nname: 100%!\n---\n", { path: "", repo: "tools" })).toThrow(
      /skill name/,
    );
  });
});

describe("writeInstalledSkill", () => {
  let root: string;
  let baseDir: string;

  const preview: ProviderSkillInstallPreview = {
    name: "pdf",
    description: "Work with PDF files.",
    repository: "anthropics/skills",
    skillPath: "document-skills/pdf",
    sourceUrl: "https://github.com/anthropics/skills/blob/HEAD/document-skills/pdf/SKILL.md",
    markdown: "---\nname: pdf\n---\n# PDF\n",
    installed: false,
  };

  beforeEach(() => {
    root = mkdtempSync(path.join(os.tmpdir(), "fhra-skill-install-"));
    baseDir = path.join(root, "fhra");
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it("writes SKILL.md and provenance into the portable skills folder", async () => {
    const result = await writeInstalledSkill({ baseDir, preview });

    expect(result).toEqual({ name: "pdf", directory: path.join(baseDir, "skills", "pdf") });
    expect(readFileSync(path.join(result.directory, "SKILL.md"), "utf-8")).toBe(preview.markdown);
    const provenance = JSON.parse(
      await readFile(path.join(result.directory, ".fhra-skill.json"), "utf-8"),
    ) as Record<string, unknown>;
    expect(provenance).toMatchObject({
      name: "pdf",
      repository: "anthropics/skills",
      skillPath: "document-skills/pdf",
      sourceUrl: preview.sourceUrl,
    });
    expect(typeof provenance.installedAt).toBe("string");
  });

  it("refuses to overwrite an installed skill", async () => {
    await writeInstalledSkill({ baseDir, preview });
    await expect(writeInstalledSkill({ baseDir, preview })).rejects.toThrow(/already installed/);
  });

  it("rejects a name that would escape the skills folder", async () => {
    await expect(
      writeInstalledSkill({ baseDir, preview: { ...preview, name: "../evil" } }),
    ).rejects.toThrow(/not a valid skill folder name/);
    await expect(access(path.join(baseDir, "evil"))).rejects.toThrow();
  });
});
