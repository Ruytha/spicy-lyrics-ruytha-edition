import {
  $backgroundBeatPulse,
  $backgroundBlur,
  $backgroundStyle,
  $beatPulseStrength,
  $coverBeatPulse,
  BACKGROUND_STYLES,
  type BackgroundStyle,
  type BeatPulseStrength,
  $pageBackgroundCovered,
} from "../../utils/stores.ts";
import { isExperimentEnabled } from "../../utils/experiments.ts";
import BlobURLMaker from "../../utils/BlobURLMaker.ts";
import Global from "../Global/Global.ts";
import { COVER_PLACEHOLDER_URL, SpotifyPlayer } from "../Global/SpotifyPlayer.ts";
import ArtistVisuals from "./ArtistVisuals/Main.ts";
import { PageContainer } from "../Pages/PageView.ts";
import Kawarp, { type KawarpOptions } from "@kawarp/core";
import { BackgroundAnimationController, type AudioAnalysisData } from "./BackgroundAnimationController.ts";
import { getDynamicAudioAnalysis } from "../../utils/audioAnalysis.ts";
import Logger from "../../utils/Logger.ts";
import { onAnimationFrame } from "../../utils/AnimationFrameLoop.ts";
import {
  AMLLBackgroundMap,
  CreateAMLLBackground,
  DisposeAMLLBackground,
  DisposeAMLLInstance,
  IsAMLLBackgroundAvailable,
  LoadAMLLCover,
  ReleaseAMLLCanvas,
  SetAMLLAnimationSpeed,
  SetAMLLPlaybackPaused,
} from "./AMLLBackground.ts";
import { MotionClock, TrackMotion } from "./BackgroundMotion.ts";
import { accentedPulseAt, beatPulseAt } from "./BeatPulse.ts";

const dynamicBgLogger = new Logger("Dynamic Background");

/** KawarpMap key of the lyrics page background. Only this one follows `$backgroundStyle`. */
export const PAGE_BACKGROUND_KEY = "lpagebg";

const KawarpTransitionDuration = 1000;
export const KawarpOptionsStatic: KawarpOptions = {
  warpIntensity: 1,
  blurPasses: 8,
  animationSpeed: 0.1,
  saturation: 1.5,
  dithering: 0.008,
  transitionDuration: 500,
  tintIntensity: 0,
  scale: 1,
}

const PAUSED_SPEED = 0.1;
let calm = false;
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

export const KawarpMap = new Map<HTMLElement | string, Kawarp>();
const animSpeedController = new BackgroundAnimationController();

const isRefined = () => isExperimentEnabled("refinedBackground");

export function getBackgroundStyle(): BackgroundStyle {
  const style = $backgroundStyle.get();
  return BACKGROUND_STYLES.includes(style) ? style : "dynamic";
}

// Kawarp's own start() runs an uncapped requestAnimationFrame loop. We render the
// instances from the shared, frame-capped loop instead, on the same frames as the
// lyrics, so $animationFpsCap bounds how often the page repaints.
// Only instances still in KawarpMap render: every dispose() site also removes the
// instance from the map, synchronously.
const runningKawarps = new WeakSet<Kawarp>();

// start() seeds Kawarp's frame clock so the first renderFrame() doesn't see a delta
// since page load (or since it was suspended), and marks the instance playing: a
// stopped one skips the frames of a playing video source (see NpvCanvasBackground.ts).
// The loop it queues is cancelled before its first frame; `animationId` is private
// but a plain field.
function playKawarp(kawarp: Kawarp) {
  kawarp.start();
  const loop = kawarp as unknown as { animationId: number | null };
  if (loop.animationId != null) cancelAnimationFrame(loop.animationId);
  loop.animationId = null;
}

function startKawarp(kawarp: Kawarp) {
  if (runningKawarps.has(kawarp)) return;
  playKawarp(kawarp);
  runningKawarps.add(kawarp);
  // Loaded while its key was suspended: stay stopped until SetKawarpSuspended lifts it.
  for (const [key, instance] of KawarpMap) {
    if (instance === kawarp && isSuspended(key)) kawarp.stop();
  }
}

// Keys whose instance is fully covered by something else (the canvas backdrop, or
// fullscreen over the NPV) and needn't render. They're also stopped, which halts the
// video-frame callbacks Kawarp runs on its own for a video source.
const suspendedKawarpKeys = new Set<HTMLElement | string>();

/**
 * Suspended for any reason: by its owner (SetKawarpSuspended), or, for the lyrics page's
 * background, because Edit Mode's stage covers the page. The two are kept apart so one
 * lifting can't undo the other.
 */
function isSuspended(key: HTMLElement | string): boolean {
  return suspendedKawarpKeys.has(key) || (key === PAGE_BACKGROUND_KEY && $pageBackgroundCovered.get());
}

export function SetKawarpSuspended(key: HTMLElement | string, suspended: boolean) {
  if (suspended) suspendedKawarpKeys.add(key);
  else suspendedKawarpKeys.delete(key);
  const kawarp = KawarpMap.get(key);
  // Speed changes skip a suspended instance; it catches up here.
  if (kawarp && !suspended) applyAnimationSpeed(kawarp);
  if (!kawarp || !runningKawarps.has(kawarp)) return;
  if (isSuspended(key)) kawarp.stop();
  else playKawarp(kawarp);
}

// Edit Mode covering the page: the page background stops (Kawarp, or the AMLL mesh) and
// picks up again when the stage goes, unless something else still holds it.
$pageBackgroundCovered.listen((covered) => {
  const kawarp = KawarpMap.get(PAGE_BACKGROUND_KEY);
  if (kawarp && runningKawarps.has(kawarp)) {
    if (covered) kawarp.stop();
    else if (!isSuspended(PAGE_BACKGROUND_KEY)) {
      applyAnimationSpeed(kawarp);
      playKawarp(kawarp);
    }
  }
  const mesh = AMLLBackgroundMap.get(PAGE_BACKGROUND_KEY);
  if (covered) mesh?.pause();
  else if (!document.hidden) mesh?.resume();
});

// ─── Music-driven clock ──────────────────────────────────────────────────────
//
// With `musicReactiveBackground` on, the time each instance renders at comes from
// BackgroundMotion's clock, stepped here on every frame from the playback position,
// instead of from Kawarp's own speed-eased clock. Off, Kawarp keeps its own clock and
// the 10 Hz speed controller below drives it, as before.

const motionClock = new MotionClock();
/** The analysis model of the track it belongs to; `model` is null when the track has none. */
let motionTrack: { uri: string; model: TrackMotion | null } | null = null;
let lastMotionFrame: number | null = null;
let motionDriving = false;

/** Kawarp's private clock fields; plain fields, read only to hand the clock over without a jump. */
type KawarpClock = { accumulatedTime: number; lastFrameTime: number };

function handOverClock(toMotion: boolean) {
  motionDriving = toMotion;
  lastMotionFrame = null;
  if (toMotion) {
    // Pick up where the field is now, so taking over doesn't jump it.
    const first = KawarpMap.values().next().value as unknown as KawarpClock | undefined;
    if (first) motionClock.seed(first.accumulatedTime);
    return;
  }
  KawarpMap.forEach((kawarp) => {
    const clock = kawarp as unknown as KawarpClock;
    clock.accumulatedTime = motionClock.time;
    clock.lastFrameTime = performance.now();
    kawarp.scale = KawarpOptionsStatic.scale ?? 1;
  });
}

