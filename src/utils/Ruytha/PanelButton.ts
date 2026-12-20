import Global from "../../components/Global/Global.ts";
import { PageContainer } from "../../components/Pages/PageView.ts";
import Fullscreen from "../../components/Utils/Fullscreen.ts";
import { IsPIP } from "../../components/Utils/PopupLyrics.ts";
import { createTooltip } from "../tooltip.ts";

// Cinema View and fullscreen cover Spotify's Now Playing panel (the song's credits, the artist,
// what plays next). While either is open, the Lyrics / Queue switch (QueueView.ts) gets a button
// at its outer end that closes the view and opens that panel beside the lyrics page.

const LABEL = "Show the Now Playing panel";
const ICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M15 4v16"/></svg>`;

// Spotify's markup changes between versions and its labels are translated, so the panel is
// found by what it holds: open, the sidebar shows the Now Playing view with the song's cover.
function PanelIsOpen(): boolean {
  const panel = document.querySelector<HTMLElement>(
    ".Root__right-sidebar aside:has([data-testid='NPV_Panel_OpenDiv'], .main-nowPlayingView-coverArtContainer)"
  );
  return !!panel && panel.getBoundingClientRect().width > 0;
}

// Closed, Spotify keeps a "show" button in the sidebar's peek strip; the cover in the playback
// bar opens it too.
function OpenPanel() {
  if (PanelIsOpen()) return;
  const toggle =
    document.querySelector<HTMLElement>(".Root__right-sidebar-peek button") ??
    document.querySelector<HTMLElement>('[data-testid="control-button-npv"], [data-testid="cover-art-button"]');
  toggle?.click();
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
  el.className = "ViewSwitchPanel";
  el.setAttribute("aria-label", LABEL);
  el.innerHTML = ICON;
  el.addEventListener("click", async (event) => {
    event.stopPropagation();
    if (Fullscreen.IsOpen) await Fullscreen.Close();
    // The page has to be back in the window before Spotify will show the panel next to it.
    requestAnimationFrame(OpenPanel);
  });
  tooltip = createTooltip(el, {
    ...(Spicetify as any).TippyProps,
    placement: "top",
    content: LABEL,
  });
  return el;
}

function SyncPanelButton() {
  const viewSwitch = PageContainer?.querySelector<HTMLElement>(".ContentBox > .ViewSwitch") ?? null;
  const seat = viewSwitch?.querySelector<HTMLElement>(".ViewSwitchSeat_Panel") ?? null;
  const wanted = !!seat && Fullscreen.IsOpen && !IsPIP;
  viewSwitch?.classList.toggle("HasPanel", wanted);
  if (!seat) {
    Drop();
    return;
  }
  if (!button || button.parentElement !== seat) {
    Drop();
    button = Build(seat.ownerDocument);
    seat.replaceChildren(button);
  }
  button.inert = !wanted;
}

Global.Event.listen("view-switch:changed", SyncPanelButton);
Global.Event.listen("fullscreen:open", SyncPanelButton);
Global.Event.listen("fullscreen:exit", SyncPanelButton);
Global.Event.listen("page:destroy", Drop);
