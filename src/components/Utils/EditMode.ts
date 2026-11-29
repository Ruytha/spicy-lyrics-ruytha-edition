// Edit Mode: the lyrics page as a typography edit, in time with the song. The lyrics
// leave the page and come back as big kinetic type: each word slams in as it's sung and
// stacks into the line, some boxed, tilted, shouted, spelled out letter by letter or
// echoing. The frame punches in on the beats and shakes on the first of each bar, the
// colours change with each section of the song, and a drop flips the screen.
//
// EditTypography.ts sets each line, EditDirector.ts times the beat effects; this file
// builds the stage and applies them. A frame only flips classes as words come in and
// sets `scale` / `translate` on one element, so it never restyles the page.
//
// Lyrics without timing (plain, or none) keep the page as it is and get the beat effects
// on the whole frame instead. Reduced motion keeps the type and drops what moves or
// flashes. Esc turns it off, as does the button.
import "../../css/EditMode.css";
import { onAnimationFrame } from "../../utils/AnimationFrameLoop.ts";
import { getDynamicAudioAnalysis } from "../../utils/audioAnalysis.ts";
import { $currentLyricsData, $editMode } from "../../utils/stores.ts";
import { SpotifyPlayer } from "../Global/SpotifyPlayer.ts";
import { PageContainer } from "../Pages/PageView.ts";
import { EditDirector } from "./EditDirector.ts";
import { CoverUrl, IconFor, PickKeyword } from "./EditAssets.ts";
import { EditLinesFrom, LineIndexAt, PlanLine, PlanScene, PlanSoloRows, type EditLine } from "./EditTypography.ts";

/** Zoom added per unit of punch, on the type, and on the whole page without it. */
const TYPE_SCALE_PER_PUNCH = 0.06;
const PAGE_BASE_SCALE = 1.03;
const PAGE_SCALE_PER_PUNCH = 0.04;
/** Shake at full strength, as a share of the page's shorter side. */
const SHAKE_SHARE = 0.01;
/** Rows of a line kept on screen; older ones leave. */
const MAX_ROWS = 4;
/** An echoing word's row, with its two smaller copies under it, in plain rows. */
const ECHO_ROW_HEIGHT = 2.1;
/** Flash strength above which a drop shows the screen inverted. */
const INVERT_AT = 0.45;
/** Flash opacity at full strength without the type: a soft lift, not a strobe. */
const FLASH_OPACITY = 0.22;
/** Colour sets (EditMode.css). Each section starts its own run of them. Solo lines have
    their own set, numbered after the stacked ones. */
const PALETTES = 7;
const SOLO_PALETTES = 7;
/** Rows a solo line shows: just the word being sung. */
const SOLO_ROWS = 1;
/** Lines ahead whose icons are looked up early, so they're ready when the line comes. */
const ICON_LOOKAHEAD = 2;
/** Bars between colour changes while a line is up; in a gap the colours change every bar. */
const BARS_PER_PALETTE = 4;
/** Tilts the type snaps to on the first beat of each bar, in turn, and in a gap (degrees). */
const LINE_TILTS = [0, -5, 4, -3, 6, -2, 3, -6];
const GAP_TILTS = [-10, 8, -6, 12, -12, 5];
/** How fast the tilt whips to its new angle (per second). */
const TILT_SPEED = 16;
/** How far the camera swings to either side on the first beat of each bar (degrees). */
const CAMERA_SWING = 12;
/** How fast the camera moves to its new angle (per second): slower than the tilt, a dolly. */
const CAMERA_SPEED = 5;
/** In a gap the camera drifts round the scene: this far (degrees), this fast (radians a second). */
const GAP_DRIFT = 22;
const GAP_DRIFT_SPEED = 0.55;
/** The camera's distance from the type, as a share of the stage's shorter side. */
const CAMERA_DEPTH = 1.4;
/** Rings pulsing out of the centre in a gap: at most this many at once. */
const MAX_RINGS = 6;
/** Beats counted down before the next line, in a gap. */
const COUNTDOWN_BEATS = 4;
/**
 * A line stays up until the next one starts. Only before a longer gap than HOLD_GAP (an
 * instrumental break) does it clear, LINGER seconds after it ends.
 */
