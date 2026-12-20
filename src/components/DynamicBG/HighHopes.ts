import "../../css/HighHopes.css";
import { onAnimationFrame } from "../../utils/AnimationFrameLoop.ts";
import { $highHopesMode } from "../../utils/stores.ts";
import { SpotifyPlayer } from "../Global/SpotifyPlayer.ts";
import { PageContainer } from "../Pages/PageView.ts";
import type { AudioAnalysisData } from "./BackgroundAnimationController.ts";
import { getAudioAnalysisForTrack } from "./dynamicBackground.ts";

// High Hopes by Panic! At The Disco gets a city at night behind the lyrics: a skyline along
// the bottom with lit windows, searchlights sweeping up from the rooftops, and fireworks
// launched in time with the song. They follow the song's own beat map: a few in the verses,
// one on every bar of the build, a burst on every beat of the choruses, none in the quiet
// bridge, and the sky fills for the last chorus. The playing lyric glows gold, and a banner
// names the song when it starts.

const PANIC_ID = "20JZFwl6HVl6yg8a4H3ZqK";
const TITLE = /^high hopes\b/i;
const PAGE_CLASS = "HighHopes";
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

/** The canvas is drawn at this fraction of the page's pixels. */
const SCALE = 0.5;
const FRAME_S = 1 / 40;
const GRAVITY = 0.09;
const MAX_SPARKS = 900;
const COLORS = ["#ffcf5a", "#ffe9a8", "#ff6f91", "#7cc8ff", "#ffffff"];

type Spark = { x: number; y: number; vx: number; vy: number; life: number; max: number; color: string; size: number };
type Pop = { x: number; y: number; life: number; size: number; color: string };
type Rocket = { x: number; y: number; vy: number; burstY: number; size: number; color: string };
type Building = { x: number; w: number; h: number; windows: { x: number; y: number; on: number }[] };

let active = false;
let lastKey = "";
let canvas: HTMLCanvasElement | null = null;
let ctx: CanvasRenderingContext2D | null = null;
let lastDraw = 0;
let skyline: Building[] = [];
let skylineFor = "";
let sparks: Spark[] = [];
let rockets: Rocket[] = [];
let pops: Pop[] = [];
let analysis: AudioAnalysisData | null = null;
let analysisUri = "";
let lastSongMs = -1;
let flare = 0;

function isHighHopes(): boolean {
  const item = Spicetify?.Player?.data?.item as
    | { name?: string; artists?: { uri?: string; name?: string }[]; metadata?: Record<string, string> }
    | undefined;
  if (!item || !TITLE.test(item.name ?? "")) return false;
  if ((item.artists ?? []).some((a) => a.uri?.endsWith(`:${PANIC_ID}`) || /^panic! at the disco$/i.test(a.name ?? ""))) return true;
  return Object.entries(item.metadata ?? {}).some(([k, v]) => k.startsWith("artist_uri") && v.endsWith(`:${PANIC_ID}`));
}

function ensureCanvas(): CanvasRenderingContext2D | null {
  const box = PageContainer?.querySelector<HTMLElement>(".ContentBox");
  if (!box) return null;
  if (!canvas || canvas.parentElement !== box) {
    canvas?.remove();
    canvas = box.ownerDocument.createElement("canvas");
    canvas.className = "SL_HighHopesSky";
    canvas.setAttribute("aria-hidden", "true");
    box.appendChild(canvas);
    ctx = canvas.getContext("2d");
    requestAnimationFrame(() => canvas?.classList.add("Visible"));
  }
  const w = Math.max(1, Math.round(box.clientWidth * SCALE));
  const h = Math.max(1, Math.round(box.clientHeight * SCALE));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  return ctx;
}

function removeCanvas() {
  const leaving = canvas;
  canvas = null;
  ctx = null;
  sparks = [];
  rockets = [];
  pops = [];
  if (!leaving) return;
  leaving.classList.remove("Visible");
  setTimeout(() => leaving.remove(), 900);
}

