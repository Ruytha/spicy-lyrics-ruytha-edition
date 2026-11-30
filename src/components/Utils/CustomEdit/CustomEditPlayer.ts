// Custom edits: an edit made by hand in the web editor, played back in time with the song.
//
// An edit is a JSON document (CustomEdit): text clips on a timeline, each with a style,
// an entrance and an exit, and keyframes for its position, size, angle and so on; effects
// at points in time (flash, shake, punch, RGB split, invert, blur, strobe); background
// segments; and a camera with its own keyframes that moves the whole frame.
//
// The player draws any moment of it from the time alone, with no state carried between
// frames, so seeking, scrubbing and rewinding all just work. It has no dependencies and
// brings its own styles, so the same file runs in Spicy Lyrics and in the editor page.

export const CUSTOM_EDIT_VERSION = 1;

export const EASES = ["linear", "in", "out", "inOut", "back", "elastic", "bounce", "hold"] as const;
export type Ease = (typeof EASES)[number];

export type Keyframe = { t: number; v: number; ease?: Ease };

export const CLIP_PROPS = ["x", "y", "scale", "rotate", "rotateX", "rotateY", "opacity", "blur", "skew", "spacing"] as const;
export type ClipProp = (typeof CLIP_PROPS)[number];
export const CAMERA_PROPS = ["x", "y", "scale", "rotate", "rotateX", "rotateY"] as const;
export type CameraProp = (typeof CAMERA_PROPS)[number];

export const ANIMS = [
  "none",
  "fade",
  "pop",
  "slideUp",
  "slideDown",
  "slideLeft",
  "slideRight",
  "zoom",
  "blur",
  "spin",
  "glitch",
  "drop",
] as const;
export type AnimType = (typeof ANIMS)[number];
export type Anim = { type: AnimType; dur: number };

export const WORD_ANIMS = ["none", "fade", "pop", "rise", "slam", "blur"] as const;
export type WordAnim = (typeof WORD_ANIMS)[number];

export const REVEALS = ["line", "word", "letter"] as const;
export type Reveal = (typeof REVEALS)[number];

export const FONTS = {
  poppins: { family: "'Poppins', sans-serif", weight: 900 },
  anton: { family: "'Anton', sans-serif", weight: 400 },
  bebas: { family: "'Bebas Neue', sans-serif", weight: 400 },
  inter: { family: "'Inter', sans-serif", weight: 800 },
  serif: { family: "'Playfair Display', serif", weight: 900 },
  mono: { family: "'JetBrains Mono', monospace", weight: 800 },
  marker: { family: "'Permanent Marker', cursive", weight: 400 },
} as const;
export type FontName = keyof typeof FONTS;

export const FONTS_URL =
  "https://fonts.googleapis.com/css2?family=Anton&family=Bebas+Neue&family=Inter:ital,wght@0,800;1,800" +
  "&family=JetBrains+Mono:wght@800&family=Permanent+Marker&family=Playfair+Display:ital,wght@0,900;1,900" +
  "&family=Poppins:ital,wght@0,900;1,900&display=swap";

export type EditWord = { text: string; start: number; end: number };

export type ClipStyle = {
  font: FontName;
  italic: boolean;
  upper: boolean;
  /** Font size, in percent of the frame's shorter side. */
  size: number;
  color: string;
  /** The word being sung, when it differs from the rest (empty: same colour). */
  activeColor: string;
  stroke: string;
  strokeWidth: number;
  /** Glow round the letters, 0 to 1. */
  glow: number;
  /** A box behind the text (empty: none). */
  box: string;
  align: "left" | "center" | "right";
  /** Widest the text runs before wrapping, in percent of the frame's width. */
  width: number;
};

export type Clip = {
  id: string;
  /** Start and end on the song's clock, in ms. */
  start: number;
  end: number;
  text: string;
  /** Word timings from a synced lyrics file (ms, on the song's clock). */
  words?: EditWord[];
  reveal: Reveal;
  wordAnim: WordAnim;
  style: ClipStyle;
  /** Values the clip holds where a property has no keyframes. x/y are percent of the frame. */
  props: Record<ClipProp, number>;
  /** Keyframes, with times from the clip's start. */
  keyframes: Partial<Record<ClipProp, Keyframe[]>>;
  enter: Anim;
  exit: Anim;
  /** Higher draws on top. */
  layer: number;
};

