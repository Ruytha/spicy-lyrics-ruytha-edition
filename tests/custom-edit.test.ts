/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import { ApplyEase, ClipWords, NewClip, NewEdit, Sample, ValidateEdit } from "../src/components/Utils/CustomEdit/CustomEditPlayer.ts";

describe("Sample", () => {
  const keys = [
    { t: 0, v: 0, ease: "linear" as const },
    { t: 1000, v: 100, ease: "hold" as const },
    { t: 2000, v: 50 },
  ];

  test("uses the plain value without keyframes", () => {
    expect(Sample(undefined, 500, 7)).toBe(7);
    expect(Sample([], 500, 7)).toBe(7);
  });

  test("holds the ends and eases between", () => {
    expect(Sample(keys, -10, 7)).toBe(0);
    expect(Sample(keys, 500, 7)).toBe(50);
    expect(Sample(keys, 2500, 7)).toBe(50);
  });

  test("a hold keyframe keeps its value until the next", () => {
    expect(Sample(keys, 1999, 7)).toBe(100);
  });
});

describe("ApplyEase", () => {
  test("every ease runs 0 to 1", () => {
    for (const ease of ["linear", "in", "out", "inOut", "back", "elastic", "bounce"] as const) {
      expect(ApplyEase(ease, 0)).toBeCloseTo(0, 5);
      expect(ApplyEase(ease, 1)).toBeCloseTo(1, 5);
    }
  });
});

describe("ValidateEdit", () => {
  test("rejects what isn't an edit", () => {
    expect(ValidateEdit(null)).toBeNull();
    expect(ValidateEdit({ v: 2 })).toBeNull();
  });

  test("fills defaults and keeps a clean copy", () => {
    const edit = ValidateEdit({
      v: 1,
      trackId: "4uLU6hMCjMI75M1A2tKUQC",
      clips: [{ id: "a", start: 1000, end: 500, text: "hi", style: { color: "red;background:url(x)", size: 999 } }],
      backgrounds: [{ kind: "image", image: "javascript:alert(1)" }],
    })!;
    expect(edit.trackId).toBe("4uLU6hMCjMI75M1A2tKUQC");
    const clip = edit.clips[0];
    expect(clip.end).toBeGreaterThan(clip.start);
    expect(clip.style.color).toBe("#ffffff");
    expect(clip.style.size).toBe(80);
    expect(clip.props.x).toBe(50);
    expect(edit.backgrounds[0].image).toBe("");
  });

  test("drops a malformed track id", () => {
    expect(ValidateEdit({ v: 1, trackId: "../../etc" })!.trackId).toBe("");
  });

  test("sorts keyframes", () => {
    const edit = ValidateEdit({ v: 1, clips: [{ keyframes: { x: [{ t: 500, v: 1 }, { t: 0, v: 2 }] } }] })!;
    expect(edit.clips[0].keyframes.x!.map((k) => k.t)).toEqual([0, 500]);
  });

  test("a new edit validates as itself", () => {
    const edit = NewEdit();
    expect(ValidateEdit(JSON.parse(JSON.stringify(edit)))).toEqual(edit);
  });
});

describe("ClipWords", () => {
  test("spreads untimed words over the first part of the clip", () => {
    const words = ClipWords(NewClip(1000, 3000, "one two three"));
    expect(words.map((w) => w.text)).toEqual(["one", "two", "three"]);
    expect(words[0].start).toBe(1000);
    expect(words[2].end).toBeLessThanOrEqual(3000);
  });

  test("keeps timed words", () => {
    const timed = [{ text: "a", start: 5, end: 9 }];
    expect(ClipWords(NewClip(0, 10, "a", timed))).toEqual(timed);
  });
});
