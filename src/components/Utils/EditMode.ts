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
// flashes. Esc or E turns it off, as does the button.
//
// A song with a hand-made edit on ruytha.dev (CustomEdit/) plays that instead, drawn by
// CustomEditPlayer from the song's position, with the same controls bar over it.
//
// The options (in the player bar's menu, and under Settings → Lyrics → Edit Mode) scale
// how hard it moves, and turn the drop's flip, the 3D and the icon lookups off.
import { toast } from "sonner";
import "../../css/EditMode.css";
import { onAnimationFrame } from "../../utils/AnimationFrameLoop.ts";
import { getDynamicAudioAnalysis } from "../../utils/audioAnalysis.ts";
import {
  $currentLyricsData,
  $edit3D,
  $editCustom,
  $editFlashes,
  $editIcons,
  $editIntensity,
  $editMode,
  $pageBackgroundCovered,
  $translationsBelow,
  type EditIntensity,
} from "../../utils/stores.ts";
import { $romanization } from "../../utils/uiState.ts";
import ArtistVisuals from "../DynamicBG/ArtistVisuals/Main.ts";
import { AttachCanvasMedia, GetPlayingCanvasInfo, LoadCanvasMedia, type CanvasMedia } from "../DynamicBG/CanvasVideo.ts";
import { SpotifyPlayer } from "../Global/SpotifyPlayer.ts";
import { PageContainer } from "../Pages/PageView.ts";
import { CustomEditPlayer, type CustomEdit } from "./CustomEdit/CustomEditPlayer.ts";
import { CustomEditFor } from "./CustomEdit/CustomEdits.ts";
import { EditDirector } from "./EditDirector.ts";
import { CoverPalettes, CoverUrl, IconFor, PickKeyword, type CoverPalette } from "./EditAssets.ts";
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
/** How much each intensity scales the punches, shake, tilt and camera swing. */
const INTENSITY: Record<EditIntensity, number> = { chill: 0.45, normal: 1, wild: 1.7 };
/** Cuts between one line and the next, picked per line. */
const TRANSITIONS = ["wipe", "whip", "glitch", "zoom"] as const;
/** Where ad-libs pop up round the edges (left %, top %, tilt in degrees), in turn. */
const ADLIB_SPOTS: [number, number, number][] = [
  [8, 14, -8],
  [70, 10, 6],
  [6, 76, 5],
  [68, 80, -6],
  [82, 44, 9],
  [3, 44, -7],
];
/** Seconds an ad-lib stays after its last syllable ends. */
const ADLIB_HOLD = 1.2;
/** Longest clip recorded, and the recording's frame rate and bitrate. */
const CLIP_MAX_MS = 30000;
const CLIP_FPS = 30;
const CLIP_BITRATE = 8_000_000;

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
  adlibs: { el: HTMLElement; start: number; end: number }[];
};

const emptyShown = (): Shown => ({
  index: -1,
  solo: false,
  iconWord: -1,
  uri: lyrics.uri,
  words: [],
  wordRows: [],
  starts: [],
  rows: [],
  next: 0,
  adlibs: [],
});
/** The line on the stage, and how far into it the words have come in. */
let shown: Shown | null = null;
let shownPalette = "";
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
/** Stops the Canvas video a gap scene is playing, when it has one. */
let detachGapCanvas: (() => void) | null = null;

/**
 * What the playing song brings besides its lyrics, looked up once per song while Edit Mode
 * is on: colour sets from its cover, its Canvas video and its artist's photo.
 */
let extras: {
  uri: string | null;
  palettes: [CoverPalette, CoverPalette] | null;
  canvas: CanvasMedia | null;
  artist: string | null;
} = { uri: null, palettes: null, canvas: null, artist: null };
/** The stage the cover colours were last written on, so a new stage gets them too. */
let paletteStage: HTMLElement | null = null;

const intensity = () => INTENSITY[$editIntensity.get()] ?? 1;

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