export const EFFECTS = ["flash", "strobe", "shake", "punch", "rgb", "invert", "blur"] as const;
export type EffectType = (typeof EFFECTS)[number];
export type Effect = { id: string; t: number; dur: number; type: EffectType; amount: number; color: string };

export const BACKGROUNDS = ["solid", "gradient", "stripes", "rings", "grid", "dots", "burst", "image"] as const;
export type BackgroundKind = (typeof BACKGROUNDS)[number];
export type Background = {
  id: string;
  start: number;
  end: number;
  kind: BackgroundKind;
  colors: [string, string, string];
  image: string;
  speed: number;
};

export const ASPECTS = ["9:16", "16:9", "1:1", "fill"] as const;
export type Aspect = (typeof ASPECTS)[number];

export type CustomEdit = {
  v: typeof CUSTOM_EDIT_VERSION;
  /** The Spotify track the edit belongs to (the 22-character id). */
  trackId: string;
  title: string;
  artist: string;
  durationMs: number;
  /** Added to the song's position before drawing, to line the edit up (ms). */
  offsetMs: number;
  aspect: Aspect;
  /** The background outside any background segment. */
  base: Background;
  clips: Clip[];
  effects: Effect[];
  backgrounds: Background[];
  /** The camera moves the whole frame; keyframe times are on the song's clock. */
  camera: { props: Record<CameraProp, number>; keyframes: Partial<Record<CameraProp, Keyframe[]>> };
  updatedAt?: number;
};

export const CLIP_DEFAULTS: Record<ClipProp, number> = {
  x: 50,
  y: 50,
  scale: 1,
  rotate: 0,
  rotateX: 0,
  rotateY: 0,
  opacity: 1,
  blur: 0,
  skew: 0,
  spacing: 0,
};
export const CAMERA_DEFAULTS: Record<CameraProp, number> = { x: 0, y: 0, scale: 1, rotate: 0, rotateX: 0, rotateY: 0 };

export const DEFAULT_STYLE: ClipStyle = {
  font: "poppins",
  italic: false,
  upper: true,
  size: 11,
  color: "#ffffff",
  activeColor: "",
  stroke: "",
  strokeWidth: 0,
  glow: 0,
  box: "",
  align: "center",
  width: 90,
};

// ─── Validation ──────────────────────────────────────────────────────────────
//
// An edit comes over the network, so every field is checked and anything off is replaced
// with its default rather than trusted. Strings that end up in styles are kept to colours
// and https image URLs.

const MAX_CLIPS = 2000;
const MAX_EFFECTS = 4000;
const MAX_KEYFRAMES = 400;
const MAX_TEXT = 400;

const isObj = (v: unknown): v is Record<string, any> => !!v && typeof v === "object" && !Array.isArray(v);
const num = (v: unknown, fallback: number, min = -1e7, max = 1e7) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
const pick = <T extends string>(v: unknown, list: readonly T[], fallback: T): T =>
  list.includes(v as T) ? (v as T) : fallback;