/** A seeded random, so the skyline is the same city every time it's drawn at a size. */
function seeded(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function buildSkyline(w: number, h: number) {
  const rand = seeded(7);
  const out: Building[] = [];
  const unit = Math.max(6, w / 90);
  for (let x = -unit; x < w + unit; ) {
    const bw = unit * (1.6 + rand() * 3.2);
    // Taller towers toward the middle, low blocks at the edges, like a skyline seen from across the water.
    const centre = 1 - Math.abs((x + bw / 2) / w - 0.5) * 1.3;
    const bh = h * (0.03 + rand() * 0.05 + Math.max(0, centre) * rand() * 0.07);
    const windows: Building["windows"] = [];
    const gap = Math.max(3, unit * 0.55);
    for (let wy = h - bh + gap; wy < h - gap; wy += gap * 1.5) {
      for (let wx = x + gap * 0.7; wx < x + bw - gap * 0.7; wx += gap) {
        if (rand() < 0.16) windows.push({ x: wx, y: wy, on: rand() });
      }
    }
    out.push({ x, w: bw, h: bh, windows });
    x += bw + unit * (rand() * 0.4);
  }
  skyline = out;
}

/** Section loudness in the song's own range, 0 (quietest section) to 1 (loudest). */
function intensityAt(sec: number): number {
  const sections = analysis?.sections ?? [];
  if (!sections.length) return 0.5;
  const louds = sections.map((s) => s.loudness);
  const lo = Math.min(...louds);
  const hi = Math.max(...louds);
  const s = sections.find((x) => sec >= x.start && sec < x.start + x.duration) ?? sections[sections.length - 1];
  return hi > lo ? (s.loudness - lo) / (hi - lo) : 0.5;
}

function launch(w: number, h: number, size: number, color?: string) {
  const x = w * (0.12 + Math.random() * 0.76);
  rockets.push({
    x,
    y: h * 0.9,
    vy: -(h * 0.018 + Math.random() * h * 0.006),
    burstY: h * (0.14 + Math.random() * 0.3),
    size,
    color: color ?? COLORS[Math.floor(Math.random() * COLORS.length)],
  });
}

function burst(r: Rocket) {
  const count = Math.round(40 + r.size * 70);
  const speed = (canvas?.height ?? 400) * 0.0105 * (0.7 + r.size * 0.6);
  const second = COLORS[Math.floor(Math.random() * COLORS.length)];
  for (let i = 0; i < count && sparks.length < MAX_SPARKS; i++) {
    const a = (i / count) * Math.PI * 2 + Math.random() * 0.2;
    const v = speed * (0.55 + Math.random() * 0.45);
    sparks.push({
      x: r.x,
      y: r.y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v,
      life: 0,
      max: 46 + Math.random() * 28,
      color: i % 3 === 0 ? second : r.color,
      size: 1.3 + r.size * 1.2,
    });
  }
  pops.push({ x: r.x, y: r.y, life: 0, size: r.size, color: r.color });
  flare = Math.min(1, flare + 0.25 + r.size * 0.35);
}

/**
 * Fires what the song has between the last frame and this one. Beats come from the
 * analysis; how many become fireworks depends on how loud that part of the song is.
 */
function schedule(fromMs: number, toMs: number, w: number, h: number) {
  if (!analysis || toMs <= fromMs || toMs - fromMs > 1000) return;
  const from = fromMs / 1000;
  const to = toMs / 1000;
  const bars = analysis.bars ?? [];
  for (const beat of analysis.beats) {
    if (beat.start < from) continue;
    if (beat.start >= to) break;
    const level = intensityAt(beat.start);
    const onBar = bars.some((b) => Math.abs(b.start - beat.start) < 0.05);
    if (level > 0.75) {
      // Chorus: something on every beat, a big one on the bar.
      launch(w, h, onBar ? 1 : 0.45);
      if (onBar && level > 0.9) launch(w, h, 0.7);
    } else if (level > 0.45) {
      if (onBar) launch(w, h, 0.6);
    } else if (level > 0.2) {
      if (onBar && Math.random() < 0.5) launch(w, h, 0.35);
    }
  }
}

function drawCity(c: CanvasRenderingContext2D, w: number, h: number, t: number, level: number) {
  // Searchlights from behind the rooftops, sweeping slowly; brighter as the song gets louder.
  c.save();
  c.globalCompositeOperation = "lighter";
  const beams = 3;
  for (let i = 0; i < beams; i++) {
    const bx = w * (0.2 + i * 0.3);
    const by = h;
    const angle = -Math.PI / 2 + Math.sin(t * (0.18 + i * 0.05) + i * 2.1) * 0.55;
    const len = h * 1.25;
    const spread = 0.07;
    const g = c.createLinearGradient(bx, by, bx + Math.cos(angle) * len, by + Math.sin(angle) * len);
    const alpha = 0.05 + level * 0.09 + flare * 0.05;
    g.addColorStop(0, `rgba(255, 226, 160, ${alpha.toFixed(3)})`);
    g.addColorStop(1, "rgba(255, 226, 160, 0)");
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(bx, by);
    c.lineTo(bx + Math.cos(angle - spread) * len, by + Math.sin(angle - spread) * len);
    c.lineTo(bx + Math.cos(angle + spread) * len, by + Math.sin(angle + spread) * len);
    c.closePath();
    c.fill();
  }
  c.restore();

  // The city, with a glow along the rooftops when fireworks light it.
  c.fillStyle = "rgba(6, 8, 20, 0.72)";
  for (const b of skyline) c.fillRect(b.x, h - b.h, b.w, b.h);
  const glow = c.createLinearGradient(0, h * 0.82, 0, h);
  glow.addColorStop(0, "rgba(255, 190, 110, 0)");
  glow.addColorStop(1, `rgba(255, 170, 90, ${(0.08 + flare * 0.14).toFixed(3)})`);
  c.fillStyle = glow;
  c.fillRect(0, h * 0.82, w, h * 0.18);
  for (const b of skyline) {
    for (const win of b.windows) {
      // Windows flicker on and off now and then.
      const lit = Math.sin(t * 0.3 + win.on * 40) > -0.6;
      if (!lit) continue;
      c.fillStyle = `rgba(255, 214, 130, ${(0.25 + win.on * 0.35).toFixed(2)})`;
      c.fillRect(win.x, win.y, 1.4, 1.6);
    }
  }
}

function draw(t: number, step: number) {
  const c = ensureCanvas();
  if (!c || !canvas) return;
  const { width: w, height: h } = canvas;
  const key = `${w}x${h}`;
  if (key !== skylineFor) {
    skylineFor = key;
    buildSkyline(w, h);
  }
  c.clearRect(0, 0, w, h);
  c.lineCap = "round";

  // Rockets climb, then burst.
  for (let i = rockets.length - 1; i >= 0; i--) {
    const r = rockets[i];
    r.y += r.vy * step;
    r.vy *= 0.985;
    c.fillStyle = "rgba(255, 236, 190, 0.85)";
    c.fillRect(r.x - 0.8, r.y, 1.6, 5);
    if (r.y <= r.burstY || r.vy > -0.4) {
      burst(r);
      rockets.splice(i, 1);
    }
  }

  // Sparks fall and fade, drawn additively so overlapping bursts bloom.
  c.save();
  c.globalCompositeOperation = "lighter";
  for (let i = sparks.length - 1; i >= 0; i--) {
    const s = sparks[i];
    s.life += step;
    if (s.life >= s.max) {
      sparks.splice(i, 1);
      continue;
    }
    s.vx *= 0.97;
    s.vy = s.vy * 0.97 + GRAVITY * step * 0.6;
    s.x += s.vx * step;
    s.y += s.vy * step;
    const fade = 1 - s.life / s.max;
    // Each spark is a short streak along its path, so a burst reads as rays, not dust.
    c.globalAlpha = fade * fade;
    c.strokeStyle = s.color;
    c.lineWidth = s.size;
    c.beginPath();
    c.moveTo(s.x - s.vx * 3, s.y - s.vy * 3);
    c.lineTo(s.x, s.y);
    c.stroke();
  }
  // The pop: a soft glow where a shell bursts, gone in a few frames.
  for (let i = pops.length - 1; i >= 0; i--) {
    const p = pops[i];
    p.life += step;
    if (p.life > 14) {
      pops.splice(i, 1);
      continue;
    }
    const r = (canvas.height * 0.05 + canvas.height * 0.05 * p.size) * (0.6 + p.life / 14);
    const g = c.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
    g.addColorStop(0, p.color);
    g.addColorStop(1, "rgba(0, 0, 0, 0)");
    c.globalAlpha = 0.5 * (1 - p.life / 14);
    c.fillStyle = g;
    c.beginPath();
    c.arc(p.x, p.y, r, 0, Math.PI * 2);
    c.fill();
  }
  c.restore();

  const sec = lastSongMs / 1000;
  drawCity(c, w, h, t, analysis ? intensityAt(sec) : 0.4);
  flare *= 0.92;
}

function showBanner() {
  if (!PageContainer) return;
  PageContainer.querySelector(".SL_HighHopesBanner")?.remove();
  const banner = PageContainer.ownerDocument.createElement("div");
  banner.className = "SL_HighHopesBanner";
  banner.setAttribute("role", "status");
  banner.innerHTML = `
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 3v4"/><path d="M12 17v4"/><path d="M3 12h4"/><path d="M17 12h4"/><path d="m5.6 5.6 2.8 2.8"/><path d="m15.6 15.6 2.8 2.8"/><path d="m5.6 18.4 2.8-2.8"/><path d="m15.6 8.4 2.8-2.8"/></svg>
    <span class="SL_HighHopesBanner_Title">High Hopes</span>`;
  PageContainer.appendChild(banner);
  setTimeout(() => banner.classList.add("Leaving"), 4200);
  setTimeout(() => banner.remove(), 5000);
}

function setActive(on: boolean) {
  if (on === active) return;
  active = on;
  PageContainer?.classList.toggle(PAGE_CLASS, on);
  if (on) {
    showBanner();
    const uri = SpotifyPlayer.GetUri() ?? "";
    if (uri && uri !== analysisUri) {
      analysisUri = uri;
      analysis = null;
      getAudioAnalysisForTrack(uri).then((data) => {
        if (analysisUri === uri) analysis = data;
      });
    }
  } else removeCanvas();
}

let lastPage: HTMLElement | null = null;

onAnimationFrame((timestamp) => {
  if (PageContainer !== lastPage) {
    lastPage = PageContainer ?? null;
    active = false;
    canvas = null;
    ctx = null;
    lastKey = "";
  }
  if (!PageContainer) return;
  const key = `${SpotifyPlayer.GetUri() ?? ""}|${$highHopesMode.get()}`;
  if (key !== lastKey) {
    lastKey = key;
    setActive($highHopesMode.get() && isHighHopes());
  }
  if (!active || PageContainer.ownerDocument.hidden) return;

  const t = timestamp / 1000;
  // Reduced motion: the city at night, still, with no fireworks.
  if (reducedMotion.matches) {
    if (!canvas) draw(0, 0);
    return;
  }
  if (t - lastDraw < FRAME_S) return;
  const step = Math.min(3, (t - lastDraw) * 60);
  lastDraw = t;

  const songMs = SpotifyPlayer.IsPlaying ? SpotifyPlayer.GetPosition() : lastSongMs;
  if (canvas && SpotifyPlayer.IsPlaying && lastSongMs >= 0) schedule(lastSongMs, songMs, canvas.width, canvas.height);
  // A seek throws away what was in the air rather than replaying it.
  if (Math.abs(songMs - lastSongMs) > 1500) rockets = [];
  lastSongMs = songMs;
  draw(t, step);
});

$highHopesMode.listen(() => {
  lastKey = "";
});
