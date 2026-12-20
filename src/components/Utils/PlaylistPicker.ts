import "../../css/PlaylistPicker.css";
import { toast } from "sonner";
import Global from "../Global/Global.ts";
import { SpotifyPlayer } from "../Global/SpotifyPlayer.ts";

// Holding the heart in Cinema View (or right-clicking it) opens a list of Liked Songs and the
// user's playlists, each ticked when the song is in it. A tap adds the song or takes it out.
// A short press stays a plain like.

const PICKER_CLASS = "SL_PlaylistPicker";
const HOLD_MS = 450;
/** A drag this far before the hold fires is a drag, not a hold. */
const HOLD_SLOP = 8;
/** Playlists read at once when checking which ones hold the song. */
const READ_CONCURRENCY = 4;

const CHECK = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>`;
const HEART = `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 20.6 4.4 13a4.9 4.9 0 0 1 0-6.9 4.9 4.9 0 0 1 6.9 0l.7.7.7-.7a4.9 4.9 0 0 1 6.9 6.9z"/></svg>`;
const NOTE = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18V6l11-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/></svg>`;

type Playlist = { uri: string; name: string; image: string | null };

/** Spotify's image URIs as fetchable URLs: a single cover, or the four-cover mosaic. */
function imageUrl(images: { url?: string; label?: string }[] | undefined): string | null {
  const pick = images?.find((i) => i.label === "small") ?? images?.[0];
  const url = pick?.url;
  if (!url) return null;
  if (url.startsWith("https://")) return url;
  if (url.startsWith("spotify:image:")) return `https://i.scdn.co/image/${url.slice(14)}`;
  if (url.startsWith("spotify:mosaic:"))
    return `https://mosaic.scdn.co/300/${url.slice(15).split(":").join("")}`;
  return null;
}

/** The playlists the user can add to, folders flattened, in their library's order. */
async function editablePlaylists(): Promise<Playlist[]> {
  const root = await Spicetify.Platform.RootlistAPI.getContents();
  const out: Playlist[] = [];
  const walk = (items: any[]) => {
    for (const item of items ?? []) {
      if (item.type === "folder") walk(item.items);
      else if (item.type === "playlist" && item.canAdd)
        out.push({ uri: item.uri, name: item.name, image: imageUrl(item.images) });
    }
  };
  walk(root?.items);
  return out;
}

/** The song's entries in a playlist (a song can be in one more than once). */
async function entriesOf(playlistUri: string, trackUri: string): Promise<{ uri: string; uid: string }[]> {
  const contents = await Spicetify.Platform.PlaylistAPI.getContents(playlistUri);
  return (contents?.items ?? [])
    .filter((item: any) => item.uri === trackUri)
    .map((item: any) => ({ uri: item.uri, uid: item.uid }));
}

let closePicker: (() => void) | null = null;

function openPicker(heart: HTMLElement) {
  closePicker?.();
  const trackUri = SpotifyPlayer.GetUri();
  if (!trackUri?.startsWith("spotify:track:")) return;
  const doc = heart.ownerDocument;
  const win = doc.defaultView ?? window;

  const picker = doc.createElement("div");
  picker.className = PICKER_CLASS;
  picker.setAttribute("role", "dialog");
  picker.setAttribute("aria-label", "Save to playlists");
  picker.innerHTML = `<div class="SL_PickerTitle">Save to</div><div class="SL_PickerList" role="list"></div>`;
  const list = picker.querySelector<HTMLElement>(".SL_PickerList")!;
  // On the document itself, like the line menu: inside the page its layers draw over it.
  doc.body.appendChild(picker);

  const ac = new AbortController();
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    ac.abort();
    closePicker = null;
    picker.classList.remove("Open");
    picker.classList.add("Closing");
    setTimeout(() => picker.remove(), 160);
  };
  closePicker = close;

  const row = (name: string, art: string, on: boolean | null) => {
    const el = doc.createElement("button");
    el.type = "button";
    el.className = "SL_PickerRow";
    el.setAttribute("role", "checkbox");
    el.innerHTML = `<span class="SL_PickerArt">${art}</span><span class="SL_PickerName"></span><span class="SL_PickerCheck">${CHECK}</span>`;
    el.querySelector(".SL_PickerName")!.textContent = name;
    setState(el, on);
    list.appendChild(el);
    return el;
  };
  const setState = (el: HTMLButtonElement, on: boolean | null) => {
    el.classList.toggle("Loading", on === null);
    el.setAttribute("aria-checked", on ? "true" : "false");
    el.disabled = on === null;
  };

  // Liked Songs first, as in Spotify's own list.
  const liked = row("Liked Songs", `<span class="SL_PickerLiked">${HEART}</span>`, !!SpotifyPlayer.IsLiked());
  liked.addEventListener(
    "click",
    async () => {
      const was = liked.getAttribute("aria-checked") === "true";
      setState(liked, !was);
      try {
        await SpotifyPlayer.ToggleLike();
      } catch {
        setState(liked, was);
        toast.error("Couldn't update Liked Songs");
      }
    },
    { signal: ac.signal }
  );

  place(picker, heart, win);
  requestAnimationFrame(() => picker.classList.add("Open"));

  (async () => {
    let playlists: Playlist[];
    try {
      playlists = await editablePlaylists();
    } catch {
      playlists = [];
    }
    if (closed) return;
    if (!playlists.length) {
      const empty = doc.createElement("div");
      empty.className = "SL_PickerEmpty";
      empty.textContent = "No playlists you can add to";
      list.appendChild(empty);
    }
    const rows = playlists.map((playlist) => {
      const art = playlist.image
        ? `<img alt="" draggable="false" src="${playlist.image.replace(/"/g, "&quot;")}">`
        : NOTE;
      const el = row(playlist.name, art, null);
      let entries: { uri: string; uid: string }[] = [];
      el.addEventListener(
        "click",
        async () => {
          const was = entries.length > 0;
          setState(el, null);
          try {
            if (was) {
              await Spicetify.Platform.PlaylistAPI.remove(playlist.uri, entries);
              entries = [];
            } else {
              await Spicetify.Platform.PlaylistAPI.add(playlist.uri, [trackUri], { after: "end" });
              entries = await entriesOf(playlist.uri, trackUri);
            }
            if (closed) return;
            setState(el, entries.length > 0);
            toast.success(was ? `Removed from ${playlist.name}` : `Added to ${playlist.name}`);
          } catch {
            if (closed) return;
            setState(el, was);
            toast.error(`Couldn't update ${playlist.name}`);
          }
        },
        { signal: ac.signal }
      );
      return { playlist, el, set: (found: typeof entries) => (entries = found) };
    });
    place(picker, heart, win);

    // Which playlists hold the song: read a few at a time, each row ticking as it's known.
    let next = 0;
    const worker = async () => {
      while (!closed && next < rows.length) {
        const r = rows[next++];
        try {
          const found = await entriesOf(r.playlist.uri, trackUri);
          if (closed) return;
          r.set(found);
          setState(r.el, found.length > 0);
        } catch {
          if (closed) return;
          setState(r.el, false);
        }
      }
    };
    await Promise.all(Array.from({ length: READ_CONCURRENCY }, worker));
  })();

  const outside = (e: Event) => {
    if (!picker.contains(e.target as Node)) close();
  };
  doc.addEventListener("pointerdown", outside, { capture: true, signal: ac.signal });
  doc.addEventListener(
    "keydown",
    (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        close();
      }
    },
    { capture: true, signal: ac.signal }
  );
  win.addEventListener("blur", close, { signal: ac.signal });
  win.addEventListener("resize", close, { signal: ac.signal });
  liked.focus({ preventScroll: true });
}