const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
const COLOR = /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|hsla?\([\d\s.,%deg]+\)|transparent)$/i;
const color = (v: unknown, fallback: string) => (typeof v === "string" && COLOR.test(v.trim()) ? v.trim() : fallback);
const image = (v: unknown) => (typeof v === "string" && /^https:\/\/[^\s"'()\\]+$/.test(v) && v.length < 1000 ? v : "");
const id = (v: unknown) => (typeof v === "string" && /^[\w-]{1,40}$/.test(v) ? v : Math.random().toString(36).slice(2, 10));

function keyframes<K extends string>(v: unknown, props: readonly K[]): Partial<Record<K, Keyframe[]>> {
  const out: Partial<Record<K, Keyframe[]>> = {};
  if (!isObj(v)) return out;
  for (const prop of props) {
    const list = v[prop];
    if (!Array.isArray(list) || !list.length) continue;
    out[prop] = list
      .slice(0, MAX_KEYFRAMES)
      .filter(isObj)
      .map((k) => ({ t: num(k.t, 0, -1e7, 1e7), v: num(k.v, 0), ease: pick(k.ease, EASES, "inOut") }))
      .sort((a, b) => a.t - b.t);
  }
  return out;
}

function props<K extends string>(v: unknown, defaults: Record<K, number>): Record<K, number> {
  const out = { ...defaults };
  if (isObj(v)) for (const key of Object.keys(defaults) as K[]) out[key] = num(v[key], defaults[key]);
  return out;
}

function background(v: unknown, fallbackKind: BackgroundKind = "solid"): Background {
  const b = isObj(v) ? v : {};
  const colors = Array.isArray(b.colors) ? b.colors : [];
  return {
    id: id(b.id),
    start: num(b.start, 0, 0),
    end: num(b.end, 0, 0),
    kind: pick(b.kind, BACKGROUNDS, fallbackKind),
    colors: [color(colors[0], "#0f0f11"), color(colors[1], "#f5a3a3"), color(colors[2], "#ffffff")],
    image: image(b.image),
    speed: num(b.speed, 1, 0, 20),
  };
}

function anim(v: unknown, fallback: Anim): Anim {
  return isObj(v) ? { type: pick(v.type, ANIMS, fallback.type), dur: num(v.dur, fallback.dur, 0, 10000) } : { ...fallback };
}

function clip(v: Record<string, any>): Clip {
  const s = isObj(v.style) ? v.style : {};
  const start = num(v.start, 0, 0);
  return {
    id: id(v.id),
    start,
    end: Math.max(start + 1, num(v.end, start + 2000, 0)),
    text: str(v.text, MAX_TEXT),
    words: Array.isArray(v.words)
      ? v.words
          .slice(0, 200)
          .filter(isObj)
          .map((w) => ({ text: str(w.text, 80), start: num(w.start, start, 0), end: num(w.end, start, 0) }))
      : undefined,
    reveal: pick(v.reveal, REVEALS, "word"),
    wordAnim: pick(v.wordAnim, WORD_ANIMS, "pop"),
    style: {
      font: pick(s.font, Object.keys(FONTS) as FontName[], DEFAULT_STYLE.font),
      italic: s.italic === true,
      upper: s.upper !== false,
      size: num(s.size, DEFAULT_STYLE.size, 1, 80),
      color: color(s.color, DEFAULT_STYLE.color),
      activeColor: s.activeColor ? color(s.activeColor, "") : "",
      stroke: s.stroke ? color(s.stroke, "") : "",
      strokeWidth: num(s.strokeWidth, 0, 0, 20),
      glow: num(s.glow, 0, 0, 1),
      box: s.box ? color(s.box, "") : "",
      align: pick(s.align, ["left", "center", "right"] as const, "center"),
      width: num(s.width, DEFAULT_STYLE.width, 10, 100),
    },
    props: props(v.props, CLIP_DEFAULTS),
    keyframes: keyframes(v.keyframes, CLIP_PROPS),
    enter: anim(v.enter, { type: "pop", dur: 250 }),
    exit: anim(v.exit, { type: "fade", dur: 200 }),
    layer: num(v.layer, 0, -100, 100),
  };
}

/** Checks an edit from anywhere and returns a clean copy, or null when it isn't one. */
export function ValidateEdit(input: unknown): CustomEdit | null {
  if (!isObj(input) || input.v !== CUSTOM_EDIT_VERSION) return null;
  const trackId = typeof input.trackId === "string" && /^[A-Za-z0-9]{22}$/.test(input.trackId) ? input.trackId : "";
  const cam = isObj(input.camera) ? input.camera : {};
  return {
    v: CUSTOM_EDIT_VERSION,
    trackId,
    title: str(input.title, 200),
    artist: str(input.artist, 200),
    durationMs: num(input.durationMs, 0, 0, 3_600_000),
    offsetMs: num(input.offsetMs, 0, -60_000, 60_000),
    aspect: pick(input.aspect, ASPECTS, "9:16"),
    base: background(input.base),
    clips: (Array.isArray(input.clips) ? input.clips : []).slice(0, MAX_CLIPS).filter(isObj).map(clip),
    effects: (Array.isArray(input.effects) ? input.effects : [])
      .slice(0, MAX_EFFECTS)
      .filter(isObj)
      .map((e) => ({
        id: id(e.id),
        t: num(e.t, 0, 0),
        dur: num(e.dur, 300, 1, 60_000),
        type: pick(e.type, EFFECTS, "flash"),
        amount: num(e.amount, 1, 0, 5),
        color: color(e.color, "#ffffff"),
      })),
    backgrounds: (Array.isArray(input.backgrounds) ? input.backgrounds : []).slice(0, 500).filter(isObj).map((b) => background(b)),
    camera: { props: props(cam.props, CAMERA_DEFAULTS), keyframes: keyframes(cam.keyframes, CAMERA_PROPS) },
    updatedAt: num(input.updatedAt, 0, 0),
  };
}

/** A new, empty edit. */
export function NewEdit(): CustomEdit {
  return ValidateEdit({ v: CUSTOM_EDIT_VERSION, base: { kind: "solid", colors: ["#0f0f11", "#f5a3a3", "#ffffff"] } })!;
}

/** A new clip with the default look. */
export function NewClip(start: number, end: number, text: string, words?: EditWord[]): Clip {
  return clip({ start, end, text, words });
}

// ─── Timing ──────────────────────────────────────────────────────────────────

const clamp01 = (p: number) => (p < 0 ? 0 : p > 1 ? 1 : p);

export function ApplyEase(ease: Ease | undefined, p: number): number {
  p = clamp01(p);
  switch (ease) {
    case "linear":
      return p;
    case "in":
      return p * p * p;
    case "out":
      return 1 - (1 - p) ** 3;
    case "back": {
      const c = 1.70158;
      return 1 + (c + 1) * (p - 1) ** 3 + c * (p - 1) ** 2;
    }
    case "elastic":
      return p === 0 || p === 1 ? p : 2 ** (-10 * p) * Math.sin((p * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1;
    case "bounce": {
      const n = 7.5625;
      const d = 2.75;
      if (p < 1 / d) return n * p * p;
      if (p < 2 / d) return n * (p -= 1.5 / d) * p + 0.75;
      if (p < 2.5 / d) return n * (p -= 2.25 / d) * p + 0.9375;
      return n * (p -= 2.625 / d) * p + 0.984375;
    }
    case "hold":
      return p < 1 ? 0 : 1;
    default:
      return p < 0.5 ? 4 * p * p * p : 1 - (-2 * p + 2) ** 3 / 2;
  }
}

/**
 * A property's value at time t: its keyframes eased between (the ease on a keyframe shapes
 * the run out of it), held flat before the first and after the last; or its plain value.
 */
export function Sample(list: Keyframe[] | undefined, t: number, fallback: number): number {
  if (!list || !list.length) return fallback;
  if (t <= list[0].t) return list[0].v;
  const last = list[list.length - 1];
  if (t >= last.t) return last.v;
  let i = 1;
  while (list[i].t < t) i++;
  const a = list[i - 1];
  const b = list[i];
  const p = b.t === a.t ? 1 : (t - a.t) / (b.t - a.t);
  return a.v + (b.v - a.v) * ApplyEase(a.ease ?? "inOut", p);
}

/** Cheap repeatable noise, -1 to 1, for shakes and glitches. */
const noise = (seed: number) => {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
};

type Look = { x: number; y: number; scale: number; rotate: number; opacity: number; blur: number };

/** How an entrance (p rising 0→1) or an exit (p falling 1→0) shifts the clip. */
function animate(type: AnimType, p: number, seed: number, look: Look) {
  if (type === "none" || p >= 1) return;
  const out = ApplyEase("out", p);
  switch (type) {
    case "fade":
      look.opacity *= p;
      break;
    case "pop":
      look.scale *= 0.35 + 0.65 * ApplyEase("back", p);
      look.opacity *= clamp01(p * 3);
      break;
    case "slideUp":
      look.y += (1 - out) * 14;
      look.opacity *= clamp01(p * 2);
      break;
    case "slideDown":
      look.y -= (1 - out) * 14;
      look.opacity *= clamp01(p * 2);
      break;
    case "slideLeft":
      look.x += (1 - out) * 20;
      look.opacity *= clamp01(p * 2);
      break;
    case "slideRight":
      look.x -= (1 - out) * 20;
      look.opacity *= clamp01(p * 2);
      break;
    case "zoom":
      look.scale *= 1 + (1 - out) * 2.5;
      look.opacity *= clamp01(p * 2);
      break;
    case "blur":
      look.blur += (1 - out) * 24;
      look.opacity *= p;
      break;
    case "spin":
      look.rotate += (1 - out) * -200;
      look.scale *= out;
      break;
    case "glitch": {
      const step = Math.floor(p * 12);
      look.x += noise(seed + step) * 6 * (1 - p);
      look.y += noise(seed + step + 50) * 2 * (1 - p);
      look.opacity *= step % 3 === 1 ? 0.3 : 1;
      break;
    }
    case "drop":
      look.y -= (1 - ApplyEase("bounce", p)) * 45;
      break;
  }
}

/** The words of a clip, timed: from the lyrics file, or spread over the first part of it. */
export function ClipWords(c: Clip): EditWord[] {
  if (c.words && c.words.length) return c.words;
  const parts = c.text.split(/\s+/).filter(Boolean);
  const span = Math.min((c.end - c.start) * 0.6, parts.length * 260);
  return parts.map((text, i) => ({
    text,
    start: c.start + (span * i) / Math.max(1, parts.length),
    end: c.start + (span * (i + 1)) / Math.max(1, parts.length),
  }));
}

/** Whether a clip shows at time t. */
export const ClipActive = (c: Clip, t: number) => t >= c.start && t < c.end;

// ─── Styles ──────────────────────────────────────────────────────────────────

const STYLE_ID = "ce-player-style";
const CSS = `
.CE_Host{position:absolute;inset:0;overflow:hidden;contain:strict;background:#000;pointer-events:none;user-select:none}
.CE_Bg{position:absolute;inset:-6%;--a:#0f0f11;--b:#f5a3a3;--c:#fff;--p:0}
.CE_Bg[data-kind=solid]{background:var(--a)}
.CE_Bg[data-kind=gradient]{background:linear-gradient(calc(135deg + var(--p) * 360deg),var(--a),var(--b),var(--c))}
.CE_Bg[data-kind=stripes]{background:repeating-linear-gradient(45deg,var(--a) calc(var(--p) * 12cqmin),var(--a) calc(var(--p) * 12cqmin + 6cqmin),var(--b) calc(var(--p) * 12cqmin + 6cqmin),var(--b) calc(var(--p) * 12cqmin + 12cqmin))}
.CE_Bg[data-kind=rings]{background:repeating-radial-gradient(circle,var(--a) calc(var(--p) * 14cqmin),var(--a) calc(var(--p) * 14cqmin + 7cqmin),var(--b) calc(var(--p) * 14cqmin + 7cqmin),var(--b) calc(var(--p) * 14cqmin + 14cqmin))}
.CE_Bg[data-kind=grid]{background-color:var(--a);background-image:linear-gradient(var(--b) 0.5cqmin,transparent 0.5cqmin),linear-gradient(90deg,var(--b) 0.5cqmin,transparent 0.5cqmin);background-size:10cqmin 10cqmin;background-position:0 calc(var(--p) * 10cqmin)}
.CE_Bg[data-kind=dots]{background-color:var(--a);background-image:radial-gradient(circle,var(--b) 1.4cqmin,transparent 1.6cqmin);background-size:8cqmin 8cqmin;background-position:calc(var(--p) * 8cqmin) calc(var(--p) * 8cqmin)}
.CE_Bg[data-kind=burst]{background:repeating-conic-gradient(from calc(var(--p) * 30deg),var(--a) 0 15deg,var(--b) 15deg 30deg)}
.CE_Bg[data-kind=image]{background:var(--a) center/cover no-repeat;background-image:var(--img);scale:calc(1.04 + var(--p) * 0.08)}
.CE_Frame{position:absolute;inset:0;margin:auto;max-width:100%;max-height:100%;container-type:size;overflow:hidden}
.CE_Host[data-aspect="9:16"] .CE_Frame{aspect-ratio:9/16}
.CE_Host[data-aspect="16:9"] .CE_Frame{aspect-ratio:16/9}
.CE_Host[data-aspect="1:1"] .CE_Frame{aspect-ratio:1}
.CE_Host:not([data-aspect=fill]) .CE_Frame{box-shadow:0 0 0 100vmax rgb(0 0 0 / .45)}
/* Flat on purpose: a 3D context here hides the text in some Chromium builds while the camera turns.
   Each clip carries its own perspective instead. */
.CE_World{position:absolute;inset:0;--rgb:0}
.CE_Clip{position:absolute;left:0;top:0;line-height:1.02;white-space:normal;overflow-wrap:break-word;text-wrap:balance;will-change:transform,opacity}
.CE_Host .CE_Clip,.CE_Host .CE_Clip *{font-family:var(--ce-font) !important;font-weight:var(--ce-weight) !important}
.CE_Clip.Boxed{padding:.08em .28em;border-radius:.12em}
.CE_Clip .W{display:inline-block;white-space:pre;transform-origin:50% 70%}
.CE_Clip .W.Hidden{visibility:hidden}
.CE_Clip .L.Hidden{visibility:hidden}
.CE_World.RGB .CE_Clip{text-shadow:calc(var(--rgb) * 1px) 0 rgb(255 0 70 / .85),calc(var(--rgb) * -1px) 0 rgb(0 220 255 / .85)}
.CE_Flash{position:absolute;inset:0;opacity:0;pointer-events:none}
`;

function injectStyles(doc: Document) {
  if (!doc.getElementById(STYLE_ID)) {
    const style = doc.createElement("style");
    style.id = STYLE_ID;
    style.textContent = CSS;
    doc.head.append(style);
  }
  if (!doc.querySelector("link[data-ce-fonts]")) {
    const link = doc.createElement("link");
    link.rel = "stylesheet";
    link.href = FONTS_URL;
    link.dataset.ceFonts = "";
    doc.head.append(link);
  }
}

// ─── Player ──────────────────────────────────────────────────────────────────

type ClipView = { clip: Clip; el: HTMLElement; words: HTMLElement[]; letters: HTMLElement[][]; timed: EditWord[]; key: string };

const WORD_IN = 180;

export class CustomEditPlayer {
  readonly host: HTMLElement;
  private bg: HTMLElement;
  private frame: HTMLElement;
  private world: HTMLElement;
  private flash: HTMLElement;
  private edit: CustomEdit | null = null;
  private views = new Map<string, ClipView>();
  private bgKey = "";
  /** Leaves out the flashes, strobes and inverts (for people who'd rather not see them). */
  noFlashes = false;

  constructor(parent: HTMLElement) {
    const doc = parent.ownerDocument;
    injectStyles(doc);
    this.host = doc.createElement("div");
    this.host.className = "CE_Host";
    this.host.setAttribute("aria-hidden", "true");
    this.host.innerHTML = `<div class="CE_Bg"></div><div class="CE_Frame"><div class="CE_World"></div><div class="CE_Flash"></div></div>`;
    this.bg = this.host.querySelector(".CE_Bg")!;
    this.frame = this.host.querySelector(".CE_Frame")!;
    this.world = this.host.querySelector(".CE_World")!;
    this.flash = this.host.querySelector(".CE_Flash")!;
    parent.append(this.host);
  }

  /** Swaps in an edit (or changes to the same one: clips are rebuilt only where they changed). */
  load(edit: CustomEdit) {
    this.edit = edit;
    this.host.dataset.aspect = edit.aspect;
    const keep = new Set(edit.clips.map((c) => c.id));
    for (const [cid, view] of this.views) {
      if (!keep.has(cid)) {
        view.el.remove();
        this.views.delete(cid);
      }
    }
    this.bgKey = "";
  }

  destroy() {
    this.host.remove();
    this.views.clear();
  }

  /** The clip's element, built (or rebuilt when its text or look changed). */
  private view(c: Clip): ClipView {
    const timed = c.reveal === "line" ? [] : ClipWords(c);
    const key = JSON.stringify([c.text, c.reveal, c.style, timed.map((w) => w.text)]);
    const old = this.views.get(c.id);
    if (old && old.key === key) {
      old.clip = c;
      old.timed = timed;
      return old;
    }
    old?.el.remove();
    const doc = this.host.ownerDocument;
    const el = doc.createElement("div");
    el.className = "CE_Clip";
    el.dataset.id = c.id;
    const s = c.style;
    const font = FONTS[s.font];
    el.style.setProperty("--ce-font", font.family);
    el.style.setProperty("--ce-weight", String(font.weight));
    el.style.fontSize = `${s.size}cqmin`;
    el.style.fontStyle = s.italic ? "italic" : "normal";
    el.style.textTransform = s.upper ? "uppercase" : "none";
    el.style.color = s.color;
    el.style.textAlign = s.align;
    el.style.width = "max-content";
    el.style.maxWidth = `${s.width}cqw`;
    if (s.stroke && s.strokeWidth > 0) {
      el.style.setProperty("-webkit-text-stroke", `${s.strokeWidth / 100}em ${s.stroke}`);
      el.style.setProperty("paint-order", "stroke fill");
    }
    if (s.glow > 0) el.style.filter = `drop-shadow(0 0 ${(s.glow * 0.4).toFixed(2)}em ${s.color})`;
    if (s.box) {
      el.classList.add("Boxed");
      el.style.background = s.box;
    }
    const words: HTMLElement[] = [];
    const letters: HTMLElement[][] = [];
    const parts = c.reveal === "line" ? [c.text] : timed.map((w) => w.text);
    parts.forEach((text, i) => {
      if (i) el.append(doc.createTextNode(" "));
      const w = doc.createElement("span");
      w.className = "W";
      const row: HTMLElement[] = [];
      if (c.reveal === "letter") {
        for (const ch of Array.from(text)) {
          const l = doc.createElement("span");
          l.className = "L";
          l.textContent = ch;
          w.append(l);
          row.push(l);
        }
      } else w.textContent = text;
      el.append(w);
      words.push(w);
      letters.push(row);
    });
    const view: ClipView = { clip: c, el, words, letters, timed, key };
    this.views.set(c.id, view);
    return view;
  }

  /** Draws the edit at a moment of the song (ms). */
  render(songMs: number) {
    const edit = this.edit;
    if (!edit) return;
    const t = songMs + edit.offsetMs;
    const min = Math.min(this.frame.clientWidth, this.frame.clientHeight) || 1;

    // Background.
    const bg = edit.backgrounds.find((b) => t >= b.start && t < b.end) ?? edit.base;
    const bgKey = `${bg.id}|${bg.kind}|${bg.colors.join()}|${bg.image}`;
    if (bgKey !== this.bgKey) {
      this.bgKey = bgKey;
      this.bg.dataset.kind = bg.kind;
      this.bg.style.setProperty("--a", bg.colors[0]);
      this.bg.style.setProperty("--b", bg.colors[1]);
      this.bg.style.setProperty("--c", bg.colors[2]);
      if (bg.image) this.bg.style.setProperty("--img", `url("${bg.image}")`);
      else this.bg.style.removeProperty("--img");
    }
    const phase = ((t / 1000) * bg.speed * 0.5) % 1;
    this.bg.style.setProperty("--p", (bg.kind === "image" ? Math.abs(Math.sin(t / 1000 * 0.15 * bg.speed)) : phase).toFixed(4));

    // Effects running now.
    let shake = 0;
    let shakeSeed = 0;
    let punch = 0;
    let rgb = 0;
    let invert = false;
    let blur = 0;
    let flash = 0;
    let flashColor = "#ffffff";
    for (const e of edit.effects) {
      if (t < e.t || t >= e.t + e.dur) continue;
      if (this.noFlashes && (e.type === "flash" || e.type === "strobe" || e.type === "invert")) continue;
      const p = (t - e.t) / e.dur;
      const fade = 1 - p;
      switch (e.type) {
        case "flash":
          if (e.amount * fade * fade > flash) {
            flash = e.amount * fade * fade;
            flashColor = e.color;
          }
          break;
        case "strobe":
          if (Math.floor((t - e.t) / 60) % 2 === 0 && e.amount > flash) {
            flash = Math.min(1, e.amount);
            flashColor = e.color;
          }
          break;
        case "shake":
          shake += e.amount * fade;
          shakeSeed = e.t;
          break;
        case "punch":
          punch += e.amount * (1 - ApplyEase("out", p));
          break;
        case "rgb":
          rgb += e.amount * fade;
          break;
        case "invert":
          invert = true;
          break;
        case "blur":
          blur += e.amount * fade * 12;
          break;
      }
    }

    // Camera.
    const cam = (prop: CameraProp) => Sample(edit.camera.keyframes[prop], t, edit.camera.props[prop]);
    const step = Math.floor(t / 33);
    const sx = shake ? noise(step + shakeSeed) * shake * min * 0.035 : 0;
    const sy = shake ? noise(step + shakeSeed + 99) * shake * min * 0.035 : 0;
    const depth = Math.round(min * 2);
    this.world.style.transform =
      `perspective(${depth}px) translate(calc(${cam("x").toFixed(2)}cqw + ${sx.toFixed(1)}px), calc(${cam("y").toFixed(2)}cqh + ${sy.toFixed(1)}px)) ` +
      `rotateX(${cam("rotateX").toFixed(2)}deg) rotateY(${cam("rotateY").toFixed(2)}deg) rotate(${cam("rotate").toFixed(2)}deg) ` +
      `scale(${(cam("scale") * (1 + punch * 0.15)).toFixed(4)})`;
    const filters = (invert ? "invert(1) " : "") + (blur > 0.05 ? `blur(${blur.toFixed(1)}px)` : "");
    this.world.style.filter = filters.trim();
    this.world.classList.toggle("RGB", rgb > 0.01);
    this.world.style.setProperty("--rgb", (rgb * min * 0.012).toFixed(2));
    this.flash.style.background = flashColor;
    this.flash.style.opacity = flash > 0.005 ? Math.min(1, flash).toFixed(3) : "0";

    // Clips.
    const seen = new Set<string>();
    for (const c of edit.clips) {
      if (!ClipActive(c, t)) continue;
      seen.add(c.id);
      const view = this.view(c);
      if (!view.el.isConnected) this.world.append(view.el);
      this.drawClip(view, t, depth);
    }
    for (const [cid, view] of this.views) if (!seen.has(cid) && view.el.isConnected) view.el.remove();
  }

  private drawClip(view: ClipView, t: number, depth: number) {
    const c = view.clip;
    const local = t - c.start;
    const v = (prop: ClipProp) => Sample(c.keyframes[prop], local, c.props[prop]);
    const look: Look = { x: v("x"), y: v("y"), scale: v("scale"), rotate: v("rotate"), opacity: v("opacity"), blur: v("blur") };
    const seed = c.start % 997;
    if (c.enter.dur > 0) animate(c.enter.type, local / c.enter.dur, seed, look);
    if (c.exit.dur > 0) animate(c.exit.type, (c.end - t) / c.exit.dur, seed + 7, look);

    const el = view.el;
    el.style.zIndex = String(100 + c.layer);
    el.style.transform =
      `translate(${look.x.toFixed(3)}cqw, ${look.y.toFixed(3)}cqh) translate(-50%, -50%) perspective(${depth}px) ` +
      `rotateX(${v("rotateX").toFixed(2)}deg) rotateY(${v("rotateY").toFixed(2)}deg) rotate(${look.rotate.toFixed(2)}deg) ` +
      `skewX(${v("skew").toFixed(2)}deg) scale(${Math.max(0, look.scale).toFixed(4)})`;
    el.style.opacity = clamp01(look.opacity).toFixed(3);
    const blur = look.blur;
    const glow = c.style.glow > 0 ? `drop-shadow(0 0 ${(c.style.glow * 0.4).toFixed(2)}em ${c.style.color})` : "";
    el.style.filter = `${blur > 0.05 ? `blur(${blur.toFixed(1)}px)` : ""} ${glow}`.trim();
    el.style.letterSpacing = `${(v("spacing") / 100).toFixed(3)}em`;

    if (c.reveal === "line") return;
    const active = c.style.activeColor;
    view.timed.forEach((w, i) => {
      const span = view.words[i];
      if (!span) return;
      const shown = t >= w.start;
      span.classList.toggle("Hidden", !shown);
      if (active) span.style.color = shown && t < w.end ? active : "";
      if (c.reveal === "letter") {
        const row = view.letters[i];
        const each = Math.max(1, w.end - w.start) / Math.max(1, row.length);
        row.forEach((l, j) => l.classList.toggle("Hidden", t < w.start + each * j));
        return;
      }
      if (!shown) return;
      const p = clamp01((t - w.start) / WORD_IN);
      if (p >= 1 || c.wordAnim === "none") {
        span.style.transform = "";
        span.style.opacity = "";
        span.style.filter = "";
        return;
      }
      const out = ApplyEase("out", p);
      switch (c.wordAnim) {
        case "fade":
          span.style.opacity = p.toFixed(3);
          break;
        case "pop":
          span.style.transform = `scale(${(0.3 + 0.7 * ApplyEase("back", p)).toFixed(3)})`;
          break;
        case "rise":
          span.style.transform = `translateY(${((1 - out) * 0.6).toFixed(3)}em)`;
          span.style.opacity = clamp01(p * 2).toFixed(3);
          break;
        case "slam":
          span.style.transform = `scale(${(2.2 - 1.2 * out).toFixed(3)})`;
          span.style.opacity = clamp01(p * 3).toFixed(3);
          break;
        case "blur":
          span.style.filter = `blur(${((1 - out) * 0.25).toFixed(3)}em)`;
          span.style.opacity = p.toFixed(3);
          break;
      }
    });
  }
}
