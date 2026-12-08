// Preserve state and current callbacks while streaming markdown updates.
import { render } from "vitest-browser-react";
import { describe, expect, it, vi } from "vitest";

import ChatMarkdown from "./ChatMarkdown";

const fenced = "```javascript\nconst answer = 42;\n```\n\nExplanation.";

describe("ChatMarkdown streaming identity", () => {
  it("keeps the code block and soft wrap while prose streams after it", async () => {
    const screen = await render(<ChatMarkdown text={fenced} cwd={undefined} isStreaming />);
    await screen.getByRole("button", { name: "Enable soft wrap" }).click();
    const block = document.querySelector(".chat-markdown-codeblock");
    expect(block?.getAttribute("data-wrap")).toBe("true");

    await screen.rerender(
      <ChatMarkdown text={fenced + " More detail."} cwd={undefined} isStreaming />,
    );
    expect(document.querySelector(".chat-markdown-codeblock")).toBe(block);
    expect(block?.getAttribute("data-wrap")).toBe("true");
    await screen.unmount();
  });

  it("shows the complete growing code when the stream finishes", async () => {
    const screen = await render(
      <ChatMarkdown text={"```text\npartial"} cwd={undefined} isStreaming />,
    );
    const finalCode = "partial\ncomplete final line";
    await screen.rerender(
      <ChatMarkdown
        text={`\`\`\`text\n${finalCode}\n\`\`\``}
        cwd={undefined}
        isStreaming={false}
      />,
    );
    await expect
      .poll(() => document.querySelector(".chat-markdown-codeblock pre")?.textContent)
      .toContain(finalCode);
    await screen.unmount();
  });

  it("uses the latest checkbox callback without changing markdown text", async () => {
    const previous = vi.fn();
    const current = vi.fn();
    const screen = await render(
      <ChatMarkdown text="- [ ] Task" cwd={undefined} onTaskToggle={previous} />,
    );
    await screen.rerender(
      <ChatMarkdown text="- [ ] Task" cwd={undefined} onTaskToggle={current} />,
    );
    await screen.getByRole("checkbox").click();
    expect(previous).not.toHaveBeenCalled();
    expect(current).toHaveBeenCalledWith({ sourceLine: 1, checked: true });
    await screen.unmount();
  });

  it("keeps the message's DOM nodes through the end of the stream", async () => {
    let text = Array.from(
      { length: 10 },
      (_, index) => `## Section ${index}\n\nParagraph ${index}.\n\n`,
    ).join("");
    text += "## Tail\n\nStart";
    const screen = await render(<ChatMarkdown text={text} cwd={undefined} isStreaming />);
    const headings = Array.from(document.querySelectorAll("h2"));
    expect(headings).toHaveLength(11);

    for (let chunk = 0; chunk < 50; chunk += 1) {
      text += ` word${chunk}`;
      await screen.rerender(<ChatMarkdown text={text} cwd={undefined} isStreaming />);
    }
    await expect.poll(() => document.body.textContent).toContain("word49");
    expect(Array.from(document.querySelectorAll("h2"))).toEqual(headings);

    // The stream settles on the same text and renders it once more; the update
    // reuses these nodes instead of remounting the message.
    const paragraphs = Array.from(document.querySelectorAll("p"));
    await screen.rerender(<ChatMarkdown text={text} cwd={undefined} isStreaming={false} />);
    headings.forEach((heading, index) => {
      expect(document.querySelectorAll("h2")[index]).toBe(heading);
    });
    paragraphs.forEach((paragraph, index) => {
      expect(document.querySelectorAll("p")[index]).toBe(paragraph);
    });
    await screen.unmount();
  });

  it("reports absolute task lines from a later block while streaming", async () => {
    const onTaskToggle = vi.fn();
    const text = "## One\n\nIntro.\n\n## Two\n\n- [ ] task\n\n## Three\n\nMore";
    const screen = await render(
      <ChatMarkdown text={text} cwd={undefined} isStreaming onTaskToggle={onTaskToggle} />,
    );
    await screen.getByRole("checkbox").click();
    expect(onTaskToggle).toHaveBeenCalledWith({ sourceLine: 7, checked: true });
    await screen.unmount();
  });
});
