/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import { PickKeyword } from "../src/components/Utils/EditAssets.ts";

describe("PickKeyword", () => {
  test("prefers a word with a known picture", () => {
    expect(PickKeyword("I wanna put it on your heart".split(" "))).toBe("heart");
    expect(PickKeyword("Finally out of luck".split(" "))).toBe("luck");
  });

  test("falls back to the longest meaningful word", () => {
    expect(PickKeyword("You'll see the writing on the wall".split(" "))).toBe("writing");
  });

  test("skips lines of filler", () => {
    expect(PickKeyword("oh yeah yeah".split(" "))).toBeNull();
  });
});