/** Above the heart, centred on it, kept on screen; below it when there's no room above. */
function place(picker: HTMLElement, heart: HTMLElement, win: Window) {
  const margin = 12;
  picker.style.left = "0px";
  picker.style.top = "0px";
  const origin = picker.getBoundingClientRect();
  const anchor = heart.getBoundingClientRect();
  const { width, height } = origin;
  const left = Math.max(
    margin,
    Math.min(anchor.left + anchor.width / 2 - width / 2, win.innerWidth - width - margin)
  );
  const above = anchor.top - height - margin >= margin;
  const top = above ? anchor.top - height - margin : Math.min(anchor.bottom + margin, win.innerHeight - height - margin);
  picker.style.left = `${left - origin.left}px`;
  picker.style.top = `${top - origin.top}px`;
  const originX = Math.max(0, Math.min(width, anchor.left + anchor.width / 2 - left));
  picker.style.transformOrigin = `${originX}px ${above ? "100%" : "0%"}`;
}

/** True while the picker is open, so the controls under it don't fade (PlayerDeck.ts). */
export function IsPlaylistPickerOpen(): boolean {
  return closePicker !== null;
}

/**
 * Lets a hold, or a right-click, on the heart open the picker. Returns a cleanup. The click that
 * ends a hold is swallowed so it doesn't also toggle the like.
 */
export function AttachPlaylistHold(heart: HTMLElement): () => void {
  const ac = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let start: { x: number; y: number } | null = null;
  let held = false;
  const cancel = () => {
    clearTimeout(timer);
    timer = undefined;
    start = null;
  };
  heart.addEventListener(
    "pointerdown",
    (e) => {
      if (e.button !== 0) return;
      held = false;
      start = { x: e.clientX, y: e.clientY };
      timer = setTimeout(() => {
        held = true;
        cancel();
        heart.classList.add("SL_HeartHeld");
        setTimeout(() => heart.classList.remove("SL_HeartHeld"), 200);
        openPicker(heart);
      }, HOLD_MS);
    },
    { signal: ac.signal }
  );
  heart.addEventListener(
    "pointermove",
    (e) => {
      if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > HOLD_SLOP) cancel();
    },
    { signal: ac.signal }
  );
  for (const type of ["pointerup", "pointercancel", "pointerleave"]) {
    heart.addEventListener(type, cancel, { signal: ac.signal });
  }
  // Capture runs before the heart's own click handler on the same element.
  heart.addEventListener(
    "click",
    (e) => {
      if (!held) return;
      held = false;
      e.stopImmediatePropagation();
      e.preventDefault();
    },
    { capture: true, signal: ac.signal }
  );
  heart.addEventListener(
    "contextmenu",
    (e) => {
      e.preventDefault();
      e.stopPropagation();
      openPicker(heart);
    },
    { signal: ac.signal }
  );
  return () => {
    cancel();
    ac.abort();
  };
}

Global.Event.listen("page:destroy", () => closePicker?.());
Global.Event.listen("playback:songchange", () => closePicker?.());
