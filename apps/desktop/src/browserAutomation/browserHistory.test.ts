import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { BrowserHistoryStore, normalizeBrowserHistoryUrl } from "./browserHistory";

const homes: string[] = [];

afterEach(async () => {
  for (const home of homes.splice(0)) await rm(home, { recursive: true, force: true });
});

async function fixture() {
  const home = await mkdtemp(join(tmpdir(), "fhra-browser-history-"));
  homes.push(home);
  return { home, file: join(home, "visit-history.jsonl") };
}

describe("normalizeBrowserHistoryUrl", () => {
  it("keeps the page identity while dropping credentials, hash and query values", () => {
    expect(
      normalizeBrowserHistoryUrl(
        "https://user:pass@docs.example.test/path?token=secret&next=/a#section",
      ),
    ).toBe("https://docs.example.test/path?token=%5Bredacted%5D&next=%5Bredacted%5D");
  });

  it("rejects non-http schemes and empty input", () => {
    expect(normalizeBrowserHistoryUrl("file:///etc/passwd")).toBeNull();
    expect(normalizeBrowserHistoryUrl("javascript:alert(1)")).toBeNull();
    expect(normalizeBrowserHistoryUrl("")).toBeNull();
  });
});

describe("BrowserHistoryStore", () => {
  it("deduplicates an immediate repeat and returns newest visits first", async () => {
    const { file } = await fixture();
    const store = new BrowserHistoryStore(file);
    await store.record({ url: "https://a.example.test/one", title: "One", threadId: "t1" });
    await store.record({ url: "https://a.example.test/one", title: "One again", threadId: "t1" });
    await store.record({ url: "https://b.example.test/two", title: "Two", threadId: "t2" });

    const result = await store.search({ limit: 10 });
    expect(result.entries.map(({ title }) => title)).toEqual(["Two", "One"]);
    expect(result.truncated).toBe(false);
  });

  it("filters by title or url and reports truncation", async () => {
    const { file } = await fixture();
    const store = new BrowserHistoryStore(file);
    await store.record({ url: "https://a.example.test/one", title: "Alpha", threadId: "t1" });
    await store.record({ url: "https://b.example.test/two", title: "Beta", threadId: "t1" });
    await store.record({ url: "https://c.example.test/three", title: "Gamma", threadId: "t1" });

    expect((await store.search({ query: "beta", limit: 10 })).entries).toHaveLength(1);
    expect((await store.search({ query: "c.example", limit: 10 })).entries).toHaveLength(1);
    const limited = await store.search({ limit: 2 });
    expect(limited.entries).toHaveLength(2);
    expect(limited.truncated).toBe(true);
  });

  it("survives corrupt lines and a reopen", async () => {
    const { file } = await fixture();
    const first = new BrowserHistoryStore(file);
    await first.record({ url: "https://a.example.test/one", title: "One", threadId: "t1" });
    const raw = await readFile(file, "utf8");
    await writeFile(file, `${raw}{not json}\n`, "utf8");

    const reopened = new BrowserHistoryStore(file);
    const result = await reopened.search({ limit: 10 });
    expect(result.entries.map(({ title }) => title)).toEqual(["One"]);
  });

  it("falls back to the hostname when the title is blank", async () => {
    const { file } = await fixture();
    const store = new BrowserHistoryStore(file);
    await store.record({ url: "https://docs.example.test/page", title: "   ", threadId: "t1" });
    expect((await store.search({ limit: 1 })).entries[0]?.title).toBe("docs.example.test");
  });
});