/** Read-only view of the music-driven clock, for `SpicyLyrics.testing.backgroundMotion()`. */
export function getBackgroundMotionState() {
  const { time, rate, scale, energy, play, follow, calm: calmed } = motionClock;
  return {
    driving: motionDriving,
    calm,
    calmed,
    track: motionTrack ? { uri: motionTrack.uri, analyzed: motionTrack.model !== null } : null,
    time,
    rate,
    scale,
    energy,
    play,
    follow,
    instances: [...KawarpMap].map(([key, kawarp]) => ({
      key: typeof key === "string" ? key : key.id || key.className,
      rendering: runningKawarps.has(kawarp) && !isSuspended(key),
      inPopup: kawarpCanvases.get(kawarp)?.ownerDocument !== document,
      blurPasses: kawarp.blurPasses,
      followsVideo: !!(kawarp as unknown as { video?: unknown }).video,
      scale: kawarp.scale,
      time: (kawarp as unknown as KawarpClock).accumulatedTime,
    })),
  };
}

function setMotionTrack(uri: string, data: AudioAnalysisData | null) {
  if (motionTrack?.uri === uri && (motionTrack.model !== null || !data)) return;
  motionTrack = { uri, model: data ? new TrackMotion(data) : null };
}

// Every frame a background draws makes Spotify composite the whole window again, blurred
// glass included, so the slow blurred field is drawn less often than the lyrics move.
const PLAYING_FRAME_MS = 1000 / 60;
/** The sidebar's background is small, and on most pages the only thing moving. */
const NPV_FRAME_MS = 1000 / 30;
/** Paused, the field only drifts. */
const PAUSED_FRAME_MS = 1000 / 15;
/** How long a new cover's crossfade, or the ease in and out of a pause, gets every frame. */
const FULL_RATE_MS = 2000;
/** Vsync timestamps jitter a little; without slack a frame that is just due waits for the next. */
const DUE_SLACK_MS = 1;

const lastKawarpDraw = new WeakMap<Kawarp, { at: number; width: number; height: number }>();
let fullRateUntil = 0;

/** Draw every frame for a moment, while something visibly changes. */
function drawAtFullRate() {
  fullRateUntil = performance.now() + FULL_RATE_MS;
}
Global.Event.listen("playback:playpause", drawAtFullRate);

function isDrawDue(kawarp: Kawarp, key: HTMLElement | string, timestamp: number): boolean {
  if (timestamp < fullRateUntil) return true;
  const last = lastKawarpDraw.get(kawarp);
  if (!last) return true;
  // Resizing a canvas clears it, so it can't wait for its turn.
  const canvas = kawarpCanvases.get(kawarp);
  if (canvas && (canvas.width !== last.width || canvas.height !== last.height)) return true;
  const interval = !SpotifyPlayer.IsPlaying
    ? PAUSED_FRAME_MS
    : key === PAGE_BACKGROUND_KEY
      ? PLAYING_FRAME_MS
      : NPV_FRAME_MS;
  return timestamp - last.at >= interval - DUE_SLACK_MS;
}

onAnimationFrame((timestamp) => {
  if (KawarpMap.size === 0) return;
  let rendering = false;
  KawarpMap.forEach((kawarp, key) => {
    if (runningKawarps.has(kawarp) && !isSuspended(key) && isDrawDue(kawarp, key, timestamp)) rendering = true;
  });
  if (!rendering) return;

  const reactive = isExperimentEnabled("musicReactiveBackground");
  if (reactive !== motionDriving) handOverClock(reactive);
  if (reactive) {
    const uri = SpotifyPlayer.GetUri();
    motionClock.step({
      dt: lastMotionFrame === null ? 0 : (timestamp - lastMotionFrame) / 1000,
      position: SpotifyPlayer.GetPosition() / 1000,
      playing: SpotifyPlayer.IsPlaying,
      reducedMotion: reducedMotion.matches,
      calm,
      track: motionTrack && motionTrack.uri === uri ? motionTrack.model : null,
      strong: isExperimentEnabled("energyReactiveBackground"),
    });
    lastMotionFrame = timestamp;
  }

  KawarpMap.forEach((kawarp, key) => {
    if (!runningKawarps.has(kawarp) || isSuspended(key) || !isDrawDue(kawarp, key, timestamp)) return;
    const canvas = kawarpCanvases.get(kawarp);
    lastKawarpDraw.set(kawarp, { at: timestamp, width: canvas?.width ?? 0, height: canvas?.height ?? 0 });
    // A no-op unless the pass count changes (the page moving into or out of the popup).
    kawarp.blurPasses = blurPassesFor(kawarp, key, reactive);
    if (!reactive) {
      kawarp.renderFrame();
      return;
    }
    if (kawarp.scale !== motionClock.scale) kawarp.scale = motionClock.scale;
    kawarp.renderFrame(motionClock.time);
  });
});

/**
 * Blur passes for the page background in the main window (the lyrics page, Cinema View
 * and fullscreen) while the music drives it: lighter than the default, so the cover's
 * shapes stay readable enough to see them flow. The popup and the NPV, which are small,
 * keep the full blur.
 */
const PAGE_BLUR_PASSES = 7;

function blurPassesFor(kawarp: Kawarp, key: HTMLElement | string, reactive: boolean): number {
  const full = KawarpOptionsStatic.blurPasses ?? 8;
  if (!reactive || key !== PAGE_BACKGROUND_KEY) return full;
  // The popup shows the same page, moved into the Document PiP window.
  return kawarpCanvases.get(kawarp)?.ownerDocument === document ? PAGE_BLUR_PASSES : full;
}

// ─── Layers ──────────────────────────────────────────────────────────────────
//
// Every background is a `.spicy-dynamic-bg` layer appended to its host. A new layer
// goes on top with `.transition_In`; the ones under it get `.transition_Out` and are
// removed once the CSS transition has finished, so rapid skips never stack up layers.

/** Only the kinds created here, so a theme's own `.spicy-dynamic-bg` element is never swept away. */
const OWN_LAYERS = ":scope > :is(canvas, .StaticBackground, .ColorBackground, .StarryBackground).spicy-dynamic-bg";

/** The longest layer transition in spicy-dynamic-bg.css, for each look. */
const layerSettleMs = () => (isRefined() ? 1500 : 1000);

/** Kawarp instances by their canvas, so a retired canvas disposes its own. */
const canvasKawarps = new WeakMap<Element, Kawarp>();
/** And the other way round, to tell which window an instance is drawing in. */
const kawarpCanvases = new WeakMap<Kawarp, HTMLCanvasElement>();

/** The host's current layer of one kind, ignoring layers on their way out. */
function liveLayer(host: HTMLElement, kind: string): HTMLElement | null {
  return host.querySelector<HTMLElement>(`:scope > ${kind}.spicy-dynamic-bg:not(.transition_Out)`);
}

