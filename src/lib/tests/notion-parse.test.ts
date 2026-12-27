import type { RichTextBlock } from "../notion-types";
import { expect, test } from "vitest";
import { parse, parseRichTextBlock } from "../notion-parse";
import type { RichTextItemResponse } from "@notionhq/client/build/src/api-endpoints";

const RICH_TEXT_BASE: RichTextBlock = {
  rich_text: [
    {
      type: "text",
      text: { content: "paragraph text", link: null },
      annotations: {
        bold: false,
        italic: false,
        strikethrough: false,
        underline: false,
        code: false,
        color: "default",
      },
      plain_text: "hello world",
      href: null,
    },
  ],
};

function annotateAll(richText: RichTextBlock, annotations: any): RichTextBlock {
  return {
    rich_text: richText.rich_text.map((token: RichTextItemResponse) => ({
      ...token,
      annotations: { ...token.annotations, ...annotations },
    })),
  };
}

function block(type: string, plain_text: string, children: any[] = []): any {
  const [token] = RICH_TEXT_BASE.rich_text;
  return {
    type,
    [type]: { rich_text: [{ ...token, plain_text }], color: "default" },
    has_children: children.length > 0,
    children,
  };
}

test.each([
  ["bold", "b"],
  ["italic", "i"],
  ["strikethrough", "s"],
  ["underline", "u"],
  ["code", "code"],
])("parse rich text %s", (annotation, tag) => {
  const richText = annotateAll(RICH_TEXT_BASE, { [annotation]: true });
  expect(parseRichTextBlock(richText)).toBe(`<${tag}>hello world</${tag}>`);
});

test("parse rich text combined annotations", () => {
  const expectedStack = `<s><i><b>hello world</b></i></s>`;
  const richTextStack = annotateAll(RICH_TEXT_BASE, {
    bold: true,
    italic: true,
    strikethrough: true,
  });
  const outputStack = parseRichTextBlock(richTextStack);

  const expectedStackMore = `<u><s><i><b><code>hello world</code></b></i></s></u>`;
  const richTextStackMore = annotateAll(richTextStack, {
    underline: true,
    code: true,
  });
  const outputStackMore = parseRichTextBlock(richTextStackMore);

  expect(outputStack).toBe(expectedStack);
  expect(outputStackMore).toBe(expectedStackMore);
});

// TODO: clean up this test - this should be more predictable
// added a bunch of newlines and spaces to make this pass
// maybe look into some markdown.trim function
test("notion parse json", () => {
  const blocks = [
    block("heading_1", "heading 1"),
    block("heading_2", "heading 2"),
    block("heading_3", "heading 3"),
    block("paragraph", "paragraph text"),
    block("bulleted_list_item", "unorganized list"),
    block("bulleted_list_item", "another item"),
    block("bulleted_list_item", "another item", [
      block("bulleted_list_item", "nested item", [
        block("bulleted_list_item", "nested nested item"),
      ]),
    ]),
    block("numbered_list_item", "organized list"),
    block("numbered_list_item", "another item", [
      block("numbered_list_item", "nested item", [
        block("numbered_list_item", "nested nested item"),
      ]),
    ]),
    block("quote", "quote", [
      block("bulleted_list_item", "nested item in quote"),
    ]),
  ];

  const expected = `
# heading 1


## heading 2


### heading 3


paragraph text
- unorganized list
- another item
- another item
    - nested item
        - nested nested item
1. organized list
1. another item
    1. nested item
        1. nested nested item

> quote
>    - nested item in quote

`;

  const output = blocks.map((block) => parse(block)).join("");

  expect(output).toBe(expected);
});
