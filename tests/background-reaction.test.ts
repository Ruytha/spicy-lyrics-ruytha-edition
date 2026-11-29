/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import type { AudioAnalysisData } from "../src/components/DynamicBG/BackgroundAnimationController.ts";
import { MotionClock, TrackMotion } from "../src/components/DynamicBG/BackgroundMotion.ts";
import { accentedPulseAt, beatPulseAt } from "../src/components/DynamicBG/BeatPulse.ts";

// Four beats a bar at 120 bpm, a quiet first half and a loud second half, one sharp hit
// between beats 1 and 2 of the second bar.
const beats = Array.from({ length: 16 }, (_, i) => ({ start: i * 0.5, duration: 0.5, confidence: 0.9 }));
const bars = Array.from({ length: 4 }, (_, i) => ({ start: i * 2, duration: 2, confidence: 0.8 }));
const segment = (start: number, from: number, peak: number) => ({
  start,
  duration: 0.25,
  confidence: 1,
  loudness_start: from,
  loudness_max: peak,
  loudness_max_time: 0.02,
});
const data: AudioAnalysisData = {
  track: { tempo: 120, loudness: -10, duration: 8 },
  sections: [
    { start: 0, duration: 4, confidence: 1, loudness: -24, tempo: 120, key: 0, mode: 1, time_signature: 4 },
    { start: 4, duration: 4, confidence: 1, loudness: -6, tempo: 120, key: 0, mode: 1, time_signature: 4 },
  ],
  beats,
  bars,
  segments: Array.from({ length: 32 }, (_, i) => segment(i * 0.25, i < 16 ? -26 : -9, i < 16 ? -24 : -6)).map((s) => (Math.abs(s.start - 4.25) < 1e-9 ? { ...s, loudness_start: -30, loudness_max: -6 } : s)),
};

const peak = (at: (d: AudioAnalysisData, t: number) => number, start: number) => at(data, start + 0.04);

describe("accentedPulseAt", () => {
  test("the first beat of a bar hits harder than the others", () => {
    expect(peak(accentedPulseAt, 4)).toBeGreaterThan(peak(accentedPulseAt, 4.5) * 1.5);
  });

  test("loud sections pulse harder than quiet ones, by more than the plain pulse", () => {
    const accented = peak(accentedPulseAt, 4.5) / peak(accentedPulseAt, 0.5);
    const plain = peak(beatPulseAt, 4.5) / peak(beatPulseAt, 0.5);
    expect(accented).toBeGreaterThan(plain);
  });

  test("a sharp hit between the beats kicks on its own", () => {
    // The hit peaks at 4.27; the beats at 4.0 and 4.5 have faded or not started.
    expect(beatPulseAt(data, 4.29)).toBeLessThan(0.3);
    expect(accentedPulseAt(data, 4.29)).toBeGreaterThan(beatPulseAt(data, 4.29));
  });

  test("with no bars, every beat weighs the same", () => {
    const noBars = { ...data, bars: undefined };
    expect(accentedPulseAt(noBars, 4.04)).toBeCloseTo(accentedPulseAt(noBars, 4.54), 5);
  });
});

describe("MotionClock strong response", () => {
  // Loops the stretch a few times so the smoothed energy settles into it.
  const run = (strong: boolean, from: number, to: number) => {
    const clock = new MotionClock();
    const track = new TrackMotion(data);
    for (let pass = 0; pass < 4; pass++) {
      for (let t = from; t < to; t += 1 / 60) {
        clock.step({ dt: 1 / 60, position: t, playing: true, reducedMotion: false, calm: false, track, strong });
      }
    }
    return clock;
  };

  test("flows faster through loud parts and slower through quiet ones", () => {
    expect(run(true, 4, 7.5).rate).toBeGreaterThan(run(false, 4, 7.5).rate);
    // Sampled well before 4 s: the clock reads 0.6 s ahead, so near the change it already rises.
    expect(run(true, 0, 2.5).rate).toBeLessThan(run(false, 0, 2.5).rate);
  });

  test("swells further at full energy", () => {
    expect(run(true, 4, 7.5).scale).toBeGreaterThan(run(false, 4, 7.5).scale);
  });

  test("still holds the paused drift under reduced motion", () => {
    const clock = new MotionClock();
    const track = new TrackMotion(data);
    for (let i = 0; i < 600; i++) {
      clock.step({ dt: 1 / 60, position: 5, playing: true, reducedMotion: true, calm: false, track, strong: true });
    }
    expect(clock.rate).toBeCloseTo(0.1, 2);
    expect(clock.scale).toBeCloseTo(1, 3);
  });
});
