// Cover Bleed: when the cover's outer edge is one flat colour, that colour carries on past
// the cover across its whole side of the page, so the cover sits in it with no visible
// edge, and turns into a darker shade of it behind the lyrics. Covers whose edges aren't
// one colour keep the usual background. The look and the conditions it steps aside for
// (Canvas Stage, a moving cover background, the sidebar card) live in CoverBleed.css.
import "../../css/CoverBleed.css";
import { isExperimentEnabled, onExperimentChange } from "../../utils/experiments.ts";
import Logger from "../../utils/Logger.ts";
import { $backgroundStyle } from "../../utils/stores.ts";
import Global from "../Global/Global.ts";
import { SpotifyPlayer } from "../Global/SpotifyPlayer.ts";
import { PageContainer } from "../Pages/PageView.ts";
import { type CoverEdge, CoverEdgeColor, DeepShade, Luminance, type RGB } from "./CoverEdge.ts";

const bleedLogger = new Logger("Cover Bleed");

const LAYER_CLASS = "SL_CoverBleed";
const ON_CLASS = "SL_CoverBleedOn";
const SAMPLE_SIZE = 96;
/** Edges brighter than this get dark title text under the cover, so it stays readable. */
const BRIGHT_EDGE = 0.45;
/** Extra cut past a frame line, as a share of the cover, so none of it shows at the edge. */
const CROP_MARGIN = 0.006;
/** Room between the Now Bar and the start of the fade, as a share of the page's width. */
const FADE_GAP = 0.01;

// Per cover image: its edge, or null when the edge isn't one colour. Kept for the session.
const edgeCache = new Map<string, Promise<CoverEdge | null>>();

function coverEdge(url: string): Promise<CoverEdge | null> {
  const cached = edgeCache.get(url);
  if (cached) return cached;
  const request = (async () => {
    const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) return null;
    const bitmap = await createImageBitmap(await res.blob(), {
      resizeWidth: SAMPLE_SIZE,
      resizeHeight: SAMPLE_SIZE,
      resizeQuality: "high",
    });
    const canvas = new OffscreenCanvas(SAMPLE_SIZE, SAMPLE_SIZE);
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();
    return CoverEdgeColor(ctx.getImageData(0, 0, SAMPLE_SIZE, SAMPLE_SIZE).data, SAMPLE_SIZE);
  })().catch((err) => {
    // Not remembered, so the next play of the cover tries again.
    bleedLogger.warn("Cover edge couldn't be read", err);
    edgeCache.delete(url);
    return null;
  });
  if (edgeCache.size >= 60) edgeCache.delete(edgeCache.keys().next().value!);
  edgeCache.set(url, request);
  return request;
}

function coverUrl(): string | null {
  const uri = SpotifyPlayer.GetCover("large");
  if (!uri?.startsWith("spotify:image:")) return null;
  return uri.replace("spotify:image:", "https://i.scdn.co/image/");
}

const css = (rgb: RGB) => `rgb(${rgb.map((c) => Math.round(c)).join(", ")})`;
const scale = (rgb: RGB, share: number) => rgb.map((c) => c * share) as RGB;

let layer: HTMLDivElement | null = null;
let generation = 0;
let observedBox: HTMLElement | null = null;
const resizeObserver = new ResizeObserver(() => measure());
let classObserver: MutationObserver | null = null;
let lastPageClasses = "";

function wanted(page: HTMLElement): boolean {
  return (
    isExperimentEnabled("coverBleed") &&
    $backgroundStyle.get() !== "none" &&
    !page.classList.contains("CardMode") &&
    !!page.querySelector(".ContentBox > .NowBar.Active")
  );
}

function ensureLayer(box: HTMLElement): HTMLDivElement {
  if (layer && layer.parentElement === box) return layer;
  layer?.remove();
  layer = box.ownerDocument.createElement("div");
  layer.className = LAYER_CLASS;
  layer.setAttribute("aria-hidden", "true");
  box.prepend(layer);
  return layer;
}