/** Send every layer but `keep` out. Returns whether there was anything to replace. */
function retireLayers(host: HTMLElement, keep: Element | null): boolean {
  let replaced = false;
  for (const layer of host.querySelectorAll<HTMLElement>(OWN_LAYERS)) {
    if (layer === keep) continue;
    replaced = true;
    if (layer.classList.contains("transition_Out")) continue;
    // Frozen as it looks now: the canvas stage hides Kawarp, and losing that class
    // would otherwise fade the retired canvas back in.
    layer.style.opacity = getComputedStyle(layer).opacity;
    layer.classList.remove("transition_In");
    layer.classList.add("transition_Out");
    // Nothing goes on top (None), so it fades out rather than holding and then popping.
    if (!keep) layer.classList.add("transition_Away");

    // Out of the map now, so it stops rendering and nothing loads into it; it keeps
    // its last frame until removed.
    const kawarp = canvasKawarps.get(layer);
    if (kawarp) {
      for (const [key, instance] of KawarpMap) {
        if (instance === kawarp) KawarpMap.delete(key);
      }
    }
    const amll = ReleaseAMLLCanvas(layer);
    // A timer, not transitionend: that never fires in a hidden window.
    setTimeout(() => {
      layer.remove();
      kawarp?.dispose();
      if (amll) DisposeAMLLInstance(amll);
    }, layerSettleMs());
  }
  return replaced;
}

/** Show `layer` over whatever the host had, and retire the rest. */
function revealLayer(host: HTMLElement, layer: HTMLElement) {
  layer.classList.remove("is-pending");
  const replaced = retireLayers(host, layer);
  // The original look only animates a replacement; the refined one also fades in the first layer.
  if (!replaced && !isRefined()) return;
  layer.classList.add("transition_In");
  setTimeout(() => layer.classList.remove("transition_In"), layerSettleMs());
}

// ─── Track ───────────────────────────────────────────────────────────────────

interface TrackSnapshot {
  /** The large cover as Spotify reports it: `spotify:image:…`, `spotify:local:…` or a URL. */
  coverUri: string;
  /** Local-file art, which can't be fetched; see rasterizeLocalCover. */
  isLocalCover: boolean;
  /** The small cover, shown first when the large one is slow to arrive. */
  previewUrl: string | null;
  artistId?: string;
  trackId?: string;
  /**
   * True once the track changed, the host left the page, or the style this apply paints
   * is no longer the selected one, so results must not be painted.
   */
  isStale: () => boolean;
}

const styleForKey = (key: string): BackgroundStyle =>
  key === PAGE_BACKGROUND_KEY ? getBackgroundStyle() : "dynamic";

const toImageUrl = (uri: string) =>
  uri.startsWith("spotify:image:") ? uri.replace("spotify:image:", "https://i.scdn.co/image/") : uri;

function snapshotTrack(host: HTMLElement, key: string, style: BackgroundStyle): TrackSnapshot {
  const coverUri = SpotifyPlayer.GetCover("large") ?? "";
  const trackUri = SpotifyPlayer.GetUri();
  // GetCover falls back to the placeholder when there is no small size; never preview that.
  const smallCover = SpotifyPlayer.GetCover("small") ?? "";
  const previewUrl = smallCover.startsWith("spotify:image:")
    ? toImageUrl(smallCover)
    : smallCover.startsWith("https://") && smallCover !== COVER_PLACEHOLDER_URL
      ? smallCover
      : null;

  return {
    coverUri,
    isLocalCover: coverUri.startsWith("spotify:local"),
    previewUrl,
    artistId: SpotifyPlayer.GetArtists()?.[0]?.uri?.replace("spotify:artist:", "") || undefined,
    trackId: SpotifyPlayer.GetId() ?? undefined,
    isStale: () =>
      !host.isConnected ||
      SpotifyPlayer.GetUri() !== trackUri ||
      (SpotifyPlayer.GetCover("large") ?? "") !== coverUri ||
      // Switched to another style (None included) while this one was loading.
      styleForKey(key) !== style,
  };
}

// ─── Image loading ───────────────────────────────────────────────────────────

/** How long to wait for an image to decode before giving up on it. */
const IMAGE_DECODE_TIMEOUT_MS = 8000;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => {
      timeoutId = setTimeout(() => reject(new Error("timed out")), ms);
    }),
  ]).finally(() => clearTimeout(timeoutId));
}

/**
 * A source Kawarp can ingest: a fetchable URL (remote covers) or a decoded Blob
 * (local-file art, which can't be fetched).
 */
type KawarpSource =
  | { kind: "url"; value: string }
  | { kind: "blob"; value: Blob };

/**
 * Rasterize Spotify local-file artwork into a Blob.
 *
 * Local covers are served through the client's `spotify:local:` scheme: they
 * render in `<img>`/CSS but can't be `fetch()`ed (which is how `Kawarp.loadImage`
 * resolves a URL), and WebGL can't sample a raw cross-scheme `<img>` either. We
 * draw the decoded image to a canvas and export it as a same-origin Blob, which
 * `Kawarp.loadBlob` can then sample cleanly.
 *
 * Returns `null` if the art can't be decoded or the canvas is tainted.
 */
async function rasterizeLocalCover(coverUrl: string): Promise<Blob | null> {
  if (!coverUrl) return null;

  const img = new Image();
  img.decoding = "async";
  img.src = coverUrl;

  try {
    await withTimeout(img.decode(), IMAGE_DECODE_TIMEOUT_MS);
  } catch (err) {
    dynamicBgLogger.error("Local cover failed to decode for dynamic background", err);
    return null;
  }

  const width = img.naturalWidth;
  const height = img.naturalHeight;
  if (!width || !height) return null;

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0);

  try {
    return await new Promise<Blob | null>((resolve, reject) => {
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error("toBlob produced no data"))),
        "image/png"
      );
    });
  } catch (err) {
    // Thrown when the canvas is tainted (cross-origin art served without CORS).
    dynamicBgLogger.error("Local cover could not be exported to a blob", err);
    return null;
  }
}

/** The DJ's voiceover art lives here, served without CORS, so it can't be fetched or sampled. */
const DJ_COVER_HOST = "https://lexicon-assets.spotifycdn.com/";

/**
 * Paint the DJ art's colors for Kawarp to warp, in place of the art itself. The DJ
 * context lists them as `#AARRGGBB`; the fallbacks are what it sent on 2026-11-27.
 */
async function rasterizeDJCover(): Promise<Blob | null> {
  const meta = Spicetify?.Player?.data?.context?.metadata ?? {};
  const color = (key: string, fallback: string) => {
    const value = meta[`narration.${key}.color`];
    return /^#[0-9a-f]{8}$/i.test(value ?? "") ? `#${value.slice(3)}` : fallback;
  };
  const size = 300;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = color("background", "#0A59B8");
  ctx.fillRect(0, 0, size, size);
  const blobs: [string, string, number, number][] = [
    ["jellyfish.top", "#19E68C", 0.3, 0.3],
    ["jellyfish.mid", "#1ED7BC", 0.7, 0.45],
    ["jellyfish.bottom", "#1E95D7", 0.4, 0.75],
  ];
  for (const [key, fallback, x, y] of blobs) {
    const gradient = ctx.createRadialGradient(x * size, y * size, 0, x * size, y * size, size * 0.4);
    gradient.addColorStop(0, color(key, fallback));
    gradient.addColorStop(1, "transparent");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);
  }
  return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
}

/**
 * Resolve a cover into something Kawarp can load. Remote covers pass through as a
 * URL; local-file covers are rasterized to a Blob (see {@link rasterizeLocalCover}).
 */
