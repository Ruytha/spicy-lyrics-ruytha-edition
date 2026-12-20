import Global from "../../components/Global/Global.ts";
import { PageContainer } from "../../components/Pages/PageView.ts";
import { createTooltip } from "../tooltip.ts";

// While Spotify's DJ plays, Spotify puts a button at the end of its playback bar that asks the DJ
// for different picks. The Lyrics / Queue switch (QueueView.ts) opens a seat for the same button,
// drawn like the switch's other glyphs, and pressing it presses Spotify's, so the DJ does exactly
// what it does there. Spotify's classes change between versions; its button is found by its icon instead.

const DJ_ICON = "M7.813 14.497";
const LABEL = "Get some different DJ picks";

function SpotifyDJButton(): HTMLButtonElement | null {
  const bar = document.querySelector(".main-nowPlayingBar-right");
  if (!bar) return null;
  for (const button of bar.querySelectorAll<HTMLButtonElement>("button")) {
    if (button.querySelector("path")?.getAttribute("d")?.startsWith(DJ_ICON)) return button;
  }
  return null;
}

let button: HTMLButtonElement | null = null;
let tooltip: { destroy?: () => void } | null = null;
let shownIcon = "";

function Drop() {
  tooltip?.destroy?.();
  tooltip = null;
  button?.remove();
  button = null;
  shownIcon = "";
}

function Build(doc: Document): HTMLButtonElement {
  const el = doc.createElement("button");
  el.type = "button";
  el.className = "ViewSwitchDJ";
  el.setAttribute("aria-label", LABEL);
  el.addEventListener("click", (event) => {
    event.stopPropagation();
    SpotifyDJButton()?.click();
  });
  tooltip = createTooltip(el, {
    ...(Spicetify as any).TippyProps,
    placement: "top",
    content: LABEL,
  });
  return el;
}

function SyncDJ() {
  WatchBar();
  const viewSwitch = PageContainer?.querySelector<HTMLElement>(".ContentBox > .ViewSwitch") ?? null;
  const seat = viewSwitch?.querySelector<HTMLElement>(".ViewSwitchSeat_DJ") ?? null;
  const spotify = seat ? SpotifyDJButton() : null;
  viewSwitch?.classList.toggle("HasDJ", !!spotify);
  if (!seat || !spotify) {
    // Left in the seat while it closes, so it doesn't vanish before the capsule shrinks.
    if (!seat) Drop();
    return;
  }
  if (!button || button.parentElement !== seat) {
    Drop();
    button = Build(seat.ownerDocument);
    seat.replaceChildren(button);
  }
  const icon = spotify.querySelector("svg");
  if (icon && icon.innerHTML !== shownIcon) {
    shownIcon = icon.innerHTML;
    const copy = icon.cloneNode(true) as SVGElement;
    // Spotify's sizing and green; the switch's colour takes over (QueueView.css).
    copy.removeAttribute("style");
    copy.removeAttribute("class");
    button.replaceChildren(copy);
  }
}

// Spotify's button comes and goes with the DJ.
let barObserver: MutationObserver | null = null;
let watchedBar: Element | null = null;

function WatchBar() {
  const bar = document.querySelector(".main-nowPlayingBar-right");
  if (!bar || bar === watchedBar) return;
  barObserver?.disconnect();
  watchedBar = bar;
  barObserver = new MutationObserver(SyncDJ);
  barObserver.observe(bar, { childList: true, subtree: true, attributes: true, attributeFilter: ["style"] });
}

Global.Event.listen("view-switch:changed", SyncDJ);
Global.Event.listen("page:destroy", Drop);
