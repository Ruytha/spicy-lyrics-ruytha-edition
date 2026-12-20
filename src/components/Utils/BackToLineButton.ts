import { IsReviewLyricsShowing, IsReviewScrolledAway, ReviewScrollBack } from "../../utils/Lyrics/Applyer/Review.ts";
import { onAnimationFrame } from "../../utils/AnimationFrameLoop.ts";
import {
  AmllScrollBack,
  IsAmllLyricsShowing,
  IsAmllScrolledAway,
} from "../../utils/Lyrics/Applyer/AMLL.ts";
import {
  IsUserScrolledAway,
  ScrollBackToActiveLine,
} from "../../utils/Scrolling/ScrollToActiveLine.ts";
import { $showScrollToActive } from "../../utils/stores.ts";
import { PageContainer } from "../Pages/PageView.ts";
import { Icons } from "../Styling/Icons.ts";
import Global from "../Global/Global.ts";
import { createTooltip } from "../../utils/tooltip.ts";

// One button per lyrics area, shown only while the reader has scrolled away from the
// playing line. Clicking it brings whichever renderer is drawing back to that line.
// Where the Lyrics / Queue switch is up (QueueView.ts), it takes the switch's scroll seat, which
// opens to fit it, drawn like the switch's other glyphs. Everywhere else (the NPV card) it floats
// at the lyrics column's edge.
let button: HTMLButtonElement | null = null;
let tooltip: { destroy?: () => void } | null = null;
// Scrolling down leaves the playing line above, so the arrow points up then.
let scrolledDown = true;
document.addEventListener("wheel", (e) => (scrolledDown = e.deltaY > 0), {
  capture: true,
  passive: true,
});

const LABEL = "Back to the current line";

function home(): { host: HTMLElement; seat: boolean } | null {
  const seat = PageContainer?.querySelector<HTMLElement>(".ContentBox > .ViewSwitch .ViewSwitchSeat_Scroll");
  if (seat) return { host: seat, seat: true };
  const host = PageContainer?.querySelector<HTMLElement>(".LyricsContainer");
  return host ? { host, seat: false } : null;
}

function dropButton() {
  tooltip?.destroy?.();
  tooltip = null;
  button?.closest<HTMLElement>(".ViewSwitch")?.classList.remove("HasScroll");
  button?.remove();
  button = null;
}

function ensureButton(): HTMLButtonElement | null {
  const place = home();
  if (!place) return null;
  if (button?.parentElement === place.host) return button;
  dropButton();

  button = place.host.ownerDocument.createElement("button");
  button.type = "button";
  button.setAttribute("aria-label", LABEL);
  button.setAttribute("aria-keyshortcuts", "L");
  if (place.seat) {
    button.className = "ViewSwitchScroll";
    button.innerHTML = ScrollIcon;
    tooltip = createTooltip(button, {
      ...(Spicetify as any).TippyProps,
      placement: "top",
      content: `${LABEL} (L)`,
    });
  } else {
    button.className = "SL_BackToLine";
    button.title = `${LABEL} (L)`;
    button.innerHTML = Icons.BackToLine;
  }
  button.addEventListener("click", (event) => {
    event.stopPropagation();
    scrollBack();
  });
  place.host.appendChild(button);
  return button;
}

// The switch's chevron, the same as its other seat buttons.
const ScrollIcon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>`;

function scrollBack() {
  if (IsAmllLyricsShowing()) AmllScrollBack();
  else if (IsReviewLyricsShowing()) ReviewScrollBack();
  else ScrollBackToActiveLine();
}

// L jumps back too, while the lyrics page is open and nothing is being typed into.
document.addEventListener("keydown", (e) => {
  if (e.key !== "l" && e.key !== "L") return;
  if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || !PageContainer?.isConnected) return;
  const target = e.target as HTMLElement | null;
  if (target?.closest("input, textarea, select, [contenteditable=''], [contenteditable='true']")) return;
  scrollBack();
});

onAnimationFrame(() => {
  if (!PageContainer) return;
  const away = $showScrollToActive.get() && (IsAmllLyricsShowing()
      ? IsAmllScrolledAway()
      : IsReviewLyricsShowing()
        ? IsReviewScrolledAway()
        : IsUserScrolledAway());
  // The switch is rebuilt with the view controls; the button follows it to its new seat.
  if (button && !button.isConnected) dropButton();
  const el = away ? ensureButton() : button;
  if (!el) return;
  const inSeat = el.classList.contains("ViewSwitchScroll");
  if (away) el.classList.toggle(inSeat ? "Above" : "Up", scrolledDown);
  el.classList.toggle("Visible", away);
  if (inSeat) {
    el.inert = !away;
    // The capsule opens its seat (and wakes: a wheel scroll doesn't move the pointer) while it's shown.
    el.closest<HTMLElement>(".ViewSwitch")?.classList.toggle("HasScroll", away);
  }
});

Global.Event.listen("view-switch:changed", () => {
  if (button && button.parentElement !== home()?.host) dropButton();
});
Global.Event.listen("page:destroy", dropButton);
