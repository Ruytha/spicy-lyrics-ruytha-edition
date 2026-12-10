// Piano Sound: plays the Piano Practice part on a recorded piano, over the song, each note as
// it reaches the keyboard. Off unless turned on from the controls menu.
//
// The samples are Salamander Grand Piano (Alexander Holm, CC BY 3.0), served by ruytha.dev:
// one every minor third from A0 to C8, the notes between played by retuning the nearest.
// They're fetched the first time the sound is turned on.
//
// Notes are scheduled a little ahead on the Web Audio clock from Spotify's position. A seek,
// a pause or a song change silences what was already scheduled.
import { $pianoSound } from "../../../utils/stores.ts";
import { SpotifyPlayer } from "../../Global/SpotifyPlayer.ts";
import { FirstNoteFrom, type PianoPart } from "./PianoParts.ts";

const SAMPLES_URL = "https://ruytha.dev/audio/piano/";
const STEPS: Record<string, number> = { C: 0, Ds: 3, Fs: 6, A: 9 };
/** How far ahead notes are put on the audio clock (s). */
const LOOKAHEAD = 0.25;
const TICK_MS = 50;
/** A position this far from where the clock says it should be is a seek (s). */
const JUMP = 0.35;
const VOLUME = 0.55;

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
const samples = new Map<number, AudioBuffer>();
let loading: Promise<void> | null = null;
const voices = new Set<AudioBufferSourceNode>();

/** The part to play, set every frame by PianoPractice.ts while it shows; null stops the sound. */
let part: PianoPart | null = null;
let scheduledUntil = -Infinity;
let last: { position: number; at: number; trackId: string } | null = null;

function sampleNames(): string[] {
  const names = ["A0"];
  for (let octave = 1; octave <= 7; octave++) names.push(`C${octave}`, `Ds${octave}`, `Fs${octave}`, `A${octave}`);
  names.push("C8");
  return names;
}

function load(): Promise<void> {
  loading ??= (async () => {
    ctx ??= new AudioContext();
    master = ctx.createGain();
    master.gain.value = VOLUME;
    master.connect(ctx.destination);
    await Promise.all(
      sampleNames().map(async (name) => {
        const [, step, octave] = name.match(/^([A-Z]s?)(\d)$/) ?? [];
        try {
          const res = await fetch(SAMPLES_URL + name + ".mp3");
          if (!res.ok) return;
          samples.set((Number(octave) + 1) * 12 + STEPS[step], await ctx!.decodeAudioData(await res.arrayBuffer()));
        } catch {
          // A missing sample is covered by its neighbours.
        }
      })
    );
  })().catch(() => {
    loading = null;
  });
  return loading;
}

function nearest(pitch: number): [number, AudioBuffer] | null {
  let best: [number, AudioBuffer] | null = null;
  for (const entry of samples) if (!best || Math.abs(entry[0] - pitch) < Math.abs(best[0] - pitch)) best = entry;
  return best;
}

function silence() {
  voices.forEach((v) => {
    try {
      v.stop();
    } catch {
      // Already stopped.
    }
  });
  voices.clear();
  scheduledUntil = -Infinity;
}

function play(when: number, pitch: number, velocity: number, length: number) {
  const found = nearest(pitch);
  if (!found || !ctx || !master) return;
  const [samplePitch, buffer] = found;
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.playbackRate.value = 2 ** ((pitch - samplePitch) / 12);
  const gain = ctx.createGain();
  const level = Math.pow(0.25 + (velocity / 127) * 0.75, 1.6);
  const end = when + Math.max(0.12, length);
  gain.gain.setValueAtTime(level, when);
  gain.gain.setValueAtTime(level, end);
  gain.gain.setTargetAtTime(0.0001, end, 0.12);
  src.connect(gain).connect(master);
  src.start(when);
  src.stop(end + 0.8);
  voices.add(src);
  src.onended = () => voices.delete(src);
}

function tick() {
  const on = !!part && $pianoSound.get() && SpotifyPlayer.IsPlaying;
  if (!on || !part) {
    if (voices.size || scheduledUntil > -Infinity) silence();
    last = null;
    return;
  }
  if (!samples.size || !ctx) {
    load();
    return;
  }
  if (ctx.state === "suspended") ctx.resume();
  const position = SpotifyPlayer.GetPosition() / 1000;
  const now = ctx.currentTime;
  // Silence on a seek or a new song, so nothing scheduled for the old spot keeps playing.
  if (last && (last.trackId !== part.trackId || Math.abs(position - (last.position + (now - last.at))) > JUMP)) silence();
  last = { position, at: now, trackId: part.trackId };

  const from = Math.max(position, scheduledUntil);
  const until = position + LOOKAHEAD;
  const notes = part.notes;
  for (let i = FirstNoteFrom(part, from); i < notes.length; i++) {
    const n = notes[i];
    if (n.start >= until) break;
    if (n.start < from) continue;
    play(now + (n.start - position), n.pitch, n.velocity, n.end - n.start);
  }
  scheduledUntil = until;
}

setInterval(tick, TICK_MS);
$pianoSound.listen((on) => {
  if (on) load();
  else silence();
});

/** The part Piano Practice is showing, or null when it isn't showing. */
export function SetPianoSoundPart(next: PianoPart | null) {
  if (next !== part) {
    part = next;
    silence();
  }
}

export function TogglePianoSound() {
  $pianoSound.set(!$pianoSound.get());
}
