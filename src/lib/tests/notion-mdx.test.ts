import { expect, test } from "vitest";
import { parse, parseRichTextBlock } from "../notion-parse";

const annotations = {
  bold: false,
  italic: false,
  strikethrough: false,
  underline: false,
  code: false,
  color: "default",
};

function richText(plain_text: string): any[] {
  return [{ type: "text", plain_text, href: null, annotations }];
}

test.each([
  ["{name}", "&#123;name&#125;"],
  ["a < b", "a &lt; b"],
  ["import taxes rose", "&#105;mport taxes rose"],
  ["intro\n\nexport figures", "intro\n\n&#101;xport figures"],
  ["we import tea", "we import tea"],
  ["important", "important"],
])("escapes %j for MDX", (text, expected) => {
  expect(parseRichTextBlock({ rich_text: richText(text) })).toBe(expected);
});

test("escapes equations and table cells", () => {
  const equation: any = {
    type: "equation",
    equation: { expression: "\\frac{a}{b}" },
  };
  expect(parse(equation)).toContain("\\frac&#123;a&#125;&#123;b&#125;");

  const row: any = {
    type: "table_row",
    table_row: { cells: [richText("{a} < b")] },
  };
  expect(parse(row)).toContain("<td>&#123;a&#125; &lt; b</td>");
});

test("leaves code as it was written", () => {
  const code: any = {
    type: "code",
    code: {
      language: "typescript",
      rich_text: richText("if (a < b) { import x }"),
    },
  };
  expect(parse(code)).toBe("```typescript\nif (a < b) { import x }\n```\n");
});
