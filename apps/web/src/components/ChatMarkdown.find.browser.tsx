// FILE: ChatMarkdown.find.browser.tsx
// Purpose: Browser regression for parse-free in-thread find decoration updates.
// Layer: Vitest browser tests

import { memo, useState } from "react";
import { page } from "vitest/browser";
import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";

const streamdownRender = vi.hoisted(() => vi.fn());

// Keeps the renderer's own memo boundary: changing only the find query hands it
// the same text and components, so it must not render again.
vi.mock("streamdown", async (importOriginal) => {
  const actual = await importOriginal<typeof import("streamdown")>();
  return {
    ...actual,
    Streamdown: memo((props: { children?: string }) => {
      streamdownRender();
      return <p>{props.children}</p>;
    }),
  };
});

import ChatMarkdown from "./ChatMarkdown";

function FindQueryHarness() {
  const [query, setQuery] = useState("error");
  return (
    <div>
      <button type="button" onClick={() => setQuery("failed")}>
        Change query
      </button>
      <ChatMarkdown
        text="Error first, then failed."
        cwd={undefined}
        isStreaming={false}
        findQuery={query}
      />
    </div>
  );
}

describe("ChatMarkdown in-thread find", () => {
  afterEach(() => {
    streamdownRender.mockClear();
  });

  it("updates find decoration without rendering the markdown parser again", async () => {
    await render(<FindQueryHarness />);
    expect(streamdownRender).toHaveBeenCalledTimes(1);

    await page.getByRole("button", { name: "Change query" }).click();

    expect(streamdownRender).toHaveBeenCalledTimes(1);
  });
});