const HOLD_GAP = 3;
const LINGER = 0.6;

const FONTS_URL =
  "https://fonts.googleapis.com/css2?family=Anton&family=Inter:ital,wght@0,800;1,800&family=Poppins:wght@800;900&display=swap";
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

const director = new EditDirector();
let analysisUri: string | null = null;
let lastFrame: number | null = null;

/** The playing track's lyrics as timed lines, re-read when the lyrics change. */
let lyrics: { source: string; uri: string | null; lines: EditLine[] | null } = { source: "", uri: null, lines: null };

type Shown = {
  index: number;
  solo: boolean;
  /** Index of the word the icon belongs to, or -1. */
  iconWord: number;
  uri: string | null;
  words: HTMLElement[];
  wordRows: HTMLElement[];
  starts: number[];
  rows: HTMLElement[];
  next: number;
};
/** The line on the stage, and how far into it the words have come in. */
let shown: Shown | null = null;
let shownPalette = -1;
/** The type's tilt now and where it's heading (degrees). */
let tilt = 0;
let tiltTarget = 0;
/** The 3D camera: its angle now (degrees), the line's own angle, and the swing on the bars. */
let cameraX = 0;
let cameraY = 0;
let lineCameraX = 0;
let lineCameraY = 0;
let cameraSwing = 0;
/** The gap scene on the stage, as "variant|title", so it's only rebuilt when either changes. */
let gapScene: string | null = null;
/** The next letter of the title the "letters" gap scene shows. */
let gapLetter = 0;

function readLyrics() {
  const source = $currentLyricsData.get();
  if (source === lyrics.source) return;
  let data: any = null;
  try {
    data = source.startsWith("{") ? JSON.parse(source) : null;
  } catch {
    data = null;
  }
  lyrics = { source, uri: data?.uri ?? null, lines: EditLinesFrom(data) };
  shown = null;
}

function loadFonts(doc: Document) {
  if (doc.querySelector("link[data-sl-edit-fonts]")) return;
  const link = doc.createElement("link");
  link.rel = "stylesheet";
  link.href = FONTS_URL;
  link.dataset.slEditFonts = "";
  doc.head.append(link);
  // Fetched now, not on first use: a word set before its font arrives shows in the fallback.
  link.addEventListener("load", () => {
    for (const font of ["900 1em Poppins", "800 1em Poppins", "400 1em Anton", "800 1em Inter", "italic 800 1em Inter"]) {
      doc.fonts.load(font).catch(() => {});
    }
  });
}

function ensureStage(box: HTMLElement): HTMLElement {
  let stage = box.querySelector<HTMLElement>(":scope > .SL_TypoStage");
  if (!stage) {
    stage = box.ownerDocument.createElement("div");
    stage.className = "SL_TypoStage";
    stage.setAttribute("aria-hidden", "true");
    const dots = `<span></span>`.repeat(COUNTDOWN_BEATS);
    stage.innerHTML =
      `<div class="SL_TypoGhost"></div><div class="SL_TypoFrame">` +
      `<div class="SL_Gap"><div class="SL_GapScene"></div>` +
      `<div class="SL_GapRings"></div><div class="SL_GapCount">${dots}</div></div>` +
      `<div class="SL_Shape"></div><div class="SL_TypoIcon"></div><div class="SL_TypoLine"></div></div>`;
    gapScene = null;
    box.prepend(stage);
    shown = null;
    shownPalette = -1;
  }
  return stage;
}

// ─── Playback controls ───────────────────────────────────────────────────────
//
// A small player bar over the stage: previous, play/pause, next, and a progress line to
// click or drag along. It fades out while the pointer rests, and back in when it moves.

const CONTROLS_IDLE_MS = 2500;
const ICONS = {
  prev: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 5h2v14H6zM20 5v14L9.5 12z"/></svg>`,
  play: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15L19.5 12z"/></svg>`,
  pause: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 4.5h4v15h-4zM13.5 4.5h4v15h-4z"/></svg>`,
  next: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 5h2v14h-2zM4 5v14l10.5-7z"/></svg>`,
};
let lastPointerMove = 0;
/** Documents already reporting pointer moves (the main window, the popup's). */
const watchedDocs = new WeakSet<Document>();
let shownTimes = "";

