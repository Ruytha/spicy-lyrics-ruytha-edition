import type { AudioAnalysisData } from "../DynamicBG/BackgroundAnimationController.ts";
import { lastStartedAt } from "../DynamicBG/BeatPulse.ts";

/**
 * Edit Mode's timing: turns the playing position into the strength of each effect, from
 * the song's audio analysis. Only arithmetic, so tests can load it.
 *
 * Each moment the music marks fires an impulse that then decays:
 * - **Beat:** a zoom punch. The first beat of a bar punches harder and shakes the frame.
 * - **Hit:** a sharp loudness jump between beats (a snare, a stab) punches lightly and
 *   splits the cover's colours.
 * - **Drop:** a section that starts much louder than the one before flashes, punches
 *   hardest and shakes the most.
 *
 * Quiet sections scale every impulse down. A seek, or a jump in the position, re-syncs
 * without firing what was skipped.
 */

/** Zoom punch decay (per second), and each impulse's size. */
const PUNCH_DECAY = 8;
const PUNCH_BEAT = 0.55;
const PUNCH_DOWNBEAT = 1;
const PUNCH_HIT = 0.4;
const PUNCH_DROP = 1.8;

/** Shake: decay (per second), wobble frequency (Hz), and each impulse's size. */
const SHAKE_DECAY = 11;
const SHAKE_FREQUENCY = 13;
const SHAKE_DOWNBEAT = 0.55;
const SHAKE_DROP = 1;

/** Colour split decay (per second), and each impulse's size. */
const RGB_DECAY = 9;
const RGB_DOWNBEAT = 0.6;
const RGB_HIT = 0.8;
const RGB_DROP = 1;

/** Flash decay (per second). Drops only, and never two within FLASH_MIN_GAP seconds. */
const FLASH_DECAY = 5;
const FLASH_MIN_GAP = 1.5;

/** A section this much louder than the one before is a drop (dB). Loud masters rarely jump more between sections. */
const DROP_RISE_DB = 3;
/** A segment whose loudness jumps this much from its start to its peak is a hit (dB). */
const HIT_JUMP_DB = 10;
/** A hit this close to a beat is that beat (seconds). */
const HIT_BEAT_GAP = 0.09;
/** How close a beat has to start to a bar's to be its first (seconds). */
const DOWNBEAT_TOLERANCE = 0.08;
/** A position this far from where playback should have reached is a seek (seconds). */
const SEEK_THRESHOLD = 0.5;
/** Impulses for a moment fired later than this after it are dropped as stale (seconds). */
const LATE_LIMIT = 0.15;

export interface EditFrame {
  /** Zoom punch, 0 at rest, about 2 at its strongest. */
  punch: number;
  /** Shake offset, -1..1 on each axis. */
  shakeX: number;
  shakeY: number;
  /** Colour split, 0..1. */
  rgb: number;
  /** Flash, 0..1. */
  flash: number;
  /** What the music marked this frame: "beat", "downbeat" (first of a bar), "drop", or null. */
  event: "beat" | "downbeat" | "drop" | null;
}

export class EditDirector {
  private punch = 0;
  private shake = 0;
  private shakePhase = 0;
  private shakeAngle = 0;
  private rgb = 0;
  private flash = 0;
  private lastFlashAt = -Infinity;

  private lastPosition: number | null = null;
  private beatIndex = -1;
  private segmentIndex = -1;
  private sectionIndex = -1;
  private data: AudioAnalysisData | null = null;
  private event: EditFrame["event"] = null;

  /** Index of the bar `position` is in (counting from the song's start), or -1 without bars. */
  barAt(position: number): number {
    const bars = this.data?.bars;
    return Array.isArray(bars) && bars.length ? lastStartedAt(bars, position) : -1;
  }

  /** Seconds per beat, from the song's tempo; half a second without one. */
  beatLength(): number {
    const tempo = this.data?.track?.tempo;
    return tempo && tempo > 30 ? 60 / tempo : 0.5;
  }

  /** Which section of the song `position` is in, or -1 without an analysis. */
  sectionAt(position: number): number {
    return this.data ? lastStartedAt(this.data.sections, position) : -1;
  }

  /** Drops every impulse and the place in the song, e.g. when the track changes. */
  reset(data: AudioAnalysisData | null) {
    this.data = data;
    this.punch = this.shake = this.rgb = this.flash = 0;
    this.lastPosition = null;
    this.lastFlashAt = -Infinity;
  }

