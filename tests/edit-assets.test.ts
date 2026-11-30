/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import { PalettesFromPixels, PickKeyword } from "../src/components/Utils/EditAssets.ts";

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

describe("PalettesFromPixels", () => {
  const fill = (r: number, g: number, b: number, count = 64) =>
    Array.from({ length: count }, () => [r, g, b, 255]).flat();

  test("builds a dark set and a bright set from the cover's most vivid colour", () => {
    const sets = PalettesFromPixels([...fill(240, 40, 90), ...fill(30, 30, 30, 200)]);
    expect(sets).not.toBeNull();
    const [dark, bright] = sets!;
    expect(dark.fg).toBe("rgb(247, 247, 247)");
    // A deep colour is lightened as the accent on the dark set, so it reads.
    expect(dark.accent).toBe("rgb(245, 115, 148)");
    expect(bright.bg).toBe("rgb(240, 40, 90)");
  });

  test("uses dark text on a light vivid colour", () => {
    const [, bright] = PalettesFromPixels(fill(255, 220, 40))!;
    expect(bright.fg).toBe("rgb(17, 17, 17)");
  });

  test("gives nothing for a cover without colour", () => {
    expect(PalettesFromPixels(fill(128, 128, 128))).toBeNull();
  });
});
