import { expect, test } from "vitest";
import { parseProperty } from "../notion-parse";

test("reads an empty date as an empty string", () => {
  expect(parseProperty({ id: "a", type: "date", date: null })).toBe("");
});