async function resolveKawarpSource(track: TrackSnapshot): Promise<KawarpSource | null> {
  if (track.coverUri.startsWith(DJ_COVER_HOST)) {
    const blob = await rasterizeDJCover();
    return blob ? { kind: "blob", value: blob } : null;
  }
  if (!track.isLocalCover) {
    return { kind: "url", value: toImageUrl(track.coverUri) };
  }
  const blob = await rasterizeLocalCover(track.coverUri);
  return blob ? { kind: "blob", value: blob } : null;
}

/** Load a previously-resolved source into a Kawarp instance. */
async function loadKawarpSource(kawarp: Kawarp, source: KawarpSource): Promise<void> {
  if (source.kind === "blob") {
    await kawarp.loadBlob(source.value);
  } else {
    await kawarp.loadImage(source.value);
  }
  // The new cover crossfades in from here.
  drawAtFullRate();
}

/** How long the full-size cover gets before a small preview is shown instead. */
const COVER_PREVIEW_AFTER_MS = 250;

/**
 * The cover as a Blob, requested at high priority. Handing Kawarp a URL leaves
 * the download to the browser at image priority, and on a slow link it then
 * loses to the lyrics request: the background stayed blank until the lyrics
 * had finished downloading. Resolves null if the fetch fails.
 */
async function fetchCoverBlob(url: string): Promise<Blob | null> {
  try {
    const res = await fetch(url, { priority: "high" } as RequestInit);
    return res.ok ? await res.blob() : null;
  } catch {
    return null;
  }
}

/**
 * Load a remote cover so something shows quickly on a slow connection: if the
 * full-size image isn't in within COVER_PREVIEW_AFTER_MS, the small cover (a
 * few KB, and usually cached already by the playbar) goes in first and the
 * full one crossfades over it once it arrives. `onLoaded` runs after each load
 * that went through, so the caller can start the instance.
 */
async function loadCoverProgressively(
  kawarp: Kawarp,
  source: KawarpSource,
  previewUrl: string | null,
  isStale: () => boolean,
  onLoaded: () => void
): Promise<void> {
  if (source.kind !== "url") {
    if (await queueKawarpLoad(kawarp, source, isStale)) onLoaded();
    return;
  }

  const full = fetchCoverBlob(source.value);
  const timedOut = Symbol("timedOut");
  const early = await Promise.race([
    full,
    new Promise<typeof timedOut>((r) => setTimeout(() => r(timedOut), COVER_PREVIEW_AFTER_MS)),
  ]);

  if (early === timedOut && previewUrl && previewUrl !== source.value) {
    if (await queueKawarpLoad(kawarp, { kind: "url", value: previewUrl }, isStale)) onLoaded();
  }

  const blob = early === timedOut ? await full : early;
  const finalSource: KawarpSource = blob ? { kind: "blob", value: blob } : source;
  if (await queueKawarpLoad(kawarp, finalSource, isStale)) onLoaded();
}

const kawarpLoadChains = new WeakMap<Kawarp, Promise<unknown>>();

/**
 * Load into `kawarp` after any load already running on it. Unserialized, a slow
 * load for the previous track could finish after the current track's and leave
 * the wrong art showing. Each queued load re-checks `isStale` when its turn
 * comes, so skipped-past tracks are dropped. Resolves true if it loaded and is
 * still current: a skip during the load itself must not start the instance on
 * the old art, since the newer track's load is already queued behind this one.
 */
function queueKawarpLoad(
  kawarp: Kawarp,
  source: KawarpSource,
  isStale: () => boolean
): Promise<boolean> {
  const previous = kawarpLoadChains.get(kawarp) ?? Promise.resolve();
  const next = previous
    .catch(() => undefined)
    .then(async () => {
      if (isStale()) return false;
      await loadKawarpSource(kawarp, source);
      return !isStale();
    });
  kawarpLoadChains.set(kawarp, next.catch(() => undefined));
  return next;
}

// ─── Styles ──────────────────────────────────────────────────────────────────

/**
 * Paint `host`'s background for the playing track. `key` names its Kawarp instance;
 * the lyrics page (PAGE_BACKGROUND_KEY) takes the style picked in Settings, every
 * other host (the NPV) always animates.
 */
export default async function ApplyDynamicBackground(host: HTMLElement, key: string) {
  if (!host) return;
  // The NPV lyrics card must stay transparent: the NPV's own background shows through.
  if (host.closest("#SpicyLyricsPage.CardMode")) return;
  const style = styleForKey(key);
  dynamicBgLogger.debug("Applying background", { key, style });
  if (key === PAGE_BACKGROUND_KEY) host.closest("#SpicyLyricsPage")?.classList.toggle("NoBackground", style === "none");
  if (style === "none") {
    retireLayers(host, null);
    return;
  }
  // A fixed night sky drawn in CSS (spicy-dynamic-bg.css); it doesn't change with the track.
  if (style === "starry") {
    const live = liveLayer(host, ".StarryBackground");
    if (live) {
      retireLayers(host, live);
      return;
    }
    const layer = document.createElement("div");
    layer.classList.add("spicy-dynamic-bg", "StarryBackground");
    host.appendChild(layer);
    revealLayer(host, layer);
    return;
  }

  const track = snapshotTrack(host, key, style);
  // Nothing to paint, and a fetch of "" would load the app page itself.
  if (!track.coverUri) return;
  if (style === "color") return applyColorBackground(host, track);
  if (style === "artist" || style === "cover") return applyImageBackground(host, track, style);
  if (style === "amll" && IsAMLLBackgroundAvailable()) return applyAmllBackground(host, key, track);
  return applyKawarpBackground(host, key, track);
}

/** The page's refined CSS fades a new canvas in; the NPV leaves that to Kawarp's own blend. */
const fadesInWithCss = (key: string) => key === PAGE_BACKGROUND_KEY && isRefined();

/** Runs after each image that went into `kawarp`; the first one reveals its canvas. */
function onCanvasLoaded(host: HTMLElement, key: string, canvas: HTMLElement, kawarp: Kawarp) {
  // Disposed or replaced (page closed, NPV cleanup, style switch) while loading.
  if (KawarpMap.get(key) !== kawarp) return;
  startKawarp(kawarp);
  if (!canvas.classList.contains("is-pending")) return;
  revealLayer(host, canvas);
  if (fadesInWithCss(key)) kawarp.setOptions({ transitionDuration: KawarpTransitionDuration });
}

/** Kawarp's canvas layer; the AMLL style's canvas is told apart by its class. */
const KAWARP_LAYER = "canvas:not(.AMLLBackground)";
const AMLL_LAYER = "canvas.AMLLBackground";