const formatTime = (ms: number) => {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
};

function ensureControls(box: HTMLElement): HTMLElement {
  let bar = box.querySelector<HTMLElement>(":scope > .SL_EditControls");
  if (bar) return bar;
  const doc = box.ownerDocument;
  bar = doc.createElement("div");
  bar.className = "SL_EditControls";
  bar.innerHTML =
    `<button type="button" class="SL_EditButton" data-action="prev" aria-label="Previous">${ICONS.prev}</button>` +
    `<button type="button" class="SL_EditButton Main" data-action="toggle" aria-label="Play"></button>` +
    `<button type="button" class="SL_EditButton" data-action="next" aria-label="Next">${ICONS.next}</button>` +
    `<span class="SL_EditTime Now">0:00</span>` +
    `<div class="SL_EditTrack" role="slider" aria-label="Seek" tabindex="0"><div class="SL_EditFill"></div></div>` +
    `<span class="SL_EditTime Total">0:00</span>`;
  bar.addEventListener("click", (e) => {
    const action = (e.target as HTMLElement).closest<HTMLElement>("[data-action]")?.dataset.action;
    if (action === "prev") Spicetify.Player.back();
    else if (action === "toggle") Spicetify.Player.togglePlay();
    else if (action === "next") Spicetify.Player.next();
  });
  const track = bar.querySelector<HTMLElement>(".SL_EditTrack")!;
  const seekTo = (clientX: number) => {
    const rect = track.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    Spicetify.Player.seek(Math.round(ratio * Spicetify.Player.getDuration()));
  };
  track.addEventListener("pointerdown", (e) => {
    track.setPointerCapture(e.pointerId);
    seekTo(e.clientX);
    const move = (ev: PointerEvent) => seekTo(ev.clientX);
    track.addEventListener("pointermove", move);
    track.addEventListener("pointerup", () => track.removeEventListener("pointermove", move), { once: true });
  });
  track.addEventListener("keydown", (e) => {
    const step = e.key === "ArrowRight" ? 5000 : e.key === "ArrowLeft" ? -5000 : 0;
    if (!step) return;
    e.preventDefault();
    Spicetify.Player.seek(Math.max(0, Spicetify.Player.getProgress() + step));
  });
  if (!watchedDocs.has(doc)) {
    watchedDocs.add(doc);
    doc.addEventListener("pointermove", () => (lastPointerMove = performance.now()), { passive: true });
  }
  lastPointerMove = performance.now();
  box.append(bar);
  return bar;
}

function updateControls(bar: HTMLElement, now: number) {
  const playing = SpotifyPlayer.IsPlaying;
  const toggle = bar.querySelector<HTMLElement>("[data-action=toggle]")!;
  if (toggle.dataset.playing !== String(playing)) {
    toggle.dataset.playing = String(playing);
    toggle.innerHTML = playing ? ICONS.pause : ICONS.play;
    toggle.setAttribute("aria-label", playing ? "Pause" : "Play");
  }
  const duration = Spicetify.Player.getDuration() || 1;
  const progress = Spicetify.Player.getProgress();
  bar.querySelector<HTMLElement>(".SL_EditFill")!.style.scale = `${Math.min(1, progress / duration).toFixed(4)} 1`;
  const times = `${formatTime(progress)}|${formatTime(duration)}`;
  if (times !== shownTimes) {
    shownTimes = times;
    const [current, total] = times.split("|");
    bar.querySelector(".Now")!.textContent = current;
    bar.querySelector(".Total")!.textContent = total;
  }
  // Stays while hovered or focused, or paused, so it never vanishes from under the pointer.
  const busy = bar.matches(":hover, :focus-within") || !playing;
  bar.classList.toggle("Idle", !busy && now - lastPointerMove > CONTROLS_IDLE_MS);
}

function ensureFlash(page: HTMLElement): HTMLElement {
  let flash = page.querySelector<HTMLElement>(":scope > .SL_EditFlash");
  if (!flash) {
    flash = page.ownerDocument.createElement("div");
    flash.className = "SL_EditFlash";
    flash.setAttribute("aria-hidden", "true");
    page.append(flash);
  }
  return flash;
}

