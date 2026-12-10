import "../../css/LineCopy.css";
import { toast } from "sonner";
import { CopyText } from "../../utils/BugReport.ts";
import Global from "../Global/Global.ts";
import { PageContainer } from "../Pages/PageView.ts";

// Right-clicking a lyric line opens a small menu with "Copy line", which puts the line's
// text on the clipboard. Works with both lyric renderers. Only the sung text is copied:
// romanization and translation rows, and the background vocals under a lead line, stay out.

const MENU_CLASS = "SL_LineMenu";

const COPY_GLYPH = `<svg class="SL_LineMenuGlyph" xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="8.5" y="8.5" width="12" height="12" rx="2.75"/><path d="M15.5 8.5V6.25A2.75 2.75 0 0 0 12.75 3.5h-6.5A2.75 2.75 0 0 0 3.5 6.25v6.5a2.75 2.75 0 0 0 2.75 2.75H8.5"/></svg>`;

// Rows that sit inside a line but aren't its sung text.
const NOT_TEXT = ".SL_RomanLine, .SL_RomanSynced, .SL_TranslationLine, .bg-line";

/** The text of the lyric line under `target`, or null when it isn't on one. */
function lineTextAt(target: Element): string | null {
  // The AMLL renderer: the clicked line's main row (a background line is its own line).
  const amll = target.closest<HTMLElement>(
    '.amll-lyric-player [class*="lyricLine"]:not([class*="Wrapper"]):not([class*="bottomLine"])'
  );
  const source =
    amll?.querySelector<HTMLElement>('[class*="lyricMainLine"]') ??
    target.closest<HTMLElement>(".LyricsContent .line:not(.musical-line)");
  if (!source) return null;

  const copy = source.cloneNode(true) as HTMLElement;
  for (const el of copy.querySelectorAll(NOT_TEXT)) el.remove();
  for (const br of copy.querySelectorAll("br")) br.replaceWith(" ");
  const text = (copy.textContent ?? "").replace(/[​-‍﻿]/g, "").replace(/\s+/g, " ").trim();
  return text || null;
}

let closeMenu: (() => void) | null = null;

function openMenu(event: MouseEvent, text: string, from: Element) {
  closeMenu?.();
  const page = from.closest<HTMLElement>("#SpicyLyricsPage");
  if (!page) return;
  const doc = page.ownerDocument;
  const win = doc.defaultView ?? window;

  const menu = doc.createElement("div");
  menu.className = MENU_CLASS;
  menu.setAttribute("role", "menu");
  menu.setAttribute("aria-label", "Lyric line");
  const item = doc.createElement("button");
  item.type = "button";
  item.setAttribute("role", "menuitem");
  item.innerHTML = `${COPY_GLYPH}<span>Copy line</span>`;
  menu.appendChild(item);
  // On the document itself: inside the page, the lyrics' own layers draw over it.
  doc.body.appendChild(menu);

  // At the pointer, kept on screen. The origin is measured first in case an ancestor is
  // the containing block for fixed elements.
  const margin = 8;
  menu.style.left = "0px";
  menu.style.top = "0px";
  const origin = menu.getBoundingClientRect();
  const { width, height } = origin;
  const left = Math.max(margin, Math.min(event.clientX, win.innerWidth - width - margin));
  const below = event.clientY + height + margin <= win.innerHeight;
  const top = Math.max(margin, below ? event.clientY : event.clientY - height);
  menu.style.left = `${left - origin.left}px`;
  menu.style.top = `${top - origin.top}px`;
  menu.style.transformOrigin = below ? "top left" : "bottom left";
  requestAnimationFrame(() => menu.classList.add("Open"));

  const ac = new AbortController();
  const close = () => {
    ac.abort();
    closeMenu = null;
    menu.remove();
  };
  closeMenu = close;

  item.addEventListener(
    "click",
    async () => {
      close();
      const ok = await CopyText(text, from);
      if (ok) toast.success("Line copied", { description: text.length > 80 ? `${text.slice(0, 79)}…` : text });
      else toast.error("Couldn't copy the line");
    },
    { signal: ac.signal }
  );
  const outside = (e: Event) => {
    if (!menu.contains(e.target as Node)) close();
  };
  doc.addEventListener("pointerdown", outside, { capture: true, signal: ac.signal });
  doc.addEventListener("wheel", close, { capture: true, passive: true, signal: ac.signal });
  doc.addEventListener(
    "keydown",
    (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        close();
      }
    },
    { capture: true, signal: ac.signal }
  );
  win.addEventListener("blur", close, { signal: ac.signal });
  win.addEventListener("resize", close, { signal: ac.signal });
  item.focus({ preventScroll: true });
}

function onContextMenu(event: MouseEvent) {
  const target = event.target as Element | null;
  if (!target?.closest?.(".LyricsContainer")) return;
  // Edit Mode and other tools draw over the lines with menus of their own.
  if (target.closest("input, textarea, [contenteditable='true']")) return;
  const text = lineTextAt(target);
  if (!text) return;
  event.preventDefault();
  event.stopPropagation();
  openMenu(event, text, target);
}

let listening: HTMLElement | null = null;

Global.Event.listen("page:open", () => {
  const page = PageContainer;
  if (!page || listening === page) return;
  listening?.removeEventListener("contextmenu", onContextMenu, true);
  page.addEventListener("contextmenu", onContextMenu, true);
  listening = page;
});

Global.Event.listen("page:destroy", () => {
  closeMenu?.();
  listening?.removeEventListener("contextmenu", onContextMenu, true);
  listening = null;
});
