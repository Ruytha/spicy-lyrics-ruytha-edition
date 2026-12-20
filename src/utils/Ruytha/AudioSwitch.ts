import Global from "../../components/Global/Global.ts";
import { PageContainer } from "../../components/Pages/PageView.ts";
import { createTooltip } from "../tooltip.ts";

// A song can play as its music video. Spotify's own switch back to the audio sits in its Now
// Playing sidebar, which Cinema View and fullscreen hide, so a song switched to its video there
// had no way back. While the playing song is its video, the Lyrics / Queue switch (QueueView.ts)
// opens a seat for a button that switches it back. It sends the player the same signal
// Spotify's switch sends, so the change is exactly Spotify's.

const SWITCH_TO_AUDIO = "switch-to-audio";
const LABEL = "Switch to audio";
// A pair of beamed notes, filled on the 16-unit grid like Spotify's glyphs.
const ICON = `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 2.6 13.5 1v9.4a2.25 2.25 0 1 1-1.5-2.12V4.05L7.5 5v6.9a2.25 2.25 0 1 1-1.5-2.12z"/></svg>`;

type PlayerState = { signals?: string[] } | null | undefined;

function playerApi(): any {
  return (Spicetify?.Platform as any)?.PlayerAPI;
}

/** The playing song is its music video, and the player can switch it to the audio. */
export function CanSwitchToAudio(): boolean {
  const state = playerApi()?.getState?.() as PlayerState;
  return !!state?.signals?.includes(SWITCH_TO_AUDIO);
}

/** Switches the playing song from its music video to the audio, as Spotify's own switch does. */
export function SwitchToAudio(): void {
  if (!CanSwitchToAudio()) return;
  try {
    playerApi()?.sendSignal?.(SWITCH_TO_AUDIO);
  } catch (err) {
    console.warn("[Spicy Lyrics] (Audio switch) Couldn't switch to audio", err);
  }
}

let button: HTMLButtonElement | null = null;
let tooltip: { destroy?: () => void } | null = null;

function Drop() {
  tooltip?.destroy?.();
  tooltip = null;
  button?.remove();
  button = null;
}

function Build(doc: Document): HTMLButtonElement {
  const el = doc.createElement("button");
  el.type = "button";
  el.className = "ViewSwitchAudio";
  el.setAttribute("aria-label", LABEL);
  el.innerHTML = ICON;
  el.addEventListener("click", (event) => {
    event.stopPropagation();
    SwitchToAudio();
  });
  tooltip = createTooltip(el, {
    ...(Spicetify as any).TippyProps,
    placement: "top",
    content: LABEL,
  });
  return el;
}

function SyncAudioSwitch() {
  const viewSwitch = PageContainer?.querySelector<HTMLElement>(".ContentBox > .ViewSwitch") ?? null;
  const seat = viewSwitch?.querySelector<HTMLElement>(".ViewSwitchSeat_Audio") ?? null;
  const show = !!seat && CanSwitchToAudio();
  viewSwitch?.classList.toggle("HasAudioSwitch", show);
  if (!seat) {
    Drop();
    return;
  }
  // Left in the seat while it closes, so it doesn't vanish before the capsule shrinks.
  if (show && (!button || button.parentElement !== seat)) {
    Drop();
    button = Build(seat.ownerDocument);
    seat.replaceChildren(button);
  }
}

// The player's signals change with the song and with each switch.
let listening = false;
function Listen() {
  if (listening) return;
  const events = playerApi()?.getEvents?.();
  if (!events?.addListener) {
    setTimeout(Listen, 1000);
    return;
  }
  listening = true;
  events.addListener("update", SyncAudioSwitch);
}
Listen();

Global.Event.listen("view-switch:changed", SyncAudioSwitch);
Global.Event.listen("page:destroy", Drop);
