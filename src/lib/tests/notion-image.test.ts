import { expect, test } from "vitest";
import { parse } from "../notion-parse";

function image(type: "file" | "external", url: string, caption = ""): any {
  return {
    type: "image",
    image: {
      type,
      [type]: { url },
      caption: caption ? [{ plain_text: caption }] : [],
    },
  };
}

test("renders a downloaded image with its size", () => {
  const url = '{import("@assets/file.1.png")}?w=640&h=480';
  expect(parse(image("file", url))).toBe(
    '<Image src={import("@assets/file.1.png")} width="640" height="480" format="webp" alt="image" />\n',
  );
});

test("links to an external image and keeps its query", () => {
  expect(
    parse(image("external", "https://example.com/a.png?w=1&v=2", 'A "cat"')),
  ).toBe(
    '<img src="https://example.com/a.png?w=1&amp;v=2" alt="A &quot;cat&quot;" />\n',
  );
});
