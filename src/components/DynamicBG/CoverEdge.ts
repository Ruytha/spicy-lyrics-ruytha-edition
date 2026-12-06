// Reads whether a cover's outer edge is one flat colour (a plain border or a plain
// background running off every side), and which colour. Kept free of the page so it can
// be tested on its own.

export type RGB = [number, number, number];

export interface CoverEdge {
  color: RGB;
  /**
   * How much of the cover, as a share of its width, is a thin frame line around that
   * colour (some covers have one on Spotify); 0 when the colour runs to the very edge.
   */
  crop: number;
}

/** How far a pixel may be from a ring's colour and still count as it (RGB distance). */
const TOLERANCE = 30;
/** The share of a ring, and of each of its sides, that must be one colour. */
const MIN_RING_SHARE = 0.9;
const MIN_SIDE_SHARE = 0.8;
/** How deep a frame line may be, as a share of the cover's width. */
const MAX_FRAME = 0.05;
/** How many rings in a row must share the colour for it to count as the cover's edge. */
const BAND = 3;

const distance = (a: RGB, b: RGB) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[sorted.length >> 1];
}

type Ring = { color: RGB; flat: boolean };

/** One square ring of pixels, `depth` in from the outside: its colour, and whether it's all that colour. */
function readRing(pixels: Uint8ClampedArray, size: number, depth: number): Ring {
  const far = size - 1 - depth;
  const sides: RGB[][] = [[], [], [], []];
  for (let i = depth; i <= far; i++) {
    const at = (x: number, y: number): RGB => {
      const p = (y * size + x) * 4;
      return [pixels[p], pixels[p + 1], pixels[p + 2]];
    };
    sides[0].push(at(i, depth));
    sides[1].push(at(far, i));
    sides[2].push(at(i, far));
    sides[3].push(at(depth, i));
  }
  const all = sides.flat();
  const middle = [0, 1, 2].map((c) => median(all.map((rgb) => rgb[c]))) as RGB;
  const close = (rgb: RGB) => distance(rgb, middle) <= TOLERANCE;
  const matching = all.filter(close);
  const flat =
    matching.length / all.length >= MIN_RING_SHARE &&
    sides.every((side) => side.filter(close).length / side.length >= MIN_SIDE_SHARE);
  const sum = matching.reduce((acc, rgb) => [acc[0] + rgb[0], acc[1] + rgb[1], acc[2] + rgb[2]], [0, 0, 0]);
  const color = matching.length ? (sum.map((c) => c / matching.length) as RGB) : middle;
  return { color, flat };
}

/**
 * The colour of a cover's edge, from an RGBA sample of it `size` pixels square, or null
 * when the edge isn't one colour (a photo or artwork that runs off the sides). A thin
 * frame line around a flat colour is allowed and reported as `crop`.
 */
export function CoverEdgeColor(pixels: Uint8ClampedArray, size: number): CoverEdge | null {
  if (size < 16 || pixels.length < size * size * 4) return null;
  const maxFrame = Math.round(size * MAX_FRAME);
  const rings: Ring[] = [];
  for (let depth = 0; depth <= maxFrame + BAND; depth++) rings.push(readRing(pixels, size, depth));

  for (let depth = 0; depth <= maxFrame; depth++) {
    const band = rings.slice(depth, depth + BAND);
    const color = band[0].color;
    if (!band.every((ring) => ring.flat && distance(ring.color, color) <= TOLERANCE)) continue;
    // Anything outside the colour has to be a frame line (flat rings), not artwork.
    if (!rings.slice(0, depth).every((ring) => ring.flat)) return null;
    const mean = band
      .reduce((acc, ring) => [acc[0] + ring.color[0], acc[1] + ring.color[1], acc[2] + ring.color[2]], [0, 0, 0])
      .map((c) => Math.round(c / band.length)) as RGB;
    return { color: mean, crop: depth / size };
  }
  return null;
}

/** Relative luminance (0 black, 1 white), for choosing text that reads on a colour. */
export function Luminance([r, g, b]: RGB): number {
  const lin = (c: number) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/**
 * The darker shade of an edge colour that sits behind the lyrics: same hue, its saturation
 * held to a muted level, and dark enough for white text whatever the edge (cream turns olive,
 * white turns charcoal, black stays near black).
 */
export function DeepShade([r, g, b]: RGB): RGB {
  const [R, G, B] = [r / 255, g / 255, b / 255];
  const max = Math.max(R, G, B);
  const min = Math.min(R, G, B);
  const l = (max + min) / 2;
  const d = max - min;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  let h = 0;
  if (d !== 0) {
    if (max === R) h = ((G - B) / d) % 6;
    else if (max === G) h = (B - R) / d + 2;
    else h = (R - G) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  const deepL = Math.min(0.24, Math.max(0.1, l * 0.33));
  const deepS = Math.min(s, 0.45);
  const c = (1 - Math.abs(2 * deepL - 1)) * deepS;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = deepL - c / 2;
  const [r1, g1, b1] =
    h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [r1, g1, b1].map((v) => Math.round((v + m) * 255)) as RGB;
}
