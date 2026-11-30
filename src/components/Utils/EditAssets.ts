// Edit Mode's image assets: an icon for a word of the line (a heart for "love", a moon
// for "night"), looked up in the Iconify icon library, and the song's cover for the gaps.
//
// Only the word itself is sent, and only icon sets under permissive licences are asked:
// Material Design Icons (Apache 2.0), Tabler and Phosphor (MIT). Filled icons are
// preferred: they read as shapes at the size the edit draws them. Answers are kept for
// the session, misses too, so a word is looked up once.

const API = "https://api.iconify.design";
const PREFIXES = "mdi,tabler,ph";
const TIMEOUT_MS = 4000;
const CACHE_LIMIT = 300;

/** Words drawn with a different icon than their own name finds. */
const SYNONYMS: Record<string, string> = {
  love: "heart",
  loved: "heart",
  lover: "heart",
  cry: "water drop",
  crying: "water drop",
  tears: "water drop",
  tear: "water drop",
  night: "moon",
  dark: "moon",
  sky: "cloud",
  kiss: "lips",
  call: "phone",
  dance: "music",
  song: "music",
  sing: "microphone",
  burn: "fire",
  burning: "fire",
  dream: "star",
  dreams: "star",
  die: "skull",
  dead: "skull",
  time: "clock",
  money: "cash",
  drive: "car",
  home: "home",
  world: "earth",
  computer: "monitor",
  eyes: "eye",
  rain: "weather rainy",
  cold: "snowflake",
  light: "lightbulb",
  gun: "pistol",
  charm: "clover",
  luck: "clover",
  broken: "heart broken",
  alone: "account",
  friend: "account group",
};

/** Words not worth a picture. */
const STOP = new Set(
  "the a an and or but if so to of in on at by for with from up out as is are was were be been am i im i'm you your yours me my mine we our us they them their he him his she her it its this that these those what when where why how who whom all any some no not do does did done have has had will would can could should just like oh yeah yes ooh ah na la hey baby got get go going gonna wanna want know think said say make made take one two there here then than too very really more most still ever never always again away back down over off into onto about".split(
    " "
  )
);

const cache = new Map<string, Promise<string | null>>();