/**
 * Gap scenes, one per gap (and changing every GAP_SCENE_BARS bars in a long one):
 * - bands: the title scrolling in tilted bands over the cover as a card;
 * - record: the cover as a spinning record, one turn every four beats, under the title;
 * - letters: one giant letter of the title per beat, between two tickers of it;
 * - columns: the title in tall columns scrolling up and down;
 * - orbit: the title and artist circling the cover;
 * - cube: a cube turning in 3D, the cover on its sides and the title on top and bottom;
 * - tunnel: the title flying out of the distance at the viewer, ring after ring.
 */
const GAP_SCENES = ["bands", "record", "letters", "columns", "orbit", "cube", "tunnel"] as const;
/** Rings of the title in the tunnel, flying at the viewer one after another. */
const TUNNEL_RINGS = 7;
type GapSceneName = (typeof GAP_SCENES)[number];
const GAP_SCENE_BARS = 8;

const GAP_SKELETONS: Record<GapSceneName, string> = {
  bands:
    `<div class="SL_GapBands"><div class="SL_GapBand"></div><div class="SL_GapBand Reverse"></div><div class="SL_GapBand"></div></div>` +
    `<div class="SL_GapCover"><img alt="" draggable="false"></div>`,
  record:
    `<div class="SL_GapRecord"><img alt="" draggable="false"><span class="SL_GapRecordHole"></span></div>` +
    `<div class="SL_GapTitle"></div>`,
  letters:
    `<div class="SL_GapTicker Top"><div class="SL_GapBand"></div></div>` +
    `<div class="SL_GapLetter"></div>` +
    `<div class="SL_GapTicker Bottom"><div class="SL_GapBand Reverse"></div></div>`,
  columns:
    `<div class="SL_GapColumns">` +
    [0, 1, 2, 3, 4].map((i) => `<div class="SL_GapColumn${i % 2 ? " Reverse Outline" : ""}"></div>`).join("") +
    `</div>`,
  orbit:
    `<div class="SL_GapOrbit"><svg viewBox="0 0 100 100" aria-hidden="true"><defs>` +
    `<path id="SL_GapOrbitPath" d="M50,50 m-42,0 a42,42 0 1,1 84,0 a42,42 0 1,1 -84,0"/></defs>` +
    `<text><textPath href="#SL_GapOrbitPath"></textPath></text></svg></div>` +
    `<div class="SL_GapCover Flat"><img alt="" draggable="false"></div>`,
  cube:
    `<div class="SL_GapCube">` +
    ["Front", "Back", "Left", "Right"].map((f) => `<div class="SL_CubeFace ${f}"><img alt="" draggable="false"></div>`).join("") +
    `<div class="SL_CubeFace Top SL_CubeTitle"></div><div class="SL_CubeFace Bottom SL_CubeTitle"></div></div>`,
  tunnel:
    `<div class="SL_GapTunnel">` +
    Array.from({ length: TUNNEL_RINGS }, (_, i) => `<div class="SL_TunnelRing${i % 2 ? " Outline" : ""}" style="--i:${i}"></div>`).join("") +
    `</div>`,
};

function songInfo(): { title: string; artist: string } {
  const item = Spicetify.Player.data?.item as { name?: string; artists?: { name?: string }[] } | undefined;
  return { title: item?.name ?? "", artist: item?.artists?.[0]?.name ?? "" };
}

