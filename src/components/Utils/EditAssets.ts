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
