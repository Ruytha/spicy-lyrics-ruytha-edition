/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import type { AudioAnalysisData } from "../src/components/DynamicBG/BackgroundAnimationController.ts";
import { EditDirector, type EditFrame } from "../src/components/Utils/EditDirector.ts";

// 120 bpm in 4/4: a quiet section, then a drop at 8 s into a loud one.
const section = (start: number, duration: number, loudness: number) => ({
  start, duration, confidence: 1, loudness, tempo: 120, key: 0, mode: 1, time_signature: 4,
});
const data: AudioAnalysisData = {
  track: { tempo: 120, loudness: -10, duration: 16 },
  sections: [section(0, 8, -20), section(8, 8, -6)],
  beats: Array.from({ length: 32 }, (_, i) => ({ start: i * 0.5, duration: 0.5, confidence: 0.9 })),
  bars: Array.from({ length: 8 }, (_, i) => ({ start: i * 2, duration: 2, confidence: 0.9 })),
  segments: [],
};

/** Plays from `from` to `to` at 60 fps, returning each frame with its position. */
function play(director: EditDirector, from: number, to: number): [number, EditFrame][] {
  const frames: [number, EditFrame][] = [];
  for (let t = from; t < to; t += 1 / 60) frames.push([t, director.step(t, 1 / 60, true, () => 0.25)]);
  return frames;
}

const peakAfter = (frames: [number, EditFrame][], at: number, key: Exclude<keyof EditFrame, "event">) =>
  Math.max(...frames.filter(([t]) => t >= at && t < at + 0.1).map(([, f]) => Math.abs(f[key])));

describe("EditDirector", () => {
  test("punches on beats, harder on the first beat of a bar", () => {
    const director = new EditDirector();
    director.reset(data);
    const frames = play(director, 3.9, 5);
    expect(peakAfter(frames, 4, "punch")).toBeGreaterThan(peakAfter(frames, 4.5, "punch") * 1.5);
    expect(peakAfter(frames, 4.5, "punch")).toBeGreaterThan(0.1);
  });

  test("shakes on the first beat of a bar only", () => {
    const director = new EditDirector();
    director.reset(data);
    const frames = play(director, 3.9, 5);
    expect(peakAfter(frames, 4, "shakeX") + peakAfter(frames, 4, "shakeY")).toBeGreaterThan(0.05);
    expect(peakAfter(frames, 4.5, "shakeX") + peakAfter(frames, 4.5, "shakeY")).toBeLessThan(0.05);
  });

  test("flashes on the drop, and not on an ordinary bar", () => {
    const director = new EditDirector();
    director.reset(data);
    const frames = play(director, 5.9, 9);
    expect(peakAfter(frames, 6, "flash")).toBe(0);
    expect(peakAfter(frames, 8, "flash")).toBeGreaterThan(0.5);
  });

  test("a seek past a drop fires nothing", () => {
    const director = new EditDirector();
    director.reset(data);
    play(director, 6, 6.5);
    const after = play(director, 8.05, 8.2);
    expect(Math.max(...after.map(([, f]) => f.flash))).toBe(0);
  });

  test("seeking back to a drop that already flashed flashes it again", () => {
    const director = new EditDirector();
    director.reset(data);
    play(director, 7.5, 8.5);
    const again = play(director, 7.5, 8.5);
    expect(peakAfter(again, 8, "flash")).toBeGreaterThan(0.5);
  });

  test("everything settles while paused", () => {
    const director = new EditDirector();
    director.reset(data);
    play(director, 7.9, 8.1);
    let frame = director.step(8.1, 1 / 60, false);
    for (let i = 0; i < 120; i++) frame = director.step(8.1, 1 / 60, false);
    expect(frame.punch).toBeLessThan(0.01);
    expect(frame.flash).toBeLessThan(0.01);
  });
});
