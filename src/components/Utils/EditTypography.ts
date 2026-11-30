/**
 * Edit Mode's typography: the lyrics as timed words, and how each line is set (which
 * words share a row, and how each word comes in). Only data, so tests can load it.
 *
 * Word-synced lyrics give each word its own start. Line-synced lyrics only time the line,
 * so its words are spread across the first part of it, in proportion to their length.
 * The look is picked per line from a seed of its text, so a line always comes in the same
 * way, however often it's replayed or seeked to.
 */

export type WordStyle = "plain" | "accent" | "box" | "tilt" | "letters" | "echo" | "shout" | "outline";

/**
 * How a line is staged. "stack": its words pile up into rows, styled every which way.
 * "solo": one huge word at a time in a clean typeface, over a big shape, each word
 * replacing the last.
 */
export type Scene = "stack" | "solo";
export type Shape = "none" | "circle" | "wedge" | "bands";

/** How a word comes in: slammed flat, flown in out of the depth, or flipped on its axis. */
export type Entrance = "slam" | "fly" | "flip";

export interface ScenePlan {
  scene: Scene;
  shape: Shape;
  /** The 3D camera's angle on the line, in degrees (tilted back, turned sideways). */
  cameraX: number;
  cameraY: number;
  /** Stack only: the words are extruded, thick, in the accent colour. */
  depth: boolean;
  /** Solo only: italic type, with dashed guide lines above and below it. */
  italic: boolean;
  /** Solo only: the type glows in the accent colour. */
  glow: boolean;
}

export interface EditWord {
  text: string;
  /** Seconds into the track. */
  start: number;
  end: number;
  /** The word romanized, when it differs from the word itself. */
  romaji?: string;
}

export interface EditLine {
  start: number;
  end: number;
  words: EditWord[];
  /** Background vocals (ad-libs, harmonies): words of their own, on their own timing. */
  adlibs?: EditWord[];
  /** The line translated, when the lyrics carry one. */
  translation?: string;
  /** The whole line romanized, for line-synced lyrics (whose words aren't romanized one by one). */
  romaji?: string;
}

export interface PlannedWord extends EditWord {
  style: WordStyle;
  enter: Entrance;
  /** Tilt in degrees, for "tilt" and the letters of "letters". */
  rotate: number;
}

export interface PlannedRow {
  words: PlannedWord[];
  /** Characters in the row, which sets its type size. */
  chars: number;
}

/** Share of a line-synced line its words are spread across; the rest is the last word held. */
const LINE_SPREAD = 0.75;
/** Characters a row takes before a word starts the next one. */
const ROW_CHARS = 11;
/** A line's last word held this long or more echoes (seconds). */
const ECHO_HOLD = 0.8;

type Syllable = {
  Text?: string;
  TransliteratedText?: string;
  /** Set (to false) where the romanization ends a word the script runs on. */
  TransliteratedIsPartOfWord?: boolean;
  IsPartOfWord?: boolean;
  StartTime?: number;
  EndTime?: number;
};

const finite = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);

function wordsFromSyllables(syllables: Syllable[]): EditWord[] {
  const words: EditWord[] = [];
  let current: (EditWord & { roman: string }) | null = null;
  const finish = () => {
    if (!current) return;
    const { roman, ...word } = current;
    if (roman.trim() && roman.trim() !== word.text) word.romaji = roman.trim();
    words.push(word);
    current = null;
  };
  for (const s of syllables) {
    const text = (s.Text ?? "").trim();
    if (!finite(s.StartTime) || !finite(s.EndTime)) continue;
    // Spaces where the romanization ends a word the script itself runs on (Japanese, say).
    const roman =
      (typeof s.TransliteratedText === "string" ? s.TransliteratedText.trim() : text) +
      (s.TransliteratedIsPartOfWord === false ? " " : "");
    if (current && text) {
      current.text += text;
      current.roman += roman;
      current.end = s.EndTime;
    } else if (text) {
      current = { text, roman, start: s.StartTime, end: s.EndTime };
    }
    if (current && !s.IsPartOfWord) finish();
  }
  finish();
  return words;
}