  /** Advances by `dt` seconds to `position` (seconds into the track). `random` is for tests. */
  step(position: number, dt: number, playing: boolean, random: () => number = Math.random): EditFrame {
    const data = this.data;
    this.event = null;
    if (data && playing) {
      const expected = this.lastPosition === null ? null : this.lastPosition + dt;
      if (expected === null || Math.abs(position - expected) > SEEK_THRESHOLD || position < this.lastPosition!) {
        this.sync(data, position);
      } else {
        this.fire(data, position, random);
      }
      this.lastPosition = position;
    } else {
      this.lastPosition = null;
    }

    const fade = (decay: number) => Math.exp(-decay * dt);
    this.punch *= fade(PUNCH_DECAY);
    this.shake *= fade(SHAKE_DECAY);
    this.rgb *= fade(RGB_DECAY);
    this.flash *= fade(FLASH_DECAY);
    this.shakePhase += dt * SHAKE_FREQUENCY * Math.PI * 2;

    const wobble = Math.sin(this.shakePhase) * this.shake;
    return {
      punch: this.punch,
      shakeX: Math.cos(this.shakeAngle) * wobble,
      shakeY: Math.sin(this.shakeAngle) * wobble,
      rgb: Math.min(1, this.rgb),
      flash: Math.min(1, this.flash),
      event: this.event,
    };
  }

  private sync(data: AudioAnalysisData, position: number) {
    // The gap between flashes is kept in song time: after a seek, replaying a drop that
    // already flashed has to flash again.
    this.lastFlashAt = -Infinity;
    this.beatIndex = lastStartedAt(data.beats, position);
    this.segmentIndex = Array.isArray(data.segments) ? lastStartedAt(data.segments, position) : -1;
    this.sectionIndex = lastStartedAt(data.sections, position);
  }

  private level(data: AudioAnalysisData, position: number): number {
    const section = data.sections[lastStartedAt(data.sections, position)];
    const loudness = section?.loudness ?? data.track.loudness;
    return Math.min(1, Math.max(0.25, (loudness + 30) / 25));
  }

  private isDownbeat(data: AudioAnalysisData, start: number): boolean {
    const bars = data.bars;
    if (!Array.isArray(bars) || bars.length === 0) return false;
    const bar = bars[lastStartedAt(bars, start + DOWNBEAT_TOLERANCE)];
    return !!bar && Math.abs(bar.start - start) <= DOWNBEAT_TOLERANCE;
  }

  private kickShake(size: number, random: () => number) {
    if (size <= this.shake) return;
    this.shake = size;
    this.shakePhase = Math.PI / 2;
    this.shakeAngle = random() * Math.PI * 2;
  }

  private fire(data: AudioAnalysisData, position: number, random: () => number) {
    const level = this.level(data, position);

    // Drops: a section that starts much louder than the one before.
    const sectionIndex = lastStartedAt(data.sections, position);
    if (sectionIndex > this.sectionIndex) {
      const section = data.sections[sectionIndex];
      const previous = data.sections[sectionIndex - 1];
      const late = position - section.start;
      if (
        previous &&
        late <= LATE_LIMIT &&
        section.loudness - previous.loudness >= DROP_RISE_DB &&
        section.start - this.lastFlashAt >= FLASH_MIN_GAP
      ) {
        this.lastFlashAt = section.start;
        this.flash = Math.max(this.flash, Math.min(1, level));
        this.punch = Math.max(this.punch, PUNCH_DROP * level);
        this.rgb = Math.max(this.rgb, RGB_DROP);
        this.kickShake(SHAKE_DROP * level, random);
        this.event = "drop";
      }
      this.sectionIndex = sectionIndex;
    }

    // Beats.
    const beatIndex = lastStartedAt(data.beats, position);
    if (beatIndex > this.beatIndex) {
      const beat = data.beats[beatIndex];
      if (position - beat.start <= LATE_LIMIT) {
        const strength = Math.sqrt(Math.max(0, beat.confidence)) * level;
        if (this.isDownbeat(data, beat.start)) {
          this.event ??= "downbeat";
          this.punch = Math.max(this.punch, PUNCH_DOWNBEAT * strength);
          this.rgb = Math.max(this.rgb, RGB_DOWNBEAT * strength);
          this.kickShake(SHAKE_DOWNBEAT * strength, random);
        } else {
          this.event ??= "beat";
          this.punch = Math.max(this.punch, PUNCH_BEAT * strength);
        }
      }
      this.beatIndex = beatIndex;
    }

    // Hits between the beats.
    const segments = data.segments;
    if (!Array.isArray(segments)) return;
    const segmentIndex = lastStartedAt(segments, position);
    if (segmentIndex > this.segmentIndex) {
      const segment = segments[segmentIndex];
      const jump = segment.loudness_max - segment.loudness_start;
      const near = lastStartedAt(data.beats, segment.start + HIT_BEAT_GAP);
      const nearBeat = [data.beats[near], data.beats[near - 1]].some(
        (b) => !!b && Math.abs(b.start - segment.start) < HIT_BEAT_GAP
      );
      if (position - segment.start <= LATE_LIMIT && jump >= HIT_JUMP_DB && !nearBeat) {
        this.punch = Math.max(this.punch, PUNCH_HIT * level);
        this.rgb = Math.max(this.rgb, RGB_HIT * level);
      }
      this.segmentIndex = segmentIndex;
    }
  }
}
