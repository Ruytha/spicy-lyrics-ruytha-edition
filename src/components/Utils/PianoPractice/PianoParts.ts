// Looks up the piano part for a song on ruytha.dev (uploaded from a MIDI file on its Piano
// Practice page), once per song and again after a while, so a new upload shows up without
// restarting Spotify. Only the song's Spotify id is sent.

const PARTS_URL = "https://ruytha.dev/api/midi/";
/** How long a part is kept before asking again. */
const RECHECK_MS = 5 * 60_000;
/** How long "no part" is kept: short, so a fresh upload shows up within about a minute. */
const MISSING_RECHECK_MS = 60_000;
/** After a failed lookup, wait this long before trying again. */
const RETRY_MS = 60_000;
const TIMEOUT_MS = 8000;
const MAX_PARTS = 16;
/** A file with both hands in one part is split here: middle C and up is the right hand. */
const SPLIT_AT = 60;

/** A note: start and length in seconds (offset already applied), MIDI pitch, velocity 1–127, part index. */
export type PianoNote = { start: number; end: number; pitch: number; velocity: number; part: number };

export type PianoPart = {
  trackId: string;
  parts: string[];
  /** Sorted by start. */
  notes: PianoNote[];
  /** The longest note, so a lookup can start this far back and still find every note still sounding. */
  longest: number;
  lowest: number;
  highest: number;
};

type Entry = { part: PianoPart | null; at: number; ttl: number };
const cache = new Map<string, Entry>();
const pending = new Set<string>();
const listeners = new Set<(trackId: string) => void>();

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** The stored part, checked again here: the site is trusted, but a bad upload mustn't break the page. */
export function ValidatePianoPart(body: unknown, trackId: string): PianoPart | null {
  if (!body || typeof body !== "object") return null;
  const raw = body as { v?: unknown; parts?: unknown; notes?: unknown; offsetMs?: unknown };
  if (raw.v !== 1 || !Array.isArray(raw.parts) || !Array.isArray(raw.notes)) return null;
  const parts = raw.parts
    .slice(0, MAX_PARTS)
    .map((p, i) => String((p as { name?: unknown })?.name ?? `Part ${i + 1}`).slice(0, 60));
  if (!parts.length) return null;
  const offset = isNum(raw.offsetMs) ? raw.offsetMs / 1000 : 0;
  const notes: PianoNote[] = [];
  let longest = 0;
  let lowest = 127;
  let highest = 0;
  for (const n of raw.notes) {
    if (!Array.isArray(n) || n.length < 5) continue;
    const [t, d, p, v, part] = n;
    if (!isNum(t) || !isNum(d) || !isNum(p) || !isNum(v) || !isNum(part)) continue;
    if (d <= 0 || p < 0 || p > 127 || part < 0 || part >= parts.length) continue;
    const start = t + offset;
    const length = Math.min(d, 60);
    notes.push({ start, end: start + length, pitch: Math.round(p), velocity: Math.max(1, Math.min(127, v)), part: Math.round(part) });
    longest = Math.max(longest, length);
    lowest = Math.min(lowest, Math.round(p));
    highest = Math.max(highest, Math.round(p));
  }
  if (!notes.length) return null;
  if (parts.length === 1) {
    for (const n of notes) n.part = n.pitch >= SPLIT_AT ? 0 : 1;
    parts.splice(0, 1, "Right hand", "Left hand");
  }
  notes.sort((a, b) => a.start - b.start || a.pitch - b.pitch);
  return { trackId, parts, notes, longest, lowest, highest };
}

async function lookup(trackId: string) {
  pending.add(trackId);
  const before = cache.get(trackId)?.part ?? null;
  let entry: Entry = { part: before, at: Date.now(), ttl: RETRY_MS };
  try {
    const res = await fetch(PARTS_URL + trackId, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (res.status === 404) entry = { part: null, at: Date.now(), ttl: MISSING_RECHECK_MS };
    else if (res.ok) entry = { part: ValidatePianoPart(await res.json(), trackId), at: Date.now(), ttl: RECHECK_MS };
  } catch {
    // Offline or the site is down: keep what was there and try again later.
  } finally {
    cache.set(trackId, entry);
    pending.delete(trackId);
  }
  if (entry.part !== before) listeners.forEach((fn) => fn(trackId));
}

/**
 * The song's piano part, if it has one and it has been fetched. Asks the site the first time
 * (and when the answer is old), so it may answer null now and the part a moment later;
 * `OnPianoPartChange` hears when it arrives.
 */
export function PianoPartFor(trackId: string | null | undefined): PianoPart | null {
  if (!trackId || !/^[A-Za-z0-9]{22}$/.test(trackId)) return null;
  const entry = cache.get(trackId);
  if ((!entry || Date.now() - entry.at > entry.ttl) && !pending.has(trackId)) lookup(trackId);
  return entry?.part ?? null;
}

export function OnPianoPartChange(fn: (trackId: string) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Index of the first note that may still be sounding at `time` (starts within `longest` before it). */
export function FirstNoteFrom(part: PianoPart, time: number): number {
  const from = time - part.longest;
  let lo = 0;
  let hi = part.notes.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (part.notes[mid].start < from) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
