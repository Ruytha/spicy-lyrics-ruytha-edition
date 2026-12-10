// Piano Practice: a song with a piano part uploaded on ruytha.dev (PianoParts.ts) shows it in
// place of the lyrics, as notes falling onto a keyboard in time with the song. A key lights in
// its part's colour while its note sounds; the first two parts are the right and left hand,
// and a file with both hands in one part is split at middle C (PianoParts.ts).
//
// Turned on from the controls menu, which offers it only for songs that have a part. It stays
// on from song to song, and songs without a part keep their lyrics. Drawn on one canvas, only
// while it shows.
import "../../../css/PianoPractice.css";
import { onAnimationFrame } from "../../../utils/AnimationFrameLoop.ts";
import { $pianoPartAvailable, $pianoPractice } from "../../../utils/stores.ts";
import { SpotifyPlayer } from "../../Global/SpotifyPlayer.ts";
import { PageContainer } from "../../Pages/PageView.ts";
import { FirstNoteFrom, OnPianoPartChange, PianoPartFor, type PianoPart } from "./PianoParts.ts";
import { SetPianoSoundPart } from "./PianoSound.ts";

/** Seconds of music the roll shows above the keys. */
const LOOKAHEAD = 2.6;
/** Part colours, in order: right hand, left hand, then any others. */
const PART_COLORS: [number, number, number][] = [
  [122, 162, 255],
  [255, 143, 199],
  [95, 211, 196],
  [255, 196, 107],
  [181, 140, 255],
  [155, 224, 122],
];
const BLACK = new Set([1, 3, 6, 8, 10]);

type Keyboard = {
  low: number;
  high: number;
  whites: number;
  /** Per pitch: left edge and width as shares of the keyboard's width. */
  x: Float32Array;
  w: Float32Array;
};

/** The keys the part needs, widened to whole octaves (C to B) and at least two of them. */
function keyboardFor(part: PianoPart): Keyboard {
  let low = part.lowest - (part.lowest % 12);
  let high = part.highest + (11 - (part.highest % 12));
  while (high - low + 1 < 24) {
    if (low >= 12) low -= 12;
    else high += 12;
  }
  let whites = 0;
  for (let p = low; p <= high; p++) if (!BLACK.has(p % 12)) whites++;
  const x = new Float32Array(128);
  const w = new Float32Array(128);
  const white = 1 / whites;
  let i = 0;
  for (let p = low; p <= high; p++) {
    if (BLACK.has(p % 12)) {
      w[p] = white * 0.58;
      x[p] = i * white - w[p] / 2;
    } else {
      x[p] = i * white;
      w[p] = white;
      i++;
    }
  }
  return { low, high, whites, x, w };
}

const rgba = ([r, g, b]: [number, number, number], a: number) => `rgba(${r},${g},${b},${a})`;
const colorOf = (part: number) => PART_COLORS[part % PART_COLORS.length];

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  g.beginPath();
  g.roundRect(x, y, w, h, rr);
}

let shownPart: PianoPart | null = null;
let keyboard: Keyboard | null = null;
let roll: HTMLElement | null = null;
let canvas: HTMLCanvasElement | null = null;
let lastPage: HTMLElement | null = null;
/** Pitch → part of the note sounding on it this frame, or -1. */
const sounding = new Int16Array(128);

function remove(page: HTMLElement | null) {
  page?.classList.remove("SL_PianoPractice");
  roll?.remove();
  roll = canvas = null;
  shownPart = keyboard = null;
}

function ensureRoll(container: HTMLElement): HTMLCanvasElement {
  if (roll && canvas && roll.parentElement === container) return canvas;
  placedAt = -Infinity;
  roll?.remove();
  roll = container.ownerDocument.createElement("div");
  roll.className = "SL_PianoRoll";
  roll.setAttribute("aria-hidden", "true");
  canvas = container.ownerDocument.createElement("canvas");
  roll.append(canvas);
  container.append(roll);
  return canvas;
}

