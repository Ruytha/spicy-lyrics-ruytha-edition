// Looks up the hand-made edit for a song on ruytha.dev (made in its Edit Studio), once per
// song and again after a while, so a new upload shows up without restarting Spotify.
import { type CustomEdit, ValidateEdit } from "./CustomEditPlayer.ts";

const EDITS_URL = "https://ruytha.dev/api/edits/";
/** How long an answer (an edit, or none) is kept before asking again. */
const RECHECK_MS = 5 * 60_000;
/** After a failed lookup, wait this long before trying again. */
const RETRY_MS = 60_000;
const TIMEOUT_MS = 8000;

type Entry = { edit: CustomEdit | null; at: number; ttl: number };
const cache = new Map<string, Entry>();
const pending = new Set<string>();

async function lookup(trackId: string) {
  pending.add(trackId);
  let entry: Entry = { edit: cache.get(trackId)?.edit ?? null, at: Date.now(), ttl: RETRY_MS };
  try {
    const res = await fetch(EDITS_URL + trackId, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (res.status === 404) entry = { edit: null, at: Date.now(), ttl: RECHECK_MS };
    else if (res.ok) {
      const edit = ValidateEdit(await res.json());
      entry = { edit: edit && edit.clips.length + edit.effects.length + edit.backgrounds.length ? edit : null, at: Date.now(), ttl: RECHECK_MS };
    }
  } catch {
    // Offline or the site is down: keep what was there and try again later.
  } finally {
    cache.set(trackId, entry);
    pending.delete(trackId);
  }
}

/**
 * The song's custom edit, if it has one and it has been fetched. Asks the site the first time
 * (and when the answer is old), so it may answer null now and the edit a moment later.
 */
export function CustomEditFor(trackId: string | null | undefined): CustomEdit | null {
  if (!trackId || !/^[A-Za-z0-9]{22}$/.test(trackId)) return null;
  const entry = cache.get(trackId);
  if ((!entry || Date.now() - entry.at > entry.ttl) && !pending.has(trackId)) lookup(trackId);
  return entry?.edit ?? null;
}