/** The word of a line most worth drawing, or null. Known picture words first, then the longest. */
export function PickKeyword(words: string[]): string | null {
  const clean = words
    .map((w) => w.toLowerCase().replace(/[^\p{L}'-]/gu, ""))
    .filter((w) => w.length >= 3 && !STOP.has(w));
  const known = clean.find((w) => Object.hasOwn(SYNONYMS, w));
  if (known) return known;
  const longest = clean.reduce<string | null>((a, b) => (!a || b.length > a.length ? b : a), null);
  return longest && longest.length >= 4 ? longest : null;
}

async function search(term: string): Promise<string | null> {
  const url = `${API}/search?query=${encodeURIComponent(term)}&limit=32&prefixes=${PREFIXES}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) return null;
  const data = (await res.json()) as { icons?: string[] };
  const icons = Array.isArray(data.icons) ? data.icons : [];
  const filled =
    icons.find((n) => n.startsWith("mdi:") && !n.includes("outline") && !n.includes("off")) ??
    icons.find((n) => /-(filled|fill)$/.test(n)) ??
    icons[0];
  if (!filled || !/^[a-z0-9-]+:[a-z0-9-]+$/.test(filled)) return null;
  const [prefix, name] = filled.split(":");
  return `${API}/${prefix}/${name}.svg`;
}

/** The URL of an SVG icon for `word`, or null when nothing fits. Never throws. */
export function IconFor(word: string): Promise<string | null> {
  const key = word.toLowerCase();
  const cached = cache.get(key);
  if (cached) return cached;
  const term = SYNONYMS[key] ?? key;
  const request = search(term).catch(() => null);
  if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value!);
  cache.set(key, request);
  // A failed request (offline, timed out) may succeed later; a clean miss stays a miss.
  request.then((url) => url === null && navigator.onLine === false && cache.delete(key));
  return request;
}

/** The playing song's cover as an https URL, or null. */
export function CoverUrl(): string | null {
  const item = Spicetify.Player.data?.item as
    | { metadata?: Record<string, string>; album?: { images?: { url?: string }[] } }
    | undefined;
  const raw = item?.metadata?.image_xlarge_url ?? item?.album?.images?.[0]?.url ?? null;
  if (!raw) return null;
  if (raw.startsWith("spotify:image:")) return `https://i.scdn.co/image/${raw.slice("spotify:image:".length)}`;
  return raw.startsWith("https://") ? raw : null;
}

// ─── Cover colours ───────────────────────────────────────────────────────────

/** A colour set the stage can take: background, text, accent, and a boxed word's block and text. */
export interface CoverPalette {
  bg: string;
  fg: string;
  accent: string;
  box: string;
  boxText: string;
}

type RGB = [number, number, number];
const css = ([r, g, b]: RGB) => `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})`;
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const luminance = ([r, g, b]: RGB) => {
  const lin = (c: number) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
};
const BLACK: RGB = [17, 17, 17];
const WHITE: RGB = [247, 247, 247];

/**
 * Two colour sets from a cover's pixels (RGBA): its most vivid colour as the accent on a
 * deep shade of itself, and the same colour as the background, with black or white text,
 * whichever reads better on it. Null when the cover has no colour to speak of.
 */
export function PalettesFromPixels(pixels: ArrayLike<number>): [CoverPalette, CoverPalette] | null {
  const scored: { rgb: RGB; score: number }[] = [];
  for (let i = 0; i + 3 < pixels.length; i += 4) {
    if (pixels[i + 3] < 128) continue;
    const rgb: RGB = [pixels[i], pixels[i + 1], pixels[i + 2]];
    const max = Math.max(...rgb);
    const min = Math.min(...rgb);
    const value = max / 255;
    const saturation = max ? (max - min) / max : 0;
    scored.push({ rgb, score: saturation * value * (value > 0.3 ? 1 : 0.2) });
  }
  if (scored.length === 0) return null;
  scored.sort((a, b) => b.score - a.score);
  // The most vivid tenth, averaged, so one odd pixel can't decide.
  const top = scored.slice(0, Math.max(1, Math.floor(scored.length / 10)));
  if (top[0].score < 0.12) return null;
  const vivid = top.reduce<RGB>((sum, { rgb }) => [sum[0] + rgb[0], sum[1] + rgb[1], sum[2] + rgb[2]], [0, 0, 0]).map(
    (c) => c / top.length
  ) as RGB;

  const deep = mix(vivid, [0, 0, 0], 0.82);
  const lit = luminance(vivid) < 0.3 ? mix(vivid, [255, 255, 255], 0.35) : vivid;
  const dark: CoverPalette = { bg: css(deep), fg: css(WHITE), accent: css(lit), box: css(WHITE), boxText: css(deep) };

  const darkText = luminance(vivid) > 0.4;
  const text = darkText ? BLACK : WHITE;
  const accent = darkText ? mix(vivid, [0, 0, 0], 0.6) : mix(vivid, [255, 255, 255], 0.7);
  const bright: CoverPalette = { bg: css(vivid), fg: css(text), accent: css(accent), box: css(text), boxText: css(vivid) };
  return [dark, bright];
}

const paletteCache = new Map<string, Promise<[CoverPalette, CoverPalette] | null>>();

/** The colour sets for a cover image, read from a small copy of it. Null when it can't be read. Never throws. */
export function CoverPalettes(url: string): Promise<[CoverPalette, CoverPalette] | null> {
  const cached = paletteCache.get(url);
  if (cached) return cached;
  const request = (async () => {
    const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) return null;
    const bitmap = await createImageBitmap(await res.blob(), { resizeWidth: 24, resizeHeight: 24 });
    const canvas = new OffscreenCanvas(24, 24);
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.drawImage(bitmap, 0, 0);
    return PalettesFromPixels(context.getImageData(0, 0, 24, 24).data);
  })().catch(() => null);
  if (paletteCache.size >= 40) paletteCache.delete(paletteCache.keys().next().value!);
  paletteCache.set(url, request);
  return request;
}