const text = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() ? value.trim() : undefined;

/** A wide character (Chinese, Japanese, Korean, full-width forms) set about this much wider than a Latin letter. */
const WIDE_CHAR = 1.8;
const WIDE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}＀-￯　-〿]/u;

/** How wide a word sets, in Latin letters: what sizes a row so it fits the screen. */
export function VisualLength(text: string): number {
  let length = 0;
  for (const ch of text) length += WIDE.test(ch) ? WIDE_CHAR : 1;
  return Math.round(length * 10) / 10;
}

/** Splits text into words; scripts written without spaces split by the browser's word rules. */
export function SplitWords(text: string): string[] {
  const Segmenter = (Intl as any).Segmenter;
  if (typeof Segmenter === "function") {
    const words: string[] = [];
    for (const part of new Segmenter(undefined, { granularity: "word" }).segment(text)) {
      const value = String(part.segment).trim();
      if (!value) continue;
      // Punctuation stays with the word before it.
      if (!part.isWordLike && words.length) words[words.length - 1] += value;
      else words.push(value);
    }
    return words;
  }
  return text.split(/\s+/).filter(Boolean);
}

function wordsFromLine(text: string, start: number, end: number): EditWord[] {
  const parts = SplitWords(text);
  const total = parts.reduce((sum, w) => sum + w.length, 0) || 1;
  const span = Math.max(0, end - start) * LINE_SPREAD;
  let before = 0;
  return parts.map((w, i) => {
    const wordStart = start + (span * before) / total;
    before += w.length;
    const next = i < parts.length - 1 ? start + (span * before) / total : end;
    return { text: w, start: wordStart, end: next };
  });
}

/** The lyrics as timed lines of words, or null when they have no timing to follow. */
export function EditLinesFrom(lyrics: any): EditLine[] | null {
  if (!lyrics || !Array.isArray(lyrics.Content)) return null;
  const lines: EditLine[] = [];
  for (const item of lyrics.Content) {
    if (lyrics.Type === "Syllable") {
      const lead = item?.Lead;
      if (!lead || !Array.isArray(lead.Syllables)) continue;
      const words = wordsFromSyllables(lead.Syllables);
      if (!words.length) continue;
      const adlibs = Array.isArray(item.Background)
        ? item.Background.flatMap((group: any) => (Array.isArray(group?.Syllables) ? wordsFromSyllables(group.Syllables) : []))
        : [];
      lines.push({
        start: finite(lead.StartTime) ? lead.StartTime : words[0].start,
        end: finite(lead.EndTime) ? lead.EndTime : words[words.length - 1].end,
        words,
        adlibs: adlibs.sort((a: EditWord, b: EditWord) => a.start - b.start),
        translation: text(lead.TranslatedText),
      });
    } else if (lyrics.Type === "Line") {
      if (typeof item?.Text !== "string" || !finite(item.StartTime) || !finite(item.EndTime)) continue;
      const words = wordsFromLine(item.Text, item.StartTime, item.EndTime);
      const romaji = text(item.TransliteratedText);
      if (words.length) {
        lines.push({
          start: item.StartTime,
          end: item.EndTime,
          words,
          adlibs: [],
          translation: text(item.TranslatedText),
          romaji: romaji && romaji !== item.Text.trim() ? romaji : undefined,
        });
      }
    }
  }
  return lines.length ? lines.sort((a, b) => a.start - b.start) : null;
}

/** Index of the line showing at `time`: the last one started, kept until the next starts. */
export function LineIndexAt(lines: EditLine[], time: number): number {
  let lo = 0;
  let hi = lines.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].start <= time) {
      found = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return found;
}

/** A small seeded generator, so a line's look depends only on its text and place. */
function seeded(seed: string): () => number {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}