async function applyKawarpBackground(host: HTMLElement, key: string, track: TrackSnapshot) {
  if (liveLayer(host, KAWARP_LAYER)?.getAttribute("data-cover-id") === track.coverUri) return;

  // Resolve a Kawarp-loadable source up front (rasterizing local art if needed)
  // so we can bail before touching any instance when there's nothing to show.
  const source = await resolveKawarpSource(track);
  if (!source) {
    dynamicBgLogger.warn("No loadable cover for dynamic background; skipping", { cover: track.coverUri });
    return;
  }

  // Resolving can block for seconds (rasterizing a local cover waits up to
  // IMAGE_DECODE_TIMEOUT_MS). A newer call, or the teardown, owns this key's
  // instance by then: loading our stale cover would flash the previous track's
  // art, and building a new one on a detached host would leak its render loop.
  if (track.isStale()) {
    dynamicBgLogger.debug("Track or host changed while resolving dynamic background; skipping stale apply", { key });
    return;
  }

  // Re-queried rather than trusting the pre-await snapshot: a concurrent call may
  // have replaced this key's canvas while we were resolving.
  const liveCanvas = liveLayer(host, KAWARP_LAYER);
  const liveKawarp = liveCanvas ? KawarpMap.get(key) : undefined;
  if (liveCanvas && liveKawarp) {
    liveCanvas.setAttribute("data-cover-id", track.coverUri);
    try {
      await loadCoverProgressively(liveKawarp, source, track.previewUrl, track.isStale, () =>
        onCanvasLoaded(host, key, liveCanvas, liveKawarp)
      );
    } catch (err) {
      dynamicBgLogger.warn("Dynamic background load failed", err);
    }
    return;
  }

  const cssFade = fadesInWithCss(key);
  const canvas = document.createElement("canvas");
  canvas.classList.add("spicy-dynamic-bg", "is-pending");
  canvas.setAttribute("data-cover-id", track.coverUri);

  // An instance whose canvas is gone would otherwise be overwritten here and
  // keep rendering forever.
  KawarpMap.get(key)?.dispose();

  const kawarp = new Kawarp(canvas, {
    ...KawarpOptionsStatic,
    animationSpeed: currentSpeed,
    // When CSS fades the canvas in, the first image goes in at once.
    transitionDuration: cssFade ? 0 : KawarpOptionsStatic.transitionDuration,
  });
  appliedSpeeds.set(kawarp, currentSpeed);
  KawarpMap.set(key, kawarp);
  canvasKawarps.set(canvas, kawarp);
  kawarpCanvases.set(kawarp, canvas);
  host.appendChild(canvas);
  // Set before the first image, so it isn't blurred twice.
  kawarp.blurPasses = blurPassesFor(kawarp, key, isExperimentEnabled("musicReactiveBackground"));

  try {
    await loadCoverProgressively(kawarp, source, track.previewUrl, track.isStale, () =>
      onCanvasLoaded(host, key, canvas, kawarp)
    );
  } catch (err) {
    dynamicBgLogger.warn("Dynamic background load failed", err);
    return;
  }
  if (!cssFade) {
    setTimeout(
      () => kawarp.setOptions({ transitionDuration: KawarpTransitionDuration }),
      KawarpOptionsStatic.transitionDuration * 2
    );
  }
}

/**
 * The AMLL style: a mesh gradient built from the cover, drawn by AMLL's own frame loop.
 * Falls back to Kawarp when WebGL can't be set up for it.
 */
async function applyAmllBackground(host: HTMLElement, key: string, track: TrackSnapshot) {
  if (liveLayer(host, AMLL_LAYER)?.getAttribute("data-cover-id") === track.coverUri) return;

  const source = await resolveKawarpSource(track);
  if (!source) {
    dynamicBgLogger.warn("No loadable cover for AMLL background; skipping", { cover: track.coverUri });
    return;
  }
  if (track.isStale()) return;

  // Re-queried after the await, as in applyKawarpBackground.
  let canvas = liveLayer(host, AMLL_LAYER);
  let instance = AMLLBackgroundMap.get(key);
  if (!canvas || instance?.getElement() !== canvas) {
    // Play state and speed normally arrive by event; a new instance starts from the current ones.
    SetAMLLPlaybackPaused(!SpotifyPlayer.IsPlaying);
    SetAMLLAnimationSpeed(amllSpeed());
    const created = CreateAMLLBackground();
    if (!created) return applyKawarpBackground(host, key, track);
    DisposeAMLLBackground(key);
    instance = created;
    canvas = instance.getElement();
    canvas.classList.add("spicy-dynamic-bg", "AMLLBackground", "is-pending");
    AMLLBackgroundMap.set(key, instance);
    host.appendChild(canvas);
    // A new mesh under Edit Mode's stage starts paused, like the one it replaces.
    if (key === PAGE_BACKGROUND_KEY && $pageBackgroundCovered.get()) instance.pause();
  }
  canvas.setAttribute("data-cover-id", track.coverUri);

  const loaded = await LoadAMLLCover(instance, source.value);
  // Disposed or replaced (page closed, style switch) or skipped past while loading.
  if (!loaded || track.isStale() || AMLLBackgroundMap.get(key) !== instance) return;
  if (canvas.classList.contains("is-pending")) revealLayer(host, canvas);
}

/** The artist's header image when `style` asks for it, else the cover. */
async function resolveBackgroundImage(track: TrackSnapshot, style: "artist" | "cover"): Promise<string> {
  if (style === "cover" || !track.artistId || !track.trackId) return track.coverUri;
  try {
    return (await ArtistVisuals.ApplyContent(track.artistId, track.trackId)) || track.coverUri;
  } catch (error) {
    dynamicBgLogger.error("Artist image lookup failed; using the cover", error);
    return track.coverUri;
  }
}

/** Fetch the playing artist's image ahead of time, so the Artist Image style paints without waiting on it. */
export async function PrefetchArtistImage(): Promise<void> {
  if (getBackgroundStyle() !== "artist" || SpotifyPlayer.IsDJ()) return;
  const artistId = SpotifyPlayer.GetArtists()?.[0]?.uri?.replace("spotify:artist:", "");
  const trackId = SpotifyPlayer.GetId();
  if (!artistId || !trackId) return;
  await ArtistVisuals.ApplyContent(artistId, trackId).catch((error) =>
    dynamicBgLogger.warn("Unable to prefetch the artist image", error)
  );
}

async function applyImageBackground(host: HTMLElement, track: TrackSnapshot, style: "artist" | "cover") {
  const imageUri = await resolveBackgroundImage(track, style);
  if (!imageUri || track.isStale()) return;

  const isCurrent = () => liveLayer(host, ".StaticBackground")?.getAttribute("data-cover-id") === imageUri;
  if (isCurrent()) {
    // Same image under a different style (no artist header): just clear anything else.
    retireLayers(host, liveLayer(host, ".StaticBackground")!);
    return;
  }

  const url = toImageUrl(imageUri);
  const src = imageUri.startsWith("spotify:local")
    ? url
    : ((await BlobURLMaker(url).catch(() => null)) ?? url);
  // Decoded before it goes in, so the transition starts on a painted image.
  const preload = new Image();
  preload.src = src;
  await withTimeout(preload.decode(), IMAGE_DECODE_TIMEOUT_MS).catch(() => undefined);

  // Another apply for this same track may have painted it while we awaited.
  if (track.isStale() || isCurrent()) return;

  const layer = document.createElement("div");
  layer.classList.add("spicy-dynamic-bg", "StaticBackground");
  layer.style.setProperty("--BackgroundImage", `url("${src}")`);
  layer.setAttribute("data-cover-id", imageUri);
  host.appendChild(layer);
  revealLayer(host, layer);
}

/**
 * `r, g, b, a` triplets for the Cover Colors layer, read by spicy-dynamic-bg.css.
 * The original look paints `min` under a `high` wash from Spotify's best-fit set;
 * the refined one always uses the dark set's two deepest tones, so white lyrics stay legible.
 */