/** Looks up the song's extras, dropping each answer that lands after the song has changed. */
function loadExtras(uri: string) {
  extras = { uri, palettes: null, canvas: null, artist: null };
  paletteStage = null;
  const current = () => extras.uri === uri;
  const cover = CoverUrl();
  if (cover) {
    CoverPalettes(cover).then((palettes) => {
      if (current()) {
        extras.palettes = palettes;
        paletteStage = null;
      }
    });
  }
  const canvas = GetPlayingCanvasInfo();
  if (canvas) {
    LoadCanvasMedia(canvas)
      .then((media) => {
        if (current()) extras.canvas = media;
      })
      .catch(() => {});
  }
  const artistId = SpotifyPlayer.GetArtists()?.[0]?.uri?.replace("spotify:artist:", "");
  const trackId = SpotifyPlayer.GetId();
  if (artistId && trackId && !uri.startsWith("spotify:local:")) {
    ArtistVisuals.ApplyContent(artistId, trackId)
      .then((url) => {
        // The lookup falls back to the cover, which the other scenes show already.
        if (current() && typeof url === "string" && url !== cover) extras.artist = url;
      })
      .catch(() => {});
  }
}

/** Writes the cover's colour sets onto the stage as the "c1" and "c2" palettes (EditMode.css). */
function applyCoverPalettes(stage: HTMLElement) {
  if (paletteStage === stage) return;
  paletteStage = stage;
  const sets = extras.palettes;
  sets?.forEach((set, i) => {
    for (const [name, value] of Object.entries(set)) stage.style.setProperty(`--c${i + 1}-${name}`, value);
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
      `<div class="SL_Shape"></div><div class="SL_TypoIcon"></div><div class="SL_TypoLine"></div>` +
      `<div class="SL_Adlibs"></div></div>` +
      `<div class="SL_TypoSub"><span class="Roma"></span><span class="Trans"></span></div>` +
      `<div class="SL_Wipe"></div>`;
    gapScene = null;
    detachGapCanvas?.();
    detachGapCanvas = null;
    box.prepend(stage);
    shown = null;
    shownPalette = "";
    paletteStage = null;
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
  options: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h9M17 7h3M4 17h3M11 17h9" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="15" cy="7" r="2.2" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="9" cy="17" r="2.2" fill="none" stroke="currentColor" stroke-width="2"/></svg>`,
};

// ─── Recording ───────────────────────────────────────────────────────────────
//
// Records the window as a video (no sound: the capture has none to give), for up to
// CLIP_MAX_MS, and saves it as a WebM file. The capture asks for permission each time.

let recorder: MediaRecorder | null = null;
let recordingSince = 0;
let recordingTimer: ReturnType<typeof setTimeout> | null = null;

function saveClip(blob: Blob) {
  const { title } = songInfo();
  const name = `Edit Mode - ${title.replace(/[\\/:*?"<>|]+/g, "").trim() || "clip"}.webm`;
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  toast.success("Clip saved", { description: `${name}, in your Downloads folder.` });
}

async function toggleRecording() {
  if (recorder) {
    recorder.stop();
    return;
  }
  const devices = navigator.mediaDevices as MediaDevices & { getDisplayMedia?: (o: unknown) => Promise<MediaStream> };
  if (!devices?.getDisplayMedia || typeof MediaRecorder === "undefined") {
    toast.error("Recording isn't available", { description: "This version of Spotify can't capture its window." });
    return;
  }
  // The capture asks which window to record in a window of its own.
  const asking = toast("Choose what to record", { description: "Pick Spotify in the window that opened.", duration: 15000 });
  let stream: MediaStream;
  try {
    stream = await devices.getDisplayMedia({
      video: { frameRate: CLIP_FPS },
      audio: false,
      preferCurrentTab: true,
      selfBrowserSurface: "include",
    });
  } catch {
    toast.dismiss(asking);
    toast("Recording cancelled");
    return;
  }
  toast.dismiss(asking);
  const mimeType = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"].find((t) => MediaRecorder.isTypeSupported(t));
  const chunks: Blob[] = [];
  const active = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: CLIP_BITRATE });
  active.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  active.onstop = () => {
    stream.getTracks().forEach((t) => t.stop());
    if (recordingTimer) clearTimeout(recordingTimer);
    recorder = null;
    recordingTimer = null;
    if (chunks.length) saveClip(new Blob(chunks, { type: "video/webm" }));
  };
  // Stopping the share from the system's own control ends the clip too.
  stream.getVideoTracks()[0]?.addEventListener("ended", () => active.state !== "inactive" && active.stop());
  active.start(1000);
  recorder = active;
  recordingSince = performance.now();
  recordingTimer = setTimeout(() => active.state !== "inactive" && active.stop(), CLIP_MAX_MS);
}

