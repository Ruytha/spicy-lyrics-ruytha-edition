import { describe, expect, test } from "bun:test";
import { CoverEdgeColor, DeepShade, Luminance } from "../src/components/DynamicBG/CoverEdge.ts";

const SIZE = 96;

function cover(paint: (x: number, y: number) => [number, number, number]): Uint8ClampedArray {
  const pixels = new Uint8ClampedArray(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const i = (y * SIZE + x) * 4;
      [pixels[i], pixels[i + 1], pixels[i + 2]] = paint(x, y);
      pixels[i + 3] = 255;
    }
  }
  return pixels;
}

const YELLOW: [number, number, number] = [240, 192, 72];
const inner = (x: number, y: number) => x > 12 && y > 12 && x < SIZE - 13 && y < SIZE - 13;
const depth = (x: number, y: number) => Math.min(x, y, SIZE - 1 - x, SIZE - 1 - y);

describe("CoverEdgeColor", () => {
  test("a flat border is read as its colour", () => {
    const pixels = cover((x, y) => (inner(x, y) ? [20, 30, 200] : YELLOW));
    expect(CoverEdgeColor(pixels, SIZE)).toEqual({ color: YELLOW, crop: 0 });
  });

  test("slight grain still counts as one colour", () => {
    const pixels = cover((x, y) => {
      const n = ((x * 7 + y * 13) % 9) - 4;
      return inner(x, y) ? [0, 0, 0] : [YELLOW[0] + n, YELLOW[1] + n, YELLOW[2] + n];
    });
    const edge = CoverEdgeColor(pixels, SIZE)!;
    expect(edge).not.toBeNull();
    edge.color.forEach((c, i) => expect(Math.abs(c - YELLOW[i])).toBeLessThanOrEqual(2));
  });

  test("a thin frame line around the colour is cropped past", () => {
    const CREAM: [number, number, number] = [250, 239, 194];
    const pixels = cover((x, y) => (inner(x, y) ? [0, 0, 0] : depth(x, y) < 2 ? CREAM : YELLOW));
    expect(CoverEdgeColor(pixels, SIZE)).toEqual({ color: YELLOW, crop: 2 / SIZE });
  });

  test("artwork outside a flat band isn't taken for a frame", () => {
    const pixels = cover((x, y) => (depth(x, y) < 2 ? [(x * 37 + y * 11) % 256, (x * 5) % 256, (y * 91) % 256] : YELLOW));
    expect(CoverEdgeColor(pixels, SIZE)).toBeNull();
  });

  test("a photo running off the sides is turned down", () => {
    const pixels = cover((x, y) => [(x * 5) % 256, (y * 5) % 256, ((x + y) * 3) % 256]);
    expect(CoverEdgeColor(pixels, SIZE)).toBeNull();
  });

  test("one busy side is enough to turn it down", () => {
    const pixels = cover((x, y) => (x >= SIZE - 2 ? [(y * 37) % 256, 40, (y * 91) % 256] : YELLOW));
    expect(CoverEdgeColor(pixels, SIZE)).toBeNull();
  });

  test("a sample too small to read is turned down", () => {
    expect(CoverEdgeColor(new Uint8ClampedArray(16), 2)).toBeNull();
  });
});

describe("Luminance", () => {
  test("runs from black to white", () => {
    expect(Luminance([0, 0, 0])).toBe(0);
    expect(Luminance([255, 255, 255])).toBeCloseTo(1);
    expect(Luminance(YELLOW)).toBeGreaterThan(0.45);
  });
});

describe("DeepShade", () => {
  test("keeps the hue and goes dark enough for white text", () => {
    const deep = DeepShade(YELLOW);
    expect(deep[0]).toBeGreaterThan(deep[2]);
    expect(Luminance(deep)).toBeLessThan(0.06);
  });

  test("white turns charcoal, black stays near black", () => {
    const white = DeepShade([255, 255, 255]);
    expect(white[0]).toBe(white[1]);
    expect(Luminance(white)).toBeLessThan(0.08);
    expect(Luminance(DeepShade([0, 0, 0]))).toBeLessThan(0.02);
  });
});