/** Where the cover's colour starts to fade: just past the Now Bar, from the cover's edge of the page. */
function measure() {
  const page = PageContainer;
  const box = page?.querySelector<HTMLElement>(".ContentBox");
  const bar = box?.querySelector<HTMLElement>(":scope > .NowBar.Active");
  if (!page || !box || !bar || !layer) return;
  const boxRect = box.getBoundingClientRect();
  if (boxRect.width === 0) return;
  const barRect = bar.getBoundingClientRect();
  const right = bar.classList.contains("RightSide");
  const edge = (right ? boxRect.right - barRect.left : barRect.right - boxRect.left) + boxRect.width * FADE_GAP;
  layer.style.setProperty("--sl_bleed-dir", right ? "to left" : "to right");
  layer.style.setProperty("--sl_bleed-split", `${((edge / boxRect.width) * 100).toFixed(2)}%`);
}

function watch(page: HTMLElement, box: HTMLElement) {
  if (observedBox !== box) {
    resizeObserver.disconnect();
    observedBox = box;
    resizeObserver.observe(box);
    const bar = box.querySelector(":scope > .NowBar");
    if (bar) resizeObserver.observe(bar);
  }
  if (!classObserver) {
    // The Now Bar opening, closing or swapping sides, the sidebar card and Canvas Stage all show as page classes.
    classObserver = new MutationObserver(() => {
      const classes = [...page.classList].filter((c) => c !== ON_CLASS).join(" ");
      if (classes === lastPageClasses) return;
      lastPageClasses = classes;
      void Refresh();
    });
    classObserver.observe(page, { attributes: true, attributeFilter: ["class"] });
  }
}

function hide(page: HTMLElement | null | undefined) {
  page?.classList.remove(ON_CLASS);
  page?.style.removeProperty("--sl_bleed-text");
  page?.style.removeProperty("--sl_bleed-zoom");
}

async function Refresh() {
  const gen = ++generation;
  const page = PageContainer;
  const box = page?.querySelector<HTMLElement>(".ContentBox");
  if (!page || !box) return;
  watch(page, box);
  const url = wanted(page) ? coverUrl() : null;
  if (!url) {
    hide(page);
    return;
  }
  const edge = await coverEdge(url);
  if (gen !== generation) return;
  if (!edge || coverUrl() !== url) {
    hide(page);
    return;
  }
  const el = ensureLayer(box);
  const { color, crop } = edge;
  el.style.setProperty("--sl_bleed", css(color));
  el.style.setProperty("--sl_bleed-deep", css(DeepShade(color)));
  // A thin frame line around the colour is zoomed past, so the cover meets the colour with no line.
  page.style.setProperty("--sl_bleed-zoom", crop > 0 ? (1 / (1 - 2 * (crop + CROP_MARGIN))).toFixed(4) : "1");
  // Bright edges get the title and artist in a deep shade of the edge colour instead of white.
  if (Luminance(color) > BRIGHT_EDGE) page.style.setProperty("--sl_bleed-text", css(scale(color, 0.22)));
  else page.style.removeProperty("--sl_bleed-text");
  measure();
  page.classList.add(ON_CLASS);
}

const refreshSoon = () => setTimeout(() => void Refresh(), 0);

Global.Event.listen("page:open", refreshSoon);
Global.Event.listen("page:destroy", () => {
  generation++;
  layer = null;
  observedBox = null;
  resizeObserver.disconnect();
  classObserver?.disconnect();
  classObserver = null;
  lastPageClasses = "";
});
Global.Event.listen("playback:songchange", refreshSoon);
Global.Event.listen("nowbar:open", refreshSoon);
Global.Event.listen("nowbar:close", refreshSoon);
Global.Event.listen("fullscreen:open", refreshSoon);
Global.Event.listen("fullscreen:exit", refreshSoon);
$backgroundStyle.listen(refreshSoon);
onExperimentChange((experiment) => {
  if (experiment.id === "coverBleed") refreshSoon();
});
