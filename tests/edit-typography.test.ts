/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import { EditLinesFrom, LineIndexAt, PlanLine, PlanScene, PlanSoloRows, SplitWords, VisualLength } from "../src/components/Utils/EditTypography.ts";

const syl = (Text: string, StartTime: number, EndTime: number, IsPartOfWord = false) => ({
  Text,
  StartTime,
  EndTime,
  IsPartOfWord,
});

describe("EditLinesFrom", () => {
  test("joins word-synced syllables into words with their own times", () => {
    const lines = EditLinesFrom({
      Type: "Syllable",
      Content: [
        {
          Type: "Vocal",
          Lead: {
            StartTime: 1,
            EndTime: 3,
            Syllables: [syl("Fi", 1, 1.2, true), syl("nal", 1.2, 1.4, true), syl("ly", 1.4, 1.6), syl("out", 1.7, 2)],
          },
        },
      ],
    })!;
    expect(lines[0].words.map((w) => [w.text, w.start, w.end])).toEqual([
      ["Finally", 1, 1.6],
      ["out", 1.7, 2],
    ]);
  });

  test("spreads a line-synced line's words across its first part, by length", () => {
    const [line] = EditLinesFrom({
      Type: "Line",
      Content: [{ Type: "Vocal", Text: "aa bb", StartTime: 10, EndTime: 14 }],
    })!;
    expect(line.words[0].start).toBe(10);
    expect(line.words[1].start).toBeCloseTo(11.5, 5);
  });

  test("has nothing to follow in plain lyrics", () => {
    expect(EditLinesFrom({ Type: "Static", Lines: [{ Text: "hello" }] })).toBeNull();
  });
});

describe("SplitWords", () => {
  test("keeps punctuation with its word", () => {
    expect(SplitWords("heart, yeah!")).toEqual(["heart,", "yeah!"]);
  });
});

describe("LineIndexAt", () => {
  const lines = [
    { start: 1, end: 2, words: [] },
    { start: 5, end: 6, words: [] },
  ];
  test("finds the last line started", () => {
    expect(LineIndexAt(lines, 0.5)).toBe(-1);
    expect(LineIndexAt(lines, 3)).toBe(0);
    expect(LineIndexAt(lines, 5)).toBe(1);
  });
});

describe("PlanLine", () => {
  const line = {
    start: 0,
    end: 4,
    words: "I wanna put it on your heart yeah".split(" ").map((text, i) => ({ text, start: i * 0.3, end: i * 0.3 + 0.3 })),
  };

  test("sets a line the same way every time", () => {
    expect(PlanLine(line, 3)).toEqual(PlanLine(line, 3));
  });

  test("keeps every word, in order, and never boxes two running", () => {
    for (let index = 0; index < 50; index++) {
      const rows = PlanLine(line, index);
      expect(rows.flatMap((r) => r.words.map((w) => w.text))).toEqual(line.words.map((w) => w.text));
      const styles = rows.flatMap((r) => r.words.map((w) => w.style));
      for (let i = 1; i < styles.length; i++) expect(styles[i] === "box" && styles[i - 1] === "box").toBe(false);
    }
  });

  test("echoes a held last word", () => {
    const rows = PlanLine({ ...line, end: 10 }, 1);
    expect(rows.at(-1)!.words.at(-1)!.style).toBe("echo");
  });
});

describe("PlanScene and PlanSoloRows", () => {
  const short = { start: 0, end: 3, words: "say it back".split(" ").map((text, i) => ({ text, start: i, end: i + 1 })) };
  const long = {
    start: 0,
    end: 9,
    words: "one two three four five six seven eight nine".split(" ").map((text, i) => ({ text, start: i, end: i + 1 })),
  };

  test("plans a line the same way every time", () => {
    expect(PlanScene(short, 4)).toEqual(PlanScene(short, 4));
  });

  test("never stages a long line a word at a time", () => {
    for (let i = 0; i < 40; i++) expect(PlanScene(long, i).scene).toBe("stack");
  });

  test("uses both scenes across a song", () => {
    const scenes = new Set(Array.from({ length: 40 }, (_, i) => PlanScene(short, i).scene));
    expect(scenes).toEqual(new Set(["stack", "solo"]));
  });

  test("gives every word of a solo line a row of its own", () => {
    expect(PlanSoloRows(short, 2).map((r) => r.words.map((w) => w.text))).toEqual([["say"], ["it"], ["back"]]);
  });
});

describe("EditLinesFrom extras", () => {
  test("keeps background vocals as ad-libs, with their own times", () => {
    const [line] = EditLinesFrom({
      Type: "Syllable",
      Content: [
        {
          Type: "Vocal",
          Lead: { StartTime: 1, EndTime: 3, Syllables: [syl("Hold", 1, 2), syl("on", 2, 3)] },
          Background: [{ StartTime: 2.5, EndTime: 3.5, Syllables: [syl("(hold", 2.5, 3), syl("on)", 3, 3.5)] }],
        },
      ],
    })!;
    expect(line.adlibs?.map((w) => [w.text, w.start])).toEqual([
      ["(hold", 2.5],
      ["on)", 3],
    ]);
  });

  test("carries each word's romanization, and the line's translation", () => {
    const [line] = EditLinesFrom({
      Type: "Syllable",
      Content: [
        {
          Type: "Vocal",
          Lead: {
            StartTime: 0,
            EndTime: 2,
            TranslatedText: "Love",
            Syllables: [
              { Text: "愛", TransliteratedText: "ai", IsPartOfWord: false, StartTime: 0, EndTime: 1 },
              { Text: "OK", IsPartOfWord: false, StartTime: 1, EndTime: 2 },
            ],
          },
        },
      ],
    })!;
    expect(line.words.map((w) => w.romaji)).toEqual(["ai", undefined]);
    expect(line.translation).toBe("Love");
  });

  test("keeps a line-synced line's romanization for the subtitle", () => {
    const [line] = EditLinesFrom({
      Type: "Line",
      Content: [{ Type: "Vocal", Text: "愛してる", TransliteratedText: "aishiteru", StartTime: 0, EndTime: 2 }],
    })!;
    expect(line.romaji).toBe("aishiteru");
  });
});

describe("VisualLength", () => {
  test("counts wide characters wider than Latin letters", () => {
    expect(VisualLength("luck")).toBe(4);
    expect(VisualLength("心泣かせ")).toBe(7.2);
  });
});