const PICKS: [WordStyle, number][] = [
  ["plain", 36],
  ["accent", 20],
  ["box", 10],
  ["tilt", 12],
  ["letters", 12],
  ["shout", 6],
];

function pick(random: () => number, long: boolean): WordStyle {
  const options = long ? PICKS.filter(([s]) => s === "plain" || s === "accent") : PICKS;
  const total = options.reduce((sum, [, w]) => sum + w, 0);
  let roll = random() * total;
  for (const [style, weight] of options) {
    roll -= weight;
    if (roll < 0) return style;
  }
  return "plain";
}

/** Sets a line: each word's style, and the rows they stack in. */
export function PlanLine(line: EditLine, index: number): PlannedRow[] {
  const random = seeded(`${index}:${line.words.map((w) => w.text).join(" ")}`);
  const rows: PlannedRow[] = [];
  let row: PlannedRow | null = null;
  line.words.forEach((word, i) => {
    const last = i === line.words.length - 1;
    const long = word.text.length > 9;
    let style = pick(random, long);
    // Two boxed words running cut the line into bars; the second one goes plain.
    if (style === "box" && rows[rows.length - 1]?.words.some((w) => w.style === "box")) style = "plain";
    if (last && line.end - word.start >= ECHO_HOLD && !long) style = "echo";
    const rotate = Math.round((random() * 2 - 1) * 12);
    const roll = random();
    const enter: Entrance = roll < 0.3 ? "fly" : roll < 0.45 ? "flip" : "slam";
    const planned: PlannedWord = { ...word, style, rotate, enter };
    // Boxed, echoing and shouted words stand on a row of their own.
    const alone = style === "box" || style === "echo" || style === "shout";
    if (!row || alone || row.chars + VisualLength(word.text) > ROW_CHARS) {
      row = { words: [], chars: 0 };
      rows.push(row);
    }
    row.words.push(planned);
    row.chars += VisualLength(word.text) + (row.words.length > 1 ? 1 : 0);
    if (alone) row = null;
  });
  return rows;
}

/** Lines with more words than this always stack: one word at a time would rush them. */
const SOLO_MAX_WORDS = 8;
const SHAPES: Shape[] = ["circle", "wedge", "bands", "none"];
/** Camera angles a line is seen from: straight on, tilted back, turned left or right. */
const CAMERAS: [number, number][] = [
  [0, 0],
  [16, 0],
  [10, -20],
  [-8, 18],
  [0, 24],
  [12, 14],
  [-12, -14],
];

/** How a line is staged, the same way every time it plays. */
export function PlanScene(line: EditLine, index: number): ScenePlan {
  const random = seeded(`scene:${index}:${line.words.map((w) => w.text).join(" ")}`);
  const solo = line.words.length <= SOLO_MAX_WORDS && random() < 0.45;
  const [cameraX, cameraY] = CAMERAS[Math.floor(random() * CAMERAS.length)];
  return {
    scene: solo ? "solo" : "stack",
    shape: SHAPES[Math.floor(random() * SHAPES.length)],
    cameraX,
    cameraY,
    depth: !solo && random() < 0.3,
    italic: solo && random() < 0.35,
    glow: solo && random() < 0.3,
  };
}

/** A solo line: every word on a row of its own, mostly plain, now and then spelled out or outlined. */
export function PlanSoloRows(line: EditLine, index: number): PlannedRow[] {
  const random = seeded(`solo:${index}:${line.words.map((w) => w.text).join(" ")}`);
  return line.words.map((word) => {
    const roll = random();
    const style: WordStyle = roll < 0.18 ? "letters" : roll < 0.32 ? "outline" : "plain";
    const enter: Entrance = random() < 0.5 ? "fly" : "slam";
    return { words: [{ ...word, style, enter, rotate: Math.round((random() * 2 - 1) * 10) }], chars: VisualLength(word.text) };
  });
}