interface Palette {
  min: string;
  high: string;
  deep: string;
  wash: string;
}

const FALLBACK_COLOR = "18, 18, 18, 1";
const FALLBACK_PALETTE: Palette = { min: FALLBACK_COLOR, high: FALLBACK_COLOR, deep: FALLBACK_COLOR, wash: FALLBACK_COLOR };
const paletteCache = new Map<string, Palette>();
const PALETTE_CACHE_SIZE = 32;

type RgbaColor = { red: number; green: number; blue: number; alpha: number };
const rgba = (c: RgbaColor) => `${c.red}, ${c.green}, ${c.blue}, ${c.alpha}`;

async function fetchSpotifyPalette(coverUri: string): Promise<Palette | null> {
  try {
    const query = await Spicetify.GraphQL.Request(Spicetify.GraphQL.Definitions.getDynamicColorsByUris, {
      imageUris: [coverUri],
    });
    const colors = query.data.dynamicColors[0];
    const bestFit = colors[colors.bestFit === "LIGHT" ? "light" : "dark"];
    return {
      min: rgba(bestFit.minContrast.backgroundBase),
      high: rgba(bestFit.highContrast.backgroundBase),
      deep: rgba(colors.dark.higherContrast.backgroundBase),
      wash: rgba(colors.dark.highContrast.backgroundBase),
    };
  } catch (err) {
    dynamicBgLogger.warn("Spotify has no colors for this cover; averaging it instead", err);
    return null;
  }
}

/** For covers Spotify can't analyze (local files): the cover's average color, darkened. */
async function averagePalette(track: TrackSnapshot): Promise<Palette | null> {
  const blob = track.isLocalCover
    ? await rasterizeLocalCover(track.coverUri)
    : await fetchCoverBlob(toImageUrl(track.coverUri));
  if (!blob) return null;
  try {
    const bitmap = await createImageBitmap(blob, { resizeWidth: 8, resizeHeight: 8, resizeQuality: "medium" });
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 8;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();
    const pixels = ctx.getImageData(0, 0, 8, 8).data;
    const sum = [0, 0, 0];
    for (let i = 0; i < pixels.length; i += 4) {
      sum[0] += pixels[i];
      sum[1] += pixels[i + 1];
      sum[2] += pixels[i + 2];
    }
    const shade = (factor: number) =>
      `${sum.map((channel) => Math.round((channel / 64) * factor)).join(", ")}, 1`;
    return { min: shade(0.6), high: shade(0.35), deep: shade(0.3), wash: shade(0.55) };
  } catch (err) {
    dynamicBgLogger.warn("Cover couldn't be averaged for Cover Colors", err);
    return null;
  }
}

async function getPalette(track: TrackSnapshot): Promise<Palette | null> {
  const cached = paletteCache.get(track.coverUri);
  if (cached) return cached;
  const palette =
    (track.isLocalCover ? null : await fetchSpotifyPalette(track.coverUri)) ?? (await averagePalette(track));
  if (!palette) return null;
  if (paletteCache.size >= PALETTE_CACHE_SIZE) paletteCache.delete(paletteCache.keys().next().value!);
  paletteCache.set(track.coverUri, palette);
  return palette;
}

function setPalette(layer: HTMLElement, palette: Palette) {
  layer.style.setProperty("--MinContrastColor", palette.min);
  layer.style.setProperty("--HighContrastColor", palette.high);
  layer.style.setProperty("--DeepColor", palette.deep);
  layer.style.setProperty("--WashColor", palette.wash);
}

async function applyColorBackground(host: HTMLElement, track: TrackSnapshot) {
  const palette = (await getPalette(track)) ?? FALLBACK_PALETTE;
  if (track.isStale()) return;

  const live = liveLayer(host, ".ColorBackground");
  if (live) {
    // CSS transitions the colors from the old palette to this one.
    setPalette(live, palette);
    return;
  }
  const layer = document.createElement("div");
  layer.classList.add("spicy-dynamic-bg", "ColorBackground");
  setPalette(layer, palette);
  host.appendChild(layer);
  revealLayer(host, layer);
}

// The original look drops Cover Colors to black on every song change and paints the
// new palette a second later. The refined one goes through the normal songchange apply.
let colorFadeTimeout: ReturnType<typeof setTimeout> | null = null;

Global.Event.listen("playback:songchange", () => {
  if (isRefined() || getBackgroundStyle() !== "color" || !PageContainer) return;
  const contentBox = PageContainer.querySelector<HTMLElement>(".ContentBox");
  const layer = contentBox && liveLayer(contentBox, ".ColorBackground");
  if (colorFadeTimeout && layer) setPalette(layer, FALLBACK_PALETTE);
  if (colorFadeTimeout) clearTimeout(colorFadeTimeout);

  colorFadeTimeout = setTimeout(() => {
    colorFadeTimeout = null;
    const box = PageContainer?.querySelector<HTMLElement>(".ContentBox");
    if (box) void ApplyDynamicBackground(box, PAGE_BACKGROUND_KEY);
  }, 1000);
});

/** Switching styles: the refined look crossfades, the original swaps at once. */
function reapplyPageBackground() {
  const contentBox = PageContainer?.querySelector<HTMLElement>(".ContentBox");
  if (!contentBox) return;
  if (!isRefined()) {
    KawarpMap.get(PAGE_BACKGROUND_KEY)?.dispose();
    KawarpMap.delete(PAGE_BACKGROUND_KEY);
    DisposeAMLLBackground(PAGE_BACKGROUND_KEY);
    contentBox.querySelectorAll(OWN_LAYERS).forEach((el) => el.remove());
  } else {
    // A canvas still loading belongs to the style being left: its apply is stale now and
    // won't reveal it, and switching back would otherwise find it and skip building one.
    for (const pending of contentBox.querySelectorAll(":scope > canvas.spicy-dynamic-bg.is-pending")) {
      const kawarp = canvasKawarps.get(pending);
      if (kawarp && KawarpMap.get(PAGE_BACKGROUND_KEY) === kawarp) KawarpMap.delete(PAGE_BACKGROUND_KEY);
      kawarp?.dispose();
      const amll = ReleaseAMLLCanvas(pending);
      if (amll) DisposeAMLLInstance(amll);
      pending.remove();
    }
  }
  void ApplyDynamicBackground(contentBox, PAGE_BACKGROUND_KEY);
}

$backgroundStyle.listen(reapplyPageBackground);

// ─── Image blur ──────────────────────────────────────────────────────────────

const MAX_BACKGROUND_BLUR = 48;

// Blur is a pure paint change on the existing layer, so it goes straight into a CSS
// var rather than rebuilding the background. Only on the page: a var on <html>
// restyles all of Spotify, about 75 ms per slider step.
function applyBackgroundBlur(blur: number) {
  const px = Math.min(Math.max(Number(blur) || 0, 0), MAX_BACKGROUND_BLUR);
  PageContainer?.style.setProperty("--BackgroundImageBlur", `${px}px`);
}

applyBackgroundBlur($backgroundBlur.get());
$backgroundBlur.listen(applyBackgroundBlur);

// A freshly opened page (PiP or otherwise) is a brand new element with no inline var.
Global.Event.listen("page:open", () => applyBackgroundBlur($backgroundBlur.get()));