// ─── Options menu ────────────────────────────────────────────────────────────

const OPTION_TOGGLES = [
  { key: "flashes", label: "Flash on drops", store: $editFlashes },
  { key: "3d", label: "3D", store: $edit3D },
  { key: "icons", label: "Look up icons", store: $editIcons },
] as const;

function renderMenu(menu: HTMLElement) {
  const level = $editIntensity.get();
  menu.querySelectorAll<HTMLElement>("[data-intensity]").forEach((b) => {
    b.setAttribute("aria-checked", String(b.dataset.intensity === level));
  });
  for (const { key, store } of OPTION_TOGGLES) {
    menu.querySelector(`[data-toggle="${key}"]`)?.setAttribute("aria-checked", String(store.get()));
  }
  const record = menu.querySelector<HTMLElement>("[data-action=record]");
  if (record) record.textContent = recorder ? "Stop recording" : `Record a clip (up to ${CLIP_MAX_MS / 1000} s)`;
}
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
    `<span class="SL_EditRec" aria-live="polite"></span>` +
    `<button type="button" class="SL_EditButton" data-action="prev" aria-label="Previous">${ICONS.prev}</button>` +
    `<button type="button" class="SL_EditButton Main" data-action="toggle" aria-label="Play"></button>` +
    `<button type="button" class="SL_EditButton" data-action="next" aria-label="Next">${ICONS.next}</button>` +
    `<span class="SL_EditTime Now">0:00</span>` +
    `<div class="SL_EditTrack" role="slider" aria-label="Seek" tabindex="0"><div class="SL_EditFill"></div></div>` +
    `<span class="SL_EditTime Total">0:00</span>` +
    `<button type="button" class="SL_EditButton" data-action="options" aria-label="Edit Mode options" aria-haspopup="menu" aria-expanded="false">${ICONS.options}</button>` +
    `<div class="SL_EditMenu" role="menu" hidden>` +
    `<div class="SL_EditMenuLabel">Intensity</div>` +
    `<div class="SL_EditSegments" role="radiogroup" aria-label="Intensity">` +
    (["chill", "normal", "wild"] as const)
      .map((v) => `<button type="button" role="radio" data-intensity="${v}">${v[0].toUpperCase()}${v.slice(1)}</button>`)
      .join("") +
    `</div>` +
    OPTION_TOGGLES.map(
      ({ key, label }) =>
        `<button type="button" class="SL_EditMenuToggle" role="menuitemcheckbox" data-toggle="${key}">${label}<span class="SL_EditSwitch" aria-hidden="true"></span></button>`
    ).join("") +
    `<button type="button" class="SL_EditMenuItem" role="menuitem" data-action="record"></button>` +
    `</div>`;
  const menu = bar.querySelector<HTMLElement>(".SL_EditMenu")!;
  const optionsButton = bar.querySelector<HTMLElement>("[data-action=options]")!;
  const setMenu = (open: boolean) => {
    menu.hidden = !open;
    optionsButton.setAttribute("aria-expanded", String(open));
    if (open) renderMenu(menu);
  };
  bar.addEventListener("click", (e) => {
    const target = e.target as HTMLElement;
    const intensityChoice = target.closest<HTMLElement>("[data-intensity]")?.dataset.intensity as EditIntensity | undefined;
    if (intensityChoice) {
      $editIntensity.set(intensityChoice);
      renderMenu(menu);
      return;
    }
    const toggle = target.closest<HTMLElement>("[data-toggle]")?.dataset.toggle;
    const option = OPTION_TOGGLES.find((o) => o.key === toggle);
    if (option) {
      option.store.set(!option.store.get());
      renderMenu(menu);
      return;
    }
    const action = target.closest<HTMLElement>("[data-action]")?.dataset.action;
    if (action === "prev") Spicetify.Player.back();
    else if (action === "toggle") Spicetify.Player.togglePlay();
    else if (action === "next") Spicetify.Player.next();
    else if (action === "options") setMenu(menu.hidden);
    else if (action === "record") {
      setMenu(false);
      void toggleRecording();
    }
  });
  // Clicking anywhere else closes the menu.
  doc.addEventListener("pointerdown", (e) => {
    if (!menu.hidden && !bar.contains(e.target as Node)) setMenu(false);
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
  // Recording: a red dot and the time, kept up while it runs.
  const rec = bar.querySelector<HTMLElement>(".SL_EditRec")!;
  const recText = recorder ? formatTime(now - recordingSince) : "";
  if (rec.textContent !== recText) rec.textContent = recText;
  bar.classList.toggle("Recording", !!recorder);
  // Stays while hovered or focused, or paused, so it never vanishes from under the pointer.
  const menuOpen = !bar.querySelector<HTMLElement>(".SL_EditMenu")!.hidden;
  const busy = bar.matches(":hover, :focus-within") || !playing || menuOpen;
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
 * - tunnel: the title flying out of the distance at the viewer, ring after ring;
 * - canvas: the song's Canvas video, full screen, under its title (songs that have one);
 * - artist: the artist's photo in high contrast, under their name (artists that have one).
 */
const GAP_SCENES = ["bands", "record", "letters", "columns", "orbit", "cube", "tunnel", "canvas", "artist"] as const;
/** Scenes that need 3D, left out when it's off. */
const GAP_3D_SCENES = new Set<string>(["cube", "tunnel"]);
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
  canvas: `<video class="SL_GapCanvas" muted loop playsinline aria-hidden="true"></video><div class="SL_GapTitle Over"></div>`,
  artist:
    `<div class="SL_GapArtist"><img alt="" draggable="false" data-artist></div>` +
    `<div class="SL_GapArtistName"></div><div class="SL_GapArtistName Outline"></div>`,
};

/** The gap scenes this song can show: the ones needing 3D only with it on, Canvas and artist only when found. */
function availableGapScenes(): GapSceneName[] {
  return GAP_SCENES.filter((name) => {
    if (GAP_3D_SCENES.has(name)) return $edit3D.get();
    if (name === "canvas") return !!extras.canvas;
    if (name === "artist") return !!extras.artist;
    return true;
  });
}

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
  detachGapCanvas?.();
  detachGapCanvas = null;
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
  scene.querySelectorAll<HTMLElement>(".SL_GapArtistName").forEach((el) => {
    el.textContent = artist.toUpperCase();
  });
  const url = CoverUrl();
  scene.querySelectorAll<HTMLImageElement>("img").forEach((img) => {
    const src = img.hasAttribute("data-artist") ? extras.artist : url;
    if (src) img.src = src;
    img.parentElement!.classList.toggle("Empty", !src);
  });
  const video = scene.querySelector<HTMLVideoElement>(".SL_GapCanvas");
  if (video && extras.canvas) {
    const forScene = key;
    AttachCanvasMedia(video, extras.canvas)
      .then((detach) => {
        // The scene may have moved on while the video was attaching.
        if (gapScene !== forScene) return detach();
        detachGapCanvas = detach;
        video.play().catch(() => {});
      })
      .catch(() => {});
  }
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
  // Cut from the line before (not into the first line, or out of a gap).
  if (shown && shown.index >= 0 && shown.next > 0 && !reducedMotion.matches) {
    playTransition(stage, container, TRANSITIONS[(index * 7 + 3) % TRANSITIONS.length]);
  }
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
  if (keyword && $editIcons.get()) {
    IconFor(keyword).then((url) => {
      if (!url || shown?.index !== index || shown.uri !== lyrics.uri) return;
      icon.style.setProperty("--icon", `url("${url}")`);
      icon.classList.add("Ready");
    });
  }

  const next: Shown = { ...emptyShown(), index, solo, iconWord };
  for (const row of solo ? PlanSoloRows(line, index) : PlanLine(line, index)) {
    const rowEl = doc.createElement("div");
    rowEl.className = "SL_TypoRow";
    rowEl.style.setProperty("--chars", String(Math.max(3, row.chars)));
    for (const word of row.words) {
      const el = doc.createElement("span");
      el.dataset.text = word.text;
      if (word.romaji) el.dataset.roma = word.romaji;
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

  // Ad-libs: round the edges, each on its own timing.
  const adlibLayer = stage.querySelector<HTMLElement>(".SL_Adlibs")!;
  adlibLayer.replaceChildren();
  (line.adlibs ?? []).forEach((word, i) => {
    const [left, top, rotate] = ADLIB_SPOTS[(index + i) % ADLIB_SPOTS.length];
    const el = doc.createElement("span");
    el.className = "SL_Adlib";
    el.textContent = word.text;
    el.style.left = `${left}%`;
    el.style.top = `${top}%`;
    el.style.setProperty("--rot", `${rotate}deg`);
    adlibLayer.append(el);
    next.adlibs.push({ el, start: word.start, end: word.end + ADLIB_HOLD });
  });

  // The subtitle: the line romanized (line-synced lyrics; word-synced words carry their
  // own) and translated, each only when its setting is on.
  const sub = stage.querySelector<HTMLElement>(".SL_TypoSub")!;
  sub.querySelector(".Roma")!.textContent = line.romaji ?? "";
  sub.querySelector(".Trans")!.textContent = line.translation ?? "";
  sub.classList.remove("In");
  void sub.offsetWidth;
  sub.classList.add("In");
  shown = next;

  // The next lines' icons, so they're in hand when those lines come.
  for (let ahead = 1; ahead <= ICON_LOOKAHEAD && $editIcons.get(); ahead++) {
    const later = lyrics.lines?.[index + ahead];
    const word = later && PickKeyword(later.words.map((w) => w.text));
    if (word) IconFor(word);
  }
}

/**
 * A cut into the new line: an accent block wiping across, a whip pan, a glitch or a zoom
 * through. Each moves only translate, scale, opacity, filter or clip-path, and the line's
 * transform (its camera) is left alone.
 */
function playTransition(stage: HTMLElement, line: HTMLElement, kind: (typeof TRANSITIONS)[number]) {
  const target = kind === "wipe" ? stage.querySelector<HTMLElement>(".SL_Wipe") : line;
  if (!target) return;
  for (const t of TRANSITIONS) target.classList.remove(`T_${t}`);
  void target.offsetWidth;
  target.classList.add(`T_${kind}`);
}

/** Ad-libs whose time has come pop in; ones long over fade out. */
function revealAdlibs(time: number) {
  if (!shown) return;
  for (const adlib of shown.adlibs) {
    adlib.el.classList.toggle("In", time >= adlib.start && time <= adlib.end);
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

// ─── Custom edits ────────────────────────────────────────────────────────────

let customPlayer: CustomEditPlayer | null = null;
let customEdit: CustomEdit | null = null;

/** The stage playing a custom edit, built on first use and given the edit when it changes. */
function ensureCustomStage(box: HTMLElement, edit: CustomEdit): CustomEditPlayer {
  let stage = box.querySelector<HTMLElement>(":scope > .SL_CustomStage");
  if (!stage || !customPlayer || !stage.contains(customPlayer.host)) {
    removeCustomStage(box);
    stage = box.ownerDocument.createElement("div");
    stage.className = "SL_CustomStage";
    box.prepend(stage);
    customPlayer = new CustomEditPlayer(stage);
    customEdit = null;
  }
  if (customEdit !== edit) {
    customPlayer.load(edit);
    customEdit = edit;
  }
  return customPlayer;
}

function removeCustomStage(box: HTMLElement | null | undefined) {
  box?.querySelector(":scope > .SL_CustomStage")?.remove();
  customPlayer?.destroy();
  customPlayer = null;
  customEdit = null;
}

function clearStage(page: HTMLElement | null) {
  removeCustomStage(page?.querySelector<HTMLElement>(":scope > .ContentBox"));
  page?.querySelector(":scope > .ContentBox > .SL_TypoStage")?.remove();
  page?.querySelector(":scope > .ContentBox > .SL_EditControls")?.remove();
  page?.querySelector(":scope > .SL_EditFlash")?.remove();
  const box = page?.querySelector<HTMLElement>(":scope > .ContentBox");
  box?.style.removeProperty("scale");
  box?.style.removeProperty("translate");
  page?.classList.remove("SL_EditMode", "SL_TypoActive");
  $pageBackgroundCovered.set(false);
  detachGapCanvas?.();
  detachGapCanvas = null;
  gapScene = null;
  shown = null;
  shownPalette = "";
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
  if (uri && uri !== extras.uri) loadExtras(uri);
  readLyrics();

  const position = SpotifyPlayer.GetPosition() / 1000;
  const dt = lastFrame === null ? 0 : Math.min((timestamp - lastFrame) / 1000, 0.1);
  lastFrame = timestamp;
  const frame = director.step(position, dt, SpotifyPlayer.IsPlaying);

  const box = page.querySelector<HTMLElement>(":scope > .ContentBox");
  if (!box) return;
  const motion = !reducedMotion.matches;
  const strength = intensity();
  const flashes = $editFlashes.get();
  const threeD = $edit3D.get() && motion;
  const shake = Math.min(page.clientWidth, page.clientHeight) * SHAKE_SHARE * strength;
  const lines = lyrics.uri === uri ? lyrics.lines : null;

  // A hand-made edit for this song plays instead of the automatic one.
  const custom = $editCustom.get() ? CustomEditFor(SpotifyPlayer.GetId()) : null;
  if (custom) {
    page.classList.add("SL_TypoActive");
    if (!$pageBackgroundCovered.get()) $pageBackgroundCovered.set(true);
    page.querySelector(":scope > .SL_EditFlash")?.remove();
    box.style.removeProperty("scale");
    box.style.removeProperty("translate");
    if (box.querySelector(":scope > .SL_TypoStage")) {
      box.querySelector(":scope > .SL_TypoStage")?.remove();
      detachGapCanvas?.();
      detachGapCanvas = null;
      gapScene = null;
      shown = null;
      shownPalette = "";
    }
    const player = ensureCustomStage(box, custom);
    updateControls(ensureControls(box), timestamp);
    player.noFlashes = !flashes || !motion;
    player.render(SpotifyPlayer.GetPosition());
    return;
  }
  if (customPlayer) removeCustomStage(box);

  if (lines) {
    page.classList.add("SL_TypoActive");
    if (!$pageBackgroundCovered.get()) $pageBackgroundCovered.set(true);
    page.querySelector(":scope > .SL_EditFlash")?.remove();
    box.style.removeProperty("scale");
    box.style.removeProperty("translate");
    const stage = ensureStage(box);
    updateControls(ensureControls(box), timestamp);
    applyCoverPalettes(stage);
    stage.classList.toggle("Flat", !threeD);
    stage.classList.toggle("ShowRoma", $romanization.get());
    stage.classList.toggle("ShowTrans", $translationsBelow.get());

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
        stage.querySelector(".SL_Adlibs")?.replaceChildren();
        stage.querySelector(".SL_TypoSub")?.classList.remove("In");
        stage.querySelector<HTMLElement>(".SL_TypoGhost")!.textContent = "";
        shown = emptyShown();
        stage.querySelector(".SL_TypoIcon")?.classList.remove("Shown");
        stage.querySelector<HTMLElement>(".SL_Shape")!.dataset.shape = "none";
      }
    }
    revealWords(position);
    revealAdlibs(position);

    // A gap: no line up (an intro, an instrumental break, the outro).
    const inGap = line < 0;
    stage.classList.toggle("InGap", inGap);
    if (inGap) {
      const seed = index + 1;
      const bar = Math.max(0, director.barAt(position));
      const scenes = availableGapScenes();
      setGapScene(stage, scenes[(seed * 2 + Math.floor(bar / GAP_SCENE_BARS)) % scenes.length]);
    } else if (gapScene) {
      // Out of the gap: a Canvas video stops rather than playing on unseen.
      detachGapCanvas?.();
      detachGapCanvas = null;
      gapScene = null;
    }

    // Colours: each section starts its own run, which moves on every few bars, or every
    // bar in a gap.
    const section = Math.max(0, director.sectionAt(position));
    const bar = director.barAt(position);
    const step = bar < 0 ? 0 : inGap ? bar : Math.floor(bar / BARS_PER_PALETTE);
    // The cover's own two sets join the run when they could be read.
    const coverSets = extras.palettes ? 2 : 0;
    const pool = shown?.solo ? SOLO_PALETTES : PALETTES;
    const pick = ((shown?.solo ? section * 2 : section * 3) + step) % (pool + coverSets);
    const palette = pick >= pool ? `c${pick - pool + 1}` : String(shown?.solo ? PALETTES + pick : pick);
    if (palette !== shownPalette) {
      stage.dataset.palette = palette;
      shownPalette = palette;
    }
    stage.classList.toggle("Invert", motion && flashes && frame.flash > INVERT_AT);

    // Tilt: a new angle on the first beat of each bar, level again on a drop.
    if (frame.event === "drop") {
      tiltTarget = 0;
      cameraSwing = 0;
    } else if (frame.event === "downbeat" && bar >= 0) {
      const tilts = inGap ? GAP_TILTS : LINE_TILTS;
      tiltTarget = tilts[bar % tilts.length] * strength;
      cameraSwing = (bar % 2 ? CAMERA_SWING : -CAMERA_SWING) * strength;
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
      frameEl.style.scale = (1 + frame.punch * TYPE_SCALE_PER_PUNCH * strength).toFixed(4);
      frameEl.style.translate = `${(frame.shakeX * shake).toFixed(2)}px ${(frame.shakeY * shake).toFixed(2)}px`;
      frameEl.style.rotate = `${tilt.toFixed(2)}deg`;
      const depth = Math.round(Math.min(page.clientWidth, page.clientHeight) * CAMERA_DEPTH);
      const camera = `perspective(${depth}px) rotateX(${cameraX.toFixed(2)}deg) rotateY(${cameraY.toFixed(2)}deg)`;
      for (const el of stage.querySelectorAll<HTMLElement>(".SL_TypoLine, .SL_Gap")) {
        if (threeD) el.style.transform = camera;
        else el.style.removeProperty("transform");
      }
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
  if ($pageBackgroundCovered.get()) $pageBackgroundCovered.set(false);
  box.querySelector(":scope > .SL_EditControls")?.remove();
  if (box.querySelector(":scope > .SL_TypoStage")) {
    box.querySelector(":scope > .SL_TypoStage")?.remove();
    shown = null;
    shownPalette = "";
  }
  const flash = ensureFlash(page);
  if (!motion) {
    box.style.removeProperty("scale");
    box.style.removeProperty("translate");
    flash.style.removeProperty("opacity");
    return;
  }
  box.style.scale = (PAGE_BASE_SCALE + frame.punch * PAGE_SCALE_PER_PUNCH * strength).toFixed(4);
  box.style.translate = `${(frame.shakeX * shake).toFixed(2)}px ${(frame.shakeY * shake).toFixed(2)}px`;
  if (flashes && frame.flash > 0.01) flash.style.opacity = (frame.flash * FLASH_OPACITY).toFixed(3);
  else flash.style.removeProperty("opacity");
});

/** Whether a key press is meant for a text field rather than the page. */
const typing = (target: EventTarget | null) => {
  const el = target as HTMLElement | null;
  return !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
};

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && $editMode.get() && PageContainer?.classList.contains("SL_EditMode")) {
    $editMode.set(false);
    return;
  }
  // E toggles it, on the lyrics page (not the sidebar card), outside text fields.
  if (
    (e.key === "e" || e.key === "E") &&
    !e.ctrlKey && !e.metaKey && !e.altKey &&
    !typing(e.target) &&
    PageContainer?.isConnected &&
    !PageContainer.classList.contains("CardMode")
  ) {
    e.preventDefault();
    ToggleEditMode();
  }
});

/** Turns Edit Mode on or off. */
export function ToggleEditMode() {
  $editMode.set(!$editMode.get());
}