/** Builds a gap scene, filling every text through textContent so a title can't add markup. */
function setGapScene(stage: HTMLElement, name: GapSceneName) {
  const { title, artist } = songInfo();
  const key = `${name}|${title}`;
  if (key === gapScene) return;
  gapScene = key;
  gapLetter = 0;
  const scene = stage.querySelector<HTMLElement>(".SL_GapScene");
  if (!scene) return;
  scene.dataset.scene = name;
  scene.innerHTML = GAP_SKELETONS[name];

  const upper = title.toUpperCase();
  // Enough copies that a band always spans the stage while it scrolls by half its length.
  const run = `${upper}  /  `.repeat(Math.max(4, Math.ceil(60 / Math.max(1, title.length + 5))));
  scene.querySelectorAll<HTMLElement>(".SL_GapBand").forEach((band) => {
    band.textContent = run + run;
  });
  scene.querySelectorAll<HTMLElement>(".SL_GapColumn").forEach((column) => {
    const text = `${upper} `.repeat(Math.max(3, Math.ceil(24 / Math.max(1, title.length + 1))));
    column.textContent = text + text;
  });
  const titleEl = scene.querySelector<HTMLElement>(".SL_GapTitle");
  if (titleEl) titleEl.textContent = title;
  scene.querySelectorAll<HTMLElement>(".SL_CubeTitle, .SL_TunnelRing").forEach((el) => {
    el.textContent = upper;
  });
  const tunnel = scene.querySelector<HTMLElement>(".SL_GapTunnel");
  if (tunnel) tunnel.style.setProperty("--beat", `${director.beatLength().toFixed(3)}s`);
  const path = scene.querySelector("textPath");
  if (path) path.textContent = `${upper}  /  ${artist.toUpperCase()}  /  `.repeat(2);
  const url = CoverUrl();
  scene.querySelectorAll<HTMLImageElement>("img").forEach((img) => {
    if (url) img.src = url;
    img.parentElement!.classList.toggle("Empty", !url);
  });
  const spin = `${(director.beatLength() * 4).toFixed(3)}s`;
  scene.querySelector<HTMLElement>(".SL_GapRecord")?.style.setProperty("--spin", spin);
  scene.querySelector<HTMLElement>(".SL_GapCube")?.style.setProperty("--spin", spin);
}

/** The "letters" scene's next letter, slammed in on a beat. */
function nextGapLetter(stage: HTMLElement) {
  const letterEl = stage.querySelector<HTMLElement>(".SL_GapScene[data-scene=\"letters\"] .SL_GapLetter");
  if (!letterEl) return;
  const letters = [...songInfo().title.replace(/\s+/g, "")];
  if (!letters.length) return;
  letterEl.textContent = letters[gapLetter % letters.length];
  gapLetter++;
  letterEl.classList.remove("Hit");
  void letterEl.offsetWidth;
  letterEl.classList.add("Hit");
}

/** Sends a ring out of the centre, dropping the oldest past MAX_RINGS. */
function pulseRing(stage: HTMLElement, strong: boolean) {
  const rings = stage.querySelector<HTMLElement>(".SL_GapRings");
  if (!rings) return;
  while (rings.childElementCount >= MAX_RINGS) rings.firstElementChild?.remove();
  const ring = stage.ownerDocument.createElement("span");
  ring.className = strong ? "SL_GapRing Strong" : "SL_GapRing";
  ring.addEventListener("animationend", () => ring.remove(), { once: true });
  rings.append(ring);
}