function draw(g: CanvasRenderingContext2D, width: number, height: number, dpr: number, part: PianoPart, kb: Keyboard, now: number) {
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, width, height);

  const sideGap = Math.max(12, width * 0.03);
  const left = sideGap;
  const span = width - sideGap * 2;
  const keyH = Math.max(52, Math.min(height * 0.17, 136));
  const bottomGap = Math.max(16, height * 0.04);
  const hitY = height - bottomGap - keyH;
  const pps = hitY / LOOKAHEAD;
  const whiteW = span / kb.whites;

  // A lane line at each C, so the eye can find its octave.
  g.fillStyle = "rgba(255,255,255,0.07)";
  for (let p = kb.low; p <= kb.high; p += 12) g.fillRect(Math.round(left + kb.x[p] * span), 0, 1, hitY);
  g.fillRect(Math.round(left + span), 0, 1, hitY);

  sounding.fill(-1);
  const radius = Math.min(6, whiteW * 0.3);
  const notes = part.notes;
  for (let i = FirstNoteFrom(part, now); i < notes.length; i++) {
    const n = notes[i];
    if (n.start > now + LOOKAHEAD) break;
    if (n.end <= now || n.pitch < kb.low || n.pitch > kb.high) continue;
    const active = n.start <= now;
    if (active) sounding[n.pitch] = n.part;
    const x = left + kb.x[n.pitch] * span;
    const w = kb.w[n.pitch] * span;
    const bottom = Math.min(hitY, hitY - (n.start - now) * pps);
    const top = hitY - (n.end - now) * pps;
    if (bottom - top < 1) continue;
    const color = colorOf(n.part);
    const black = BLACK.has(n.pitch % 12);
    const strength = 0.72 + (n.velocity / 127) * 0.28;
    g.save();
    if (active) {
      g.shadowColor = rgba(color, 0.85);
      g.shadowBlur = 18;
    }
    roundRect(g, x + 1.5, top, w - 3, bottom - top, radius);
    const shade = black ? 0.78 : 1;
    g.fillStyle = rgba(
      [color[0] * shade, color[1] * shade, color[2] * shade],
      active ? 1 : strength * 0.9
    );
    g.fill();
    g.restore();
    // A brighter edge on top, so stacked notes on one key read as separate.
    g.fillStyle = "rgba(255,255,255,0.35)";
    g.fillRect(x + 1.5 + radius, top + 0.5, Math.max(0, w - 3 - radius * 2), 1.5);
  }

  // Where the notes land.
  const glow = g.createLinearGradient(0, hitY - 14, 0, hitY);
  glow.addColorStop(0, "rgba(255,255,255,0)");
  glow.addColorStop(1, "rgba(255,255,255,0.16)");
  g.fillStyle = glow;
  g.fillRect(left, hitY - 14, span, 14);
  g.fillStyle = "rgba(255,255,255,0.55)";
  g.fillRect(left, hitY - 1, span, 2);

  // White keys.
  const keyTop = hitY + 3;
  const labels = whiteW >= 15;
  g.font = `600 ${Math.max(9, Math.min(12, whiteW * 0.42))}px Inter, system-ui, sans-serif`;
  g.textAlign = "center";
  g.textBaseline = "alphabetic";
  for (let p = kb.low; p <= kb.high; p++) {
    if (BLACK.has(p % 12)) continue;
    const x = left + kb.x[p] * span;
    const on = sounding[p];
    roundRect(g, x + 1, keyTop, whiteW - 2, keyH, Math.min(7, whiteW * 0.25));
    g.fillStyle = on >= 0 ? rgba(colorOf(on), 1) : "rgba(244,246,252,0.94)";
    if (on >= 0) {
      g.save();
      g.shadowColor = rgba(colorOf(on), 0.9);
      g.shadowBlur = 22;
      g.fill();
      g.restore();
    } else g.fill();
    if (labels && p % 12 === 0) {
      g.fillStyle = on >= 0 ? "rgba(10,14,30,0.7)" : "rgba(10,14,30,0.38)";
      g.fillText(`C${Math.floor(p / 12) - 1}`, x + whiteW / 2, keyTop + keyH - 8);
    }
  }
  // Black keys over them.
  const blackH = keyH * 0.6;
  for (let p = kb.low; p <= kb.high; p++) {
    if (!BLACK.has(p % 12)) continue;
    const x = left + kb.x[p] * span;
    const w = kb.w[p] * span;
    const on = sounding[p];
    roundRect(g, x, keyTop - 1, w, blackH, Math.min(4, w * 0.25));
    if (on >= 0) {
      g.save();
      g.shadowColor = rgba(colorOf(on), 0.9);
      g.shadowBlur = 16;
      g.fillStyle = rgba(colorOf(on), 1);
      g.fill();
      g.restore();
    } else {
      g.fillStyle = "#17181f";
      g.fill();
      g.fillStyle = "rgba(255,255,255,0.12)";
      g.fillRect(x + 2, keyTop + blackH - 6, Math.max(0, w - 4), 2);
    }
  }
}

/** When the roll last matched the lyrics column (ms); the column only moves with the layout. */
let placedAt = -Infinity;
const PLACE_EVERY_MS = 500;

/** The lyrics keep clear of the cover side with padding, so the roll takes the same column. */
function place(roll: HTMLElement, container: HTMLElement, now: number) {
  if (now - placedAt < PLACE_EVERY_MS) return;
  placedAt = now;
  const content = container.querySelector<HTMLElement>(":scope > .LyricsContent");
  if (!content) return;
  const style = getComputedStyle(content);
  roll.style.left = style.paddingLeft;
  roll.style.right = style.paddingRight;
}

onAnimationFrame((timestamp) => {
  const page = PageContainer;
  const id = SpotifyPlayer.GetId();
  const part = page?.isConnected ? PianoPartFor(id) : null;
  if ($pianoPartAvailable.get() !== !!part) $pianoPartAvailable.set(!!part);

  if (lastPage && lastPage !== page) remove(lastPage);
  lastPage = page;
  // The sidebar card is too small to play from.
  const on = !!part && !!page && $pianoPractice.get() && !page.classList.contains("CardMode");
  SetPianoSoundPart(on ? part : null);
  if (!on || !page || !part) {
    if (roll) remove(page);
    return;
  }
  const container = page.querySelector<HTMLElement>(".ContentBox .LyricsContainer");
  if (!container) return;
  page.classList.add("SL_PianoPractice");
  const target = ensureRoll(container);
  place(roll!, container, timestamp);
  if (shownPart !== part) {
    shownPart = part;
    keyboard = keyboardFor(part);
  }

  const dpr = Math.min(2, page.ownerDocument.defaultView?.devicePixelRatio || 1);
  const width = target.clientWidth;
  const height = target.clientHeight;
  if (!width || !height) return;
  if (target.width !== Math.round(width * dpr) || target.height !== Math.round(height * dpr)) {
    target.width = Math.round(width * dpr);
    target.height = Math.round(height * dpr);
  }
  const g = target.getContext("2d");
  if (!g) return;
  draw(g, width, height, dpr, part, keyboard!, SpotifyPlayer.GetPosition() / 1000);
});

// A part arriving for the playing song shows at once, not on the next frame's lookup.
OnPianoPartChange((trackId) => {
  if (trackId === SpotifyPlayer.GetId()) $pianoPartAvailable.set(!!PianoPartFor(trackId));
});

export function TogglePianoPractice() {
  $pianoPractice.set(!$pianoPractice.get());
}
