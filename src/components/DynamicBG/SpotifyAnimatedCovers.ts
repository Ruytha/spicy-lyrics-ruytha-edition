// Animated covers in Spotify's own UI: an album page's header cover and the Now Playing
// sidebar's cover play the album's Apple Music animated cover (AnimatedCover.ts loads it)
// over Spotify's still image. Spotify re-renders both freely, so a light observer re-finds
// the images and puts the video back whenever they're replaced.
import "../../css/SpotifyAnimatedCovers.css";
import { isExperimentEnabled, onExperimentChange } from "../../utils/experiments.ts";
import { $animatedCovers } from "../../utils/stores.ts";
import Global from "../Global/Global.ts";
import { LoadAlbumAnimatedCover, PinAnimatedCovers } from "./AnimatedCover.ts";

const VIDEO_CLASS = "SL_SpotifyAnimatedCover";
const HOST_CLASS = "SL_SpotifyAnimatedCoverHost";
// Spotify's DOM changes constantly while it plays; re-checking at most this often is plenty.
const SYNC_INTERVAL_MS = 400;

type Slot = {
  /** Spotify's still cover image, or null when it isn't on screen. */
  image: () => HTMLImageElement | null;
  /** The album that image shows. */
  album: () => string | null;
  current: { image: HTMLImageElement; album: string; video: HTMLVideoElement | null } | null;
  generation: number;
};

function albumPageUri(): string | null {
  const path: string | undefined = (Spicetify.Platform as any)?.History?.location?.pathname;
  const id = path?.match(/^\/album\/([A-Za-z0-9]{22})/)?.[1];
  return id ? `spotify:album:${id}` : null;
}

function playingAlbumUri(): string | null {
  const item = Spicetify?.Player?.data?.item as
    | { album?: { uri?: string }; metadata?: Record<string, string> }
    | undefined;
  return item?.album?.uri ?? item?.metadata?.album_uri ?? null;
}

const slots: Slot[] = [
  {
    image: () =>
      albumPageUri()
        ? document.querySelector<HTMLImageElement>('[data-testid="entity-header"] .main-entityHeader-image img')
        : null,
    album: albumPageUri,
    current: null,
    generation: 0,
  },
  {
    image: () => document.querySelector<HTMLImageElement>('[data-testid="cover-art-slot"] img'),
    album: playingAlbumUri,
    current: null,
    generation: 0,
  },
];

function enabled(): boolean {
  return isExperimentEnabled("spotifyAnimatedCovers") && $animatedCovers.get();
}

function clear(slot: Slot) {
  slot.generation++;
  const video = slot.current?.video;
  if (video) {
    video.pause();
    video.parentElement?.classList.remove(HOST_CLASS);
    video.remove();
  }
  slot.current = null;
}

function syncSlot(slot: Slot) {
  const image = enabled() ? slot.image() : null;
  const album = image ? slot.album() : null;
  if (!image || !album) {
    if (slot.current) clear(slot);
    return;
  }
  const current = slot.current;
  if (current && current.image === image && current.album === album) {
    // Still in place; Spotify may have moved the image without replacing it.
    if (current.video && current.video.parentElement !== image.parentElement) image.parentElement?.append(current.video);
    return;
  }
  clear(slot);
  const gen = slot.generation;
  slot.current = { image, album, video: null };
  void LoadAlbumAnimatedCover(album).then((src) => {
    if (gen !== slot.generation || !src || !image.isConnected) return;
    const host = image.parentElement;
    if (!host) return;
    const video = document.createElement("video");
    video.className = VIDEO_CLASS;
    video.muted = true;
    video.loop = true;
    video.autoplay = true;
    video.playsInline = true;
    video.disablePictureInPicture = true;
    video.setAttribute("aria-hidden", "true");
    // The image's own rounding, so the video's corners match whatever Spotify draws.
    video.style.borderRadius = getComputedStyle(image).borderRadius;
    video.addEventListener("loadeddata", () => video.classList.add("Visible"), { once: true });
    video.src = src;
    host.classList.add(HOST_CLASS);
    host.append(video);
    if (slot.current) slot.current.video = video;
    video.play().catch(() => undefined);
  });
}

function sync() {
  for (const slot of slots) syncSlot(slot);
  PinAnimatedCovers(slots.flatMap((slot) => (slot.current ? [slot.current.album] : [])));
}

let timer: ReturnType<typeof setTimeout> | null = null;
function syncSoon() {
  if (timer) return;
  timer = setTimeout(() => {
    timer = null;
    sync();
  }, SYNC_INTERVAL_MS);
}

function start() {
  // Spicetify's globals appear after this module loads.
  if (!document.body || !(Spicetify as any)?.Platform?.History) {
    setTimeout(start, 500);
    return;
  }
  new MutationObserver(syncSoon).observe(document.body, { childList: true, subtree: true });
  (Spicetify.Platform as any).History.listen?.(syncSoon);
  Global.Event.listen("playback:songchange", syncSoon);
  $animatedCovers.listen(syncSoon);
  onExperimentChange((experiment) => {
    if (experiment.id === "spotifyAnimatedCovers") syncSoon();
  });
  sync();
}

start();