// ─── Animation speed ─────────────────────────────────────────────────────────

/** Last speed handed to the instances; new ones start at it. Kawarp eases between values itself. */
let currentSpeed = KawarpOptionsStatic.animationSpeed ?? PAUSED_SPEED;
/** The AMLL speed the energy follower last set, or -1 while it isn't driving the mesh. */
let lastAmllEnergySpeed = -1;
/** The speed the AMLL mesh should have now: the energy follower's while it drives it. */
const amllSpeed = () => (lastAmllEnergySpeed >= 0 ? lastAmllEnergySpeed : currentSpeed);

/** The speed each instance was last handed, so an unchanged one isn't sent again on every tick. */
const appliedSpeeds = new WeakMap<Kawarp, number>();

function applyAnimationSpeed(kawarp: Kawarp) {
  if (appliedSpeeds.get(kawarp) === currentSpeed) return;
  appliedSpeeds.set(kawarp, currentSpeed);
  kawarp.setOptions({ animationSpeed: currentSpeed });
}

function setAnimationSpeed(speed: number) {
  // Reduced motion and a calm keep the full-page background at its slow paused drift.
  currentSpeed = reducedMotion.matches || calm ? Math.min(speed, PAUSED_SPEED) : speed;
  // A suspended instance isn't drawn; SetKawarpSuspended brings it up to speed when it resumes.
  KawarpMap.forEach((kawarp, key) => {
    if (!isSuspended(key)) applyAnimationSpeed(kawarp);
  });
  SetAMLLAnimationSpeed(amllSpeed());
}

/** Successful analysis, or `null` once we know the track has no analysis (stops progress-handler spam). */
const audioAnalysisCache = new Map<string, AudioAnalysisData | null>();
const audioAnalysisInflightRequests = new Map<string, Promise<AudioAnalysisData | null>>();
let latestPlaybackTrackUri: string | null = null;

const pruneAudioAnalysisCache = (activeTrackUri: string) => {
  for (const cachedTrackUri of audioAnalysisCache.keys()) {
    if (cachedTrackUri !== activeTrackUri) {
      audioAnalysisCache.delete(cachedTrackUri);
    }
  }
};

export const getAudioAnalysisForTrack = async (uri: string): Promise<AudioAnalysisData | null> => {
  if (audioAnalysisCache.has(uri)) {
    return audioAnalysisCache.get(uri)!;
  }

  const inflight = audioAnalysisInflightRequests.get(uri);
  if (inflight) {
    return inflight;
  }

  const request = getDynamicAudioAnalysis(uri)
    .then((analysis) => {
      audioAnalysisCache.set(uri, analysis);
      return analysis;
    })
    .finally(() => {
      audioAnalysisInflightRequests.delete(uri);
    });

  audioAnalysisInflightRequests.set(uri, request);
  return request;
};

Global.Event.listen("playback:songchange", () => {
  latestPlaybackTrackUri = SpotifyPlayer.GetUri() ?? null;

  if (latestPlaybackTrackUri) {
    pruneAudioAnalysisCache(latestPlaybackTrackUri);
  } else {
    audioAnalysisCache.clear();
  }
});

Global.Event.listen("playback:playpause", (e: { data?: { isPaused?: boolean } }) => {
  setAnimationSpeed(e?.data?.isPaused ? PAUSED_SPEED : 1);
  SetAMLLPlaybackPaused(!!e?.data?.isPaused);
});

reducedMotion.addEventListener("change", () => setAnimationSpeed(SpotifyPlayer.IsPlaying ? 1 : PAUSED_SPEED));

// Something is about to block the main thread for a moment (a third-party frame loading
// in Spotify's own renderer). A slow drift hides the dropped frames; full motion shows them.
Global.Event.listen("background:calm", (on: boolean) => {
  calm = on;
  setAnimationSpeed(SpotifyPlayer.IsPlaying ? 1 : PAUSED_SPEED);
});

Global.Event.listen("playback:progress", async () => {
  // Speed only matters to live backgrounds; a new one picks it up on the next tick.
  if (KawarpMap.size === 0 && AMLLBackgroundMap.size === 0) return;
  const songUri = SpotifyPlayer.GetUri();
  // Local tracks have no Spotify audio analysis.
  if (!songUri || songUri.startsWith("spotify:local:")) {
    if (songUri) setMotionTrack(songUri, null);
    setAnimationSpeed(1);
    return;
  }

  latestPlaybackTrackUri = songUri;
  const audioAnalysisData = await getAudioAnalysisForTrack(songUri);

  // Prevent stale async results from old tracks applying after rapid song switches.
  if (SpotifyPlayer.GetUri() !== songUri || latestPlaybackTrackUri !== songUri) return;

  // The music-driven clock and the energy follower read the analysis themselves, every frame.
  if (isExperimentEnabled("musicReactiveBackground") || isExperimentEnabled("energyReactiveBackground")) {
    setMotionTrack(songUri, audioAnalysisData);
  }
  if (isExperimentEnabled("musicReactiveBackground")) return;
  if (!audioAnalysisData) {
    setAnimationSpeed(1);
    return;
  }

  pruneAudioAnalysisCache(songUri);
  if (isExperimentEnabled("beatDrivenMotion")) {
    // Progress events come too far apart to land on each beat; the frame loop below takes over.
    beatSpeedAnalysis = { uri: songUri, data: audioAnalysisData };
    return;
  }
  beatSpeedAnalysis = null;
  setAnimationSpeed(animSpeedController.getSpeedMultiplier(SpotifyPlayer.GetPosition() / 1000, audioAnalysisData));
});

// Beat-driven motion: the speed follows the beats from the frame loop, sampled at
// BEAT_SPEED_INTERVAL_MS and rounded to BEAT_SPEED_STEP, so the backgrounds are only
// handed a new speed when it visibly changes rather than on every frame.
const BEAT_SPEED_INTERVAL_MS = 50;
const BEAT_SPEED_STEP = 0.05;
let beatSpeedAnalysis: { uri: string; data: AudioAnalysisData } | null = null;
let lastBeatSpeedSample = 0;
let lastBeatSpeed = -1;

onAnimationFrame((timestamp) => {
  if (!beatSpeedAnalysis || timestamp - lastBeatSpeedSample < BEAT_SPEED_INTERVAL_MS) return;
  // Paused keeps PAUSED_SPEED from the playpause handler; nothing drawn needs no speed.
  // The playpause handler sets its own speed, so forget the last step: resuming re-sends it.
  if (!SpotifyPlayer.IsPlaying || (KawarpMap.size === 0 && AMLLBackgroundMap.size === 0)) {
    lastBeatSpeed = -1;
    return;
  }
  if (!isExperimentEnabled("beatDrivenMotion") || SpotifyPlayer.GetUri() !== beatSpeedAnalysis.uri) {
    beatSpeedAnalysis = null;
    return;
  }
  lastBeatSpeedSample = timestamp;
  const speed = animSpeedController.getSpeedMultiplier(
    SpotifyPlayer.GetPosition() / 1000,
    beatSpeedAnalysis.data,
    true
  );
  const stepped = Math.round(speed / BEAT_SPEED_STEP) * BEAT_SPEED_STEP;
  // setAnimationSpeed always reaches the AMLL mesh, so an unchanged step stops here.
  if (stepped === lastBeatSpeed) return;
  lastBeatSpeed = stepped;
  setAnimationSpeed(stepped);
});