/** Builds a line's rows and words, all waiting to come in. */
function buildLine(stage: HTMLElement, line: EditLine, index: number) {
  const doc = stage.ownerDocument;
  const container = stage.querySelector<HTMLElement>(".SL_TypoLine")!;
  container.replaceChildren();
  const plan = PlanScene(line, index);
  const solo = plan.scene === "solo";
  stage.dataset.scene = plan.scene;
  container.classList.toggle("Italic", plan.italic);
  container.classList.toggle("Glow", plan.glow);
  container.classList.toggle("Deep", plan.depth);
  lineCameraX = plan.cameraX;
  lineCameraY = plan.cameraY;
  const shape = stage.querySelector<HTMLElement>(".SL_Shape")!;
  shape.dataset.shape = plan.shape;
  // Restarts the shape's entrance for the new line.
  shape.classList.remove("In");
  void shape.offsetWidth;
  shape.classList.add("In");

  const keyword = PickKeyword(line.words.map((w) => w.text));
  const iconWord = keyword
    ? line.words.findIndex((w) => w.text.toLowerCase().replace(/[^\p{L}'-]/gu, "") === keyword)
    : -1;
  const icon = stage.querySelector<HTMLElement>(".SL_TypoIcon")!;
  icon.classList.remove("Shown", "Ready");
  icon.style.removeProperty("--icon");
  if (keyword) {
    IconFor(keyword).then((url) => {
      if (!url || shown?.index !== index || shown.uri !== lyrics.uri) return;
      icon.style.setProperty("--icon", `url("${url}")`);
      icon.classList.add("Ready");
    });
  }

  const next: Shown = { index, solo, iconWord, uri: lyrics.uri, words: [], wordRows: [], starts: [], rows: [], next: 0 };
  for (const row of solo ? PlanSoloRows(line, index) : PlanLine(line, index)) {
    const rowEl = doc.createElement("div");
    rowEl.className = "SL_TypoRow";
    rowEl.style.setProperty("--chars", String(Math.max(3, row.chars)));
    for (const word of row.words) {
      const el = doc.createElement("span");
      el.dataset.text = word.text;
      el.className = `SL_TypoWord S_${word.style} E_${word.enter}`;
      el.style.setProperty("--rot", `${word.rotate}deg`);
      if (word.style === "letters") {
        [...word.text].forEach((ch, i) => {
          const letter = doc.createElement("span");
          letter.className = "SL_TypoLetter";
          letter.textContent = ch;
          letter.style.setProperty("--i", String(i));
          letter.style.setProperty("--r", `${((i * 37 + word.rotate * 3 + 120) % 25) - 12}deg`);
          el.append(letter);
        });
      } else if (word.style === "echo") {
        for (let i = 0; i < 3; i++) {
          const copy = doc.createElement("span");
          copy.className = `SL_TypoEcho E${i}`;
          copy.textContent = word.text;
          el.append(copy);
        }
      } else {
        el.textContent = word.text;
      }
      rowEl.append(el);
      next.words.push(el);
      next.wordRows.push(rowEl);
      next.starts.push(word.start);
    }
    container.append(rowEl);
    next.rows.push(rowEl);
  }
  const longest = line.words.reduce((a, b) => (b.text.length > a.text.length ? b : a), line.words[0]);
  stage.querySelector<HTMLElement>(".SL_TypoGhost")!.textContent = solo ? "" : (longest?.text ?? "");
  shown = next;

  // The next lines' icons, so they're in hand when those lines come.
  for (let ahead = 1; ahead <= ICON_LOOKAHEAD; ahead++) {
    const later = lyrics.lines?.[index + ahead];
    const word = later && PickKeyword(later.words.map((w) => w.text));
    if (word) IconFor(word);
  }
}

/** Brings in every word whose time has come, and lets the oldest rows go. */
function revealWords(time: number) {
  if (!shown) return;
  let changed = false;
  while (shown.next < shown.words.length && shown.starts[shown.next] <= time) {
    shown.words[shown.next].classList.add("In");
    shown.wordRows[shown.next].classList.add("Shown");
    shown.next++;
    changed = true;
  }
  if (!changed) return;
  // The icon comes in with its word.
  if (shown.iconWord >= 0 && shown.next > shown.iconWord) {
    shown.rows[0]?.closest(".SL_TypoFrame")?.querySelector(".SL_TypoIcon")?.classList.add("Shown");
  }
  const keep = shown.solo ? SOLO_ROWS : MAX_ROWS;
  const visible = shown.rows.filter((r) => r.classList.contains("Shown") && !r.classList.contains("Gone"));
  for (const row of visible.slice(0, Math.max(0, visible.length - keep))) row.classList.add("Gone");
  // The type sizes to the rows on screen, so the stack always fits the height.
  const height = visible
    .slice(-keep)
    .reduce((sum, row) => sum + (row.querySelector(".S_echo") ? ECHO_ROW_HEIGHT : 1), 0);
  shown.rows[0]?.parentElement?.style.setProperty("--rows", String(Math.max(1, height)));
}

function clearStage(page: HTMLElement | null) {
  page?.querySelector(":scope > .ContentBox > .SL_TypoStage")?.remove();
  page?.querySelector(":scope > .ContentBox > .SL_EditControls")?.remove();
  page?.querySelector(":scope > .SL_EditFlash")?.remove();
  const box = page?.querySelector<HTMLElement>(":scope > .ContentBox");
  box?.style.removeProperty("scale");
  box?.style.removeProperty("translate");
  page?.classList.remove("SL_EditMode", "SL_TypoActive");
  shown = null;
  shownPalette = -1;
  tilt = tiltTarget = 0;
  cameraX = cameraY = lineCameraX = lineCameraY = cameraSwing = 0;
}

function loadAnalysis(uri: string) {
  analysisUri = uri;
  director.reset(null);
  if (uri.startsWith("spotify:local:")) return;
  getDynamicAudioAnalysis(uri).then((data) => {
    if (analysisUri === uri) director.reset(data);
  });
}

let wasOn = false;
let lastPage: HTMLElement | null = null;

onAnimationFrame((timestamp) => {
  const page = PageContainer;
  // The sidebar card is too small to cut like an edit.
  const on = $editMode.get() && !!page?.isConnected && !page.classList.contains("CardMode");
  if (lastPage && lastPage !== page) clearStage(lastPage);
  lastPage = page;
  if (!on || !page) {
    if (wasOn) clearStage(page);
    wasOn = false;
    lastFrame = null;
    return;
  }
  wasOn = true;
  page.classList.add("SL_EditMode");
  loadFonts(page.ownerDocument);

  const uri = SpotifyPlayer.GetUri();
  if (uri && uri !== analysisUri) loadAnalysis(uri);
  readLyrics();

  const position = SpotifyPlayer.GetPosition() / 1000;
  const dt = lastFrame === null ? 0 : Math.min((timestamp - lastFrame) / 1000, 0.1);
  lastFrame = timestamp;
  const frame = director.step(position, dt, SpotifyPlayer.IsPlaying);

  const box = page.querySelector<HTMLElement>(":scope > .ContentBox");
  if (!box) return;
  const motion = !reducedMotion.matches;
  const shake = Math.min(page.clientWidth, page.clientHeight) * SHAKE_SHARE;
  const lines = lyrics.uri === uri ? lyrics.lines : null;

  if (lines) {
    page.classList.add("SL_TypoActive");
    page.querySelector(":scope > .SL_EditFlash")?.remove();
    box.style.removeProperty("scale");
    box.style.removeProperty("translate");
    const stage = ensureStage(box);
    updateControls(ensureControls(box), timestamp);

    const index = LineIndexAt(lines, position);
    const current = lines[index];
    const following = lines[index + 1];
    const held = !!current && (!following ? position <= current.end + LINGER : following.start - current.end <= HOLD_GAP || position <= current.end + LINGER);
    const line = held ? index : -1;
    const rewound = !!shown && shown.next > 0 && position < shown.starts[0];
    if (!shown || shown.index !== line || shown.uri !== lyrics.uri || rewound) {
      if (line >= 0) buildLine(stage, lines[line], line);
      else {
        stage.querySelector(".SL_TypoLine")?.replaceChildren();
        stage.querySelector<HTMLElement>(".SL_TypoGhost")!.textContent = "";
        shown = { index: -1, solo: false, iconWord: -1, uri: lyrics.uri, words: [], wordRows: [], starts: [], rows: [], next: 0 };
        stage.querySelector(".SL_TypoIcon")?.classList.remove("Shown");
        stage.querySelector<HTMLElement>(".SL_Shape")!.dataset.shape = "none";
      }
    }
    revealWords(position);

    // A gap: no line up (an intro, an instrumental break, the outro).
    const inGap = line < 0;
    stage.classList.toggle("InGap", inGap);
    if (inGap) {
      const seed = index + 1;
      const bar = Math.max(0, director.barAt(position));
      setGapScene(stage, GAP_SCENES[(seed * 2 + Math.floor(bar / GAP_SCENE_BARS)) % GAP_SCENES.length]);
    }

    // Colours: each section starts its own run, which moves on every few bars, or every
    // bar in a gap.
    const section = Math.max(0, director.sectionAt(position));
    const bar = director.barAt(position);
    const step = bar < 0 ? 0 : inGap ? bar : Math.floor(bar / BARS_PER_PALETTE);
    const palette = shown?.solo
      ? PALETTES + ((section * 2 + step) % SOLO_PALETTES)
      : (section * 3 + step) % PALETTES;
    if (palette !== shownPalette) {
      stage.dataset.palette = String(palette);
      shownPalette = palette;
    }
    stage.classList.toggle("Invert", motion && frame.flash > INVERT_AT);

    // Tilt: a new angle on the first beat of each bar, level again on a drop.
    if (frame.event === "drop") {
      tiltTarget = 0;
      cameraSwing = 0;
    } else if (frame.event === "downbeat" && bar >= 0) {
      const tilts = inGap ? GAP_TILTS : LINE_TILTS;
      tiltTarget = tilts[bar % tilts.length];
      cameraSwing = bar % 2 ? CAMERA_SWING : -CAMERA_SWING;
    }
    if (inGap && frame.event) {
      nextGapLetter(stage);
      if (motion) pulseRing(stage, frame.event !== "beat");
    }
    tilt += (tiltTarget - tilt) * (1 - Math.exp(-dt * TILT_SPEED));

    // The 3D camera: the line's own angle and the swing on the bars; in a gap, a slow drift
    // round the scene.
    const drift = timestamp / 1000 * GAP_DRIFT_SPEED;
    const targetX = inGap ? 12 + Math.sin(drift * 0.7) * 8 : lineCameraX;
    const targetY = inGap ? Math.sin(drift) * GAP_DRIFT : lineCameraY + cameraSwing;
    const follow = 1 - Math.exp(-dt * CAMERA_SPEED);
    cameraX += (targetX - cameraX) * follow;
    cameraY += (targetY - cameraY) * follow;

    // The last beats before the next line count down.
    const upcoming = lines[index + 1];
    const beatsLeft = inGap && upcoming ? (upcoming.start - position) / director.beatLength() : Infinity;
    const lit = beatsLeft <= COUNTDOWN_BEATS ? COUNTDOWN_BEATS - Math.ceil(beatsLeft) + 1 : 0;
    const count = stage.querySelector<HTMLElement>(".SL_GapCount");
    if (count && count.dataset.lit !== String(lit)) {
      count.dataset.lit = String(lit);
      [...count.children].forEach((dot, i) => dot.classList.toggle("Lit", i < lit));
    }

    const frameEl = stage.querySelector<HTMLElement>(".SL_TypoFrame")!;
    if (motion) {
      frameEl.style.scale = (1 + frame.punch * TYPE_SCALE_PER_PUNCH).toFixed(4);
      frameEl.style.translate = `${(frame.shakeX * shake).toFixed(2)}px ${(frame.shakeY * shake).toFixed(2)}px`;
      frameEl.style.rotate = `${tilt.toFixed(2)}deg`;
      const depth = Math.round(Math.min(page.clientWidth, page.clientHeight) * CAMERA_DEPTH);
      const camera = `perspective(${depth}px) rotateX(${cameraX.toFixed(2)}deg) rotateY(${cameraY.toFixed(2)}deg)`;
      for (const el of stage.querySelectorAll<HTMLElement>(".SL_TypoLine, .SL_Gap")) el.style.transform = camera;
    } else {
      frameEl.style.removeProperty("scale");
      frameEl.style.removeProperty("translate");
      frameEl.style.removeProperty("rotate");
      for (const el of stage.querySelectorAll<HTMLElement>(".SL_TypoLine, .SL_Gap")) el.style.removeProperty("transform");
    }
    return;
  }

  // No timed lyrics: the page stays, and the beat moves the whole of it.
  page.classList.remove("SL_TypoActive");
  box.querySelector(":scope > .SL_EditControls")?.remove();
  if (box.querySelector(":scope > .SL_TypoStage")) {
    box.querySelector(":scope > .SL_TypoStage")?.remove();
    shown = null;
    shownPalette = -1;
  }
  const flash = ensureFlash(page);
  if (!motion) {
    box.style.removeProperty("scale");
    box.style.removeProperty("translate");
    flash.style.removeProperty("opacity");
    return;
  }
  box.style.scale = (PAGE_BASE_SCALE + frame.punch * PAGE_SCALE_PER_PUNCH).toFixed(4);
  box.style.translate = `${(frame.shakeX * shake).toFixed(2)}px ${(frame.shakeY * shake).toFixed(2)}px`;
  if (frame.flash > 0.01) flash.style.opacity = (frame.flash * FLASH_OPACITY).toFixed(3);
  else flash.style.removeProperty("opacity");
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && $editMode.get() && PageContainer?.classList.contains("SL_EditMode")) $editMode.set(false);
});

/** Turns Edit Mode on or off. */
export function ToggleEditMode() {
  $editMode.set(!$editMode.get());
}
