import type { AudioAnalysisData } from "./BackgroundAnimationController.ts";

/**
 * How hard the background pulses at a moment of the track, from its audio analysis. Only
 * arithmetic: no DOM and no player, so tests can load it.
 *
 * `beatPulseAt` is the plain pulse: a kick on each beat, softer through quiet sections.
 * `accentedPulseAt` (the `energyReactiveBackground` experiment) also weights the first
 * beat of each bar over the others, kicks on sharp hits between the beats (a snare, a
 * stab), and lets quiet sections fall further, so loud parts stand out more.
 */

/** Seconds to reach the peak, then the exponential decay rate (per second) back down. */
const BEAT_PULSE_ATTACK = 0.04;
const BEAT_PULSE_DECAY = 7;

/** The first beat of a bar, and the others, against a plain beat. */
const DOWNBEAT_ACCENT = 1.4;
const OFFBEAT_WEIGHT = 0.85;
/** How close a beat has to start to a bar's start to count as its first (seconds). */
const DOWNBEAT_TOLERANCE = 0.08;

/** A segment whose loudness jumps this much from its start to its peak is a hit (dB), and this much a full one. */
const HIT_MIN_JUMP_DB = 9;
const HIT_FULL_JUMP_DB = 21;
/** A full hit against a full beat, and how fast it fades (per second): sharper than a beat. */
const HIT_WEIGHT = 0.7;
const HIT_DECAY = 10;
/** A hit this close to a beat is that beat (seconds). */
const HIT_BEAT_GAP = 0.09;

/** Pulse level for section loudness: the floor, and the dB range from quietest to full. */
const LEVEL_FLOOR = 0.35;
const ACCENTED_LEVEL_FLOOR = 0.2;
const LEVEL_QUIET_DB = -30;
const LEVEL_RANGE_DB = 25;

/** Index of the last element starting at or before `time`, or -1. */
export function lastStartedAt(elements: readonly { start: number }[], time: number): number {
  let lo = 0;
  let hi = elements.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (elements[mid].start <= time) {
      found = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return found;
}

/** A quick rise to 1 over the attack, then an exponential fall. */
function envelope(since: number, decay: number): number {
  if (since < 0) return 0;
  return since < BEAT_PULSE_ATTACK
    ? since / BEAT_PULSE_ATTACK
    : Math.exp(-(since - BEAT_PULSE_ATTACK) * decay);
}

/** 0..1 for how loud the section at `time` is: quiet sections pulse softly. */
function sectionLevel(data: AudioAnalysisData, time: number, floor: number): number {
  const section = data.sections[lastStartedAt(data.sections, time)];
  const loudness = section?.loudness ?? data.track.loudness;
  return Math.min(1, Math.max(floor, (loudness - LEVEL_QUIET_DB) / LEVEL_RANGE_DB));
}

/** 0..1: how hard the background pulses at `time` (seconds into the track). */
export function beatPulseAt(data: AudioAnalysisData, time: number): number {
  const beat = data.beats[lastStartedAt(data.beats, time)];
  if (!beat) return 0;
  const since = time - beat.start;
  if (since > beat.duration * 1.5) return 0;
  return envelope(since, BEAT_PULSE_DECAY) * Math.sqrt(Math.max(0, beat.confidence)) * sectionLevel(data, time, LEVEL_FLOOR);
}

/** Whether the beat starting at `start` is the first of its bar. Null when the analysis has no bars. */
function isDownbeat(data: AudioAnalysisData, start: number): boolean | null {
  const bars = data.bars;
  if (!Array.isArray(bars) || bars.length === 0) return null;
  const bar = bars[lastStartedAt(bars, start + DOWNBEAT_TOLERANCE)];
  return !!bar && Math.abs(bar.start - start) <= DOWNBEAT_TOLERANCE;
}

/**
 * 0..DOWNBEAT_ACCENT: the pulse with bar accents and hits (see the top of the file).
 * Above 1 only on a loud first beat of a bar.
 */
export function accentedPulseAt(data: AudioAnalysisData, time: number): number {
  let beatPart = 0;
  let lastBeatStart = -Infinity;
  const beatIndex = lastStartedAt(data.beats, time);
  const beat = data.beats[beatIndex];
  if (beat) {
    lastBeatStart = beat.start;
    const since = time - beat.start;
    if (since <= beat.duration * 1.5) {
      const downbeat = isDownbeat(data, beat.start);
      const accent = downbeat === null ? 1 : downbeat ? DOWNBEAT_ACCENT : OFFBEAT_WEIGHT;
      beatPart = envelope(since, BEAT_PULSE_DECAY) * Math.sqrt(Math.max(0, beat.confidence)) * accent;
    }
  }
  const nextBeat = data.beats[beatIndex + 1];

  let hitPart = 0;
  const segments = data.segments;
  if (Array.isArray(segments) && segments.length) {
    const segment = segments[lastStartedAt(segments, time)];
    if (segment) {
      const peakAt = segment.start + Math.min(Math.max(segment.loudness_max_time, 0), segment.duration);
      const jump = segment.loudness_max - segment.loudness_start;
      const nearBeat =
        Math.abs(peakAt - lastBeatStart) < HIT_BEAT_GAP || (!!nextBeat && Math.abs(nextBeat.start - peakAt) < HIT_BEAT_GAP);
      if (jump >= HIT_MIN_JUMP_DB && !nearBeat) {
        const strength = Math.min(1, (jump - HIT_MIN_JUMP_DB) / (HIT_FULL_JUMP_DB - HIT_MIN_JUMP_DB));
        hitPart = HIT_WEIGHT * (0.4 + 0.6 * strength) * envelope(time - peakAt + BEAT_PULSE_ATTACK, HIT_DECAY);
      }
    }
  }

  return Math.max(beatPart, hitPart) * sectionLevel(data, time, ACCENTED_LEVEL_FLOOR);
}