// ─── Beat pulse ──────────────────────────────────────────────────────────────
//
// The lyrics page background swells and brightens on each beat of the audio analysis,
// then eases back (BeatPulse.ts has the shape). Only `--sl_beat` is set on the layer;
// spicy-dynamic-bg.css folds it into each look's own scale and brightness. The AMLL mesh
// also gets the beat as its low-frequency volume.
//
// With `energyReactiveBackground`, `--sl_energy` (0..1, the music-driven clock's
// smoothed loudness) goes on the same layers, and the CSS brightens and saturates the
// background with it.

/** Multiplier on the pulse for each Pulse Strength setting. */
const BEAT_PULSE_STRENGTHS: Record<BeatPulseStrength, number> = { subtle: 0.5, normal: 1, strong: 1.6, intense: 2.2 };
/** Highest `--sl_beat`, so an accented beat at Intense stays a swell and not a jump. */
const MAX_BEAT_PULSE = 2.4;
/** Energy shown while nothing drives it (paused, no analysis): the clock's neutral level. */
const RESTING_ENERGY = 0.35;
/**
 * AMLL mesh flow speed for the song's energy, at its quietest and loudest (1 is its usual
 * playing speed). Kawarp gets the same from the music-driven clock's flow rate.
 */
const AMLL_SPEED_QUIET = 0.5;
const AMLL_SPEED_LOUD = 2.8;
/** How much faster the AMLL mesh flows at the peak of a full beat pulse, on top of the energy. */
const AMLL_BEAT_SURGE = 0.9;

/**
 * The song's smoothed energy for `--sl_energy` and the AMLL mesh, whatever the background:
 * a clock of its own, so it runs while the AMLL mesh or a still look is showing, not only
 * while Kawarp renders. Its time and scale go unused.
 */
const energyClock = new MotionClock();
let lastEnergyFrame: number | null = null;
const PAGE_BG_LAYERS = ":scope .ContentBox > .spicy-dynamic-bg";

let pulseAnalysis: { uri: string; data: AudioAnalysisData } | null = null;
let pulseRequestedUri: string | null = null;
let lastPulse = 0;
let lastEnergy = -1;

/** How hard the background is pulsing right now (0 when it isn't), for effects that follow the beat. */
export const GetBeatPulse = () => lastPulse;

const COVER = ":scope .ContentBox .NowBar .Header .MediaBox .MediaImageContainer";
let lastCoverPulse = 0;

onAnimationFrame((timestamp) => {
  const page = document.getElementById("SpicyLyricsPage");
  const backgroundOn = $backgroundBeatPulse.get();
  const coverOn = $coverBeatPulse.get();
  let beat = 0;
  if (page && (backgroundOn || coverOn) && !reducedMotion.matches && SpotifyPlayer.IsPlaying) {
    const uri = SpotifyPlayer.GetUri();
    if (uri && uri !== pulseRequestedUri && !uri.startsWith("spotify:local:")) {
      pulseRequestedUri = uri;
      getAudioAnalysisForTrack(uri).then((data) => {
        if (data && SpotifyPlayer.GetUri() === uri) pulseAnalysis = { uri, data };
      });
    }
    if (pulseAnalysis && pulseAnalysis.uri === uri) {
      const pulseAt = isExperimentEnabled("energyReactiveBackground") ? accentedPulseAt : beatPulseAt;
      beat = Math.min(
        MAX_BEAT_PULSE,
        pulseAt(pulseAnalysis.data, SpotifyPlayer.GetPosition() / 1000) *
          (BEAT_PULSE_STRENGTHS[$beatPulseStrength.get()] ?? 1)
      );
    }
  }
  const pulse = backgroundOn ? beat : 0;
  const coverPulse = coverOn ? beat : 0;
  // Skip the style writes while nothing visible changes (between beats, or paused).
  const changed = (next: number, last: number) =>
    !(Math.abs(next - last) < 0.002 && (next !== 0 || last === 0));

  if (changed(coverPulse, lastCoverPulse)) {
    lastCoverPulse = coverPulse;
    // Set on the cover itself: a custom property on the page would restyle all of it every frame.
    const cover = page?.querySelector<HTMLElement>(COVER);
    if (coverPulse) cover?.style.setProperty("--sl_cover-beat", coverPulse.toFixed(3));
    else cover?.style.removeProperty("--sl_cover-beat");
  }

  let energy = -1;
  if (page && isExperimentEnabled("energyReactiveBackground")) {
    const uri = SpotifyPlayer.GetUri();
    energyClock.step({
      dt: lastEnergyFrame === null ? 0 : (timestamp - lastEnergyFrame) / 1000,
      position: SpotifyPlayer.GetPosition() / 1000,
      playing: SpotifyPlayer.IsPlaying,
      reducedMotion: reducedMotion.matches,
      // A calm holds the energy at rest too, so the colours settle with the motion.
      calm,
      track: motionTrack && motionTrack.uri === uri ? motionTrack.model : null,
      strong: true,
    });
    lastEnergyFrame = timestamp;
    const held = energyClock.play * energyClock.follow;
    energy = RESTING_ENERGY + (energyClock.energy - RESTING_ENERGY) * held;

    // The AMLL mesh flows with the energy and surges on each beat (the pulse is already 0
    // while paused), easing back to its paused drift with playback.
    if (AMLLBackgroundMap.size > 0) {
      const energySpeed = AMLL_SPEED_QUIET + (AMLL_SPEED_LOUD - AMLL_SPEED_QUIET) * energyClock.energy;
      const playingSpeed = (1 + (energySpeed - 1) * energyClock.follow) * (1 + AMLL_BEAT_SURGE * Math.min(pulse, 1));
      const speed = PAUSED_SPEED + (playingSpeed - PAUSED_SPEED) * energyClock.play;
      if (Math.abs(speed - lastAmllEnergySpeed) >= 0.02) {
        lastAmllEnergySpeed = speed;
        SetAMLLAnimationSpeed(speed);
      }
    }
  } else {
    lastEnergyFrame = null;
    // Handing the mesh back: the usual speed, once.
    if (lastAmllEnergySpeed !== -1) {
      lastAmllEnergySpeed = -1;
      SetAMLLAnimationSpeed(currentSpeed);
    }
  }
  if (Math.abs(energy - lastEnergy) >= 0.004 || (energy === -1) !== (lastEnergy === -1)) {
    lastEnergy = energy;
    for (const layer of page?.querySelectorAll<HTMLElement>(PAGE_BG_LAYERS) ?? []) {
      if (energy >= 0) layer.style.setProperty("--sl_energy", energy.toFixed(3));
      else layer.style.removeProperty("--sl_energy");
    }
  }

  if (!changed(pulse, lastPulse)) return;
  lastPulse = pulse;
  if (page) {
    for (const layer of page.querySelectorAll<HTMLElement>(PAGE_BG_LAYERS)) {
      if (pulse) layer.style.setProperty("--sl_beat", pulse.toFixed(3));
      else layer.style.removeProperty("--sl_beat");
    }
  }
  // Capped where Strong used to top out, the most the mesh was ever handed.
  AMLLBackgroundMap.get(PAGE_BACKGROUND_KEY)?.setLowFreqVolume(Math.min(pulse, 1.6));
});
