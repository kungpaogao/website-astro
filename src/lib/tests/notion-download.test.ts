import { expect, test } from "vitest";
import { pagePropertiesToFrontmatter } from "../notion-download";

test("quotes and line breaks in a property stay inside its value", () => {
  expect(
    pagePropertiesToFrontmatter(
      { title: `It's "fine"`, description: "one\ntwo", public: "true" },
      "2024-12-20T07:51:00.000Z",
    ),
  ).toBe(`---
lastEditedTime: '2024-12-20T07:51:00.000Z'
title: "It's \\"fine\\""
description: "one\\ntwo"
public: "true"
---
`);
});
