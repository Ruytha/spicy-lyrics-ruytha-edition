import { atom, type WritableAtom } from "nanostores";
import { ProjectVersion } from "../../project/config.ts";

export const SETTINGS_KEY = "SL:settings";

function readSettingsBlob(): Record<string, any> {
  const raw = Spicetify.LocalStorage.get(SETTINGS_KEY);
  if (raw === null || raw === undefined) return {};
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

function saveSettingsBlob(obj: Record<string, any>) {
  Spicetify.LocalStorage.set(SETTINGS_KEY, JSON.stringify(obj));
}

function migrateSettingsKeys(blob: Record<string, any>): Record<string, any> {
  const renames: Record<string, string> = {
    "skip-spicy-font": "skipSpicyFont",
    show_npv_dynamic_bg: "showNpvDynamicBg",
    // Was an experiment; carry over the choice of anyone who toggled it.
    "experiment:duetLinePadding": "duetLinePadding",
    staticBackgroundBlur: "backgroundBlur",
  };
  let changed = false;
  for (const [oldKey, newKey] of Object.entries(renames)) {
    if (oldKey in blob) {
      blob[newKey] = blob[oldKey];
      delete blob[oldKey];
      changed = true;
    }
  }
  // The old "Static Background" select. Its "auto" did exactly what "artistHeader" did.
  if ("staticBackgroundMode" in blob) {
    const styles: Record<string, BackgroundStyle> = {
      off: "dynamic",
      auto: "artist",
      artistHeader: "artist",
      coverArt: "cover",
      color: "color",
    };
    blob.backgroundStyle ??= styles[blob.staticBackgroundMode] ?? "dynamic";
    delete blob.staticBackgroundMode;
    changed = true;
  }
  // Simple Lyrics Mode lost its "Animate" style; everyone gets the one that was the default.
  if ("simpleLyricsModeRenderingType" in blob) {
    delete blob.simpleLyricsModeRenderingType;
    changed = true;
  }
  // The old "Join Split Words" toggle joined only evenly sung words, which is "steady".
  if ("joinSplitWords" in blob) {
    blob.syllableMerge ??= blob.joinSplitWords ? "steady" : "off";
    delete blob.joinSplitWords;
    changed = true;
  }
  // The fork's old "Romanization Under the Lyrics" toggle is now the Romanization Display select.
  if ("romanizationBelow" in blob) {
    blob.romanizationDisplay ??= blob.romanizationBelow === false ? "replace" : "underLine";
    delete blob.romanizationBelow;
    changed = true;
  }
  if (migrateRendererStyle(blob)) changed = true;
  if (changed) saveSettingsBlob(blob);
  return blob;
}

// The old Simple Lyrics Mode toggle became the Bloom style. Its refreshed look
// was an experiment; Bloom is that look, so whoever had Simple Lyrics Mode on
// gets Bloom whatever the experiment was set to. Exported for the migration test.
export function migrateRendererStyle(blob: Record<string, any>): boolean {
  let changed = false;
  if ("simpleLyricsMode" in blob) {
    blob.rendererVisualStyle ??= blob.simpleLyricsMode === true ? "bloom" : "spring";
    delete blob.simpleLyricsMode;
    changed = true;
  }
  if ("experiment:refreshedSimpleLyrics" in blob) {
    delete blob["experiment:refreshedSimpleLyrics"];
    changed = true;
  }
  if ("rendererVisualStyle" in blob && !RENDERER_VISUAL_STYLES.includes(blob.rendererVisualStyle)) {
    delete blob.rendererVisualStyle;
    changed = true;
  }
  return changed;
}

// How the synced lyrics move. "spring" is the original renderer; "bloom" fills
// each line behind one soft edge, swells held words letter by letter, and
// follows the song with a staggered scroll.
export type RendererVisualStyle = "spring" | "bloom";
export const RENDERER_VISUAL_STYLES: readonly RendererVisualStyle[] = ["spring", "bloom"];
export const RENDERER_VISUAL_STYLE_LABELS: Record<RendererVisualStyle, string> = {
  spring: "Spring (Default)",
  bloom: "Bloom",
};

const _settings: Record<string, any> = migrateSettingsKeys(readSettingsBlob());

/**
 * Every persisted atom and its default, so the bug report can list what someone
 * changed and TTML Reviewer mode can put values back through the atoms. Writing the
 * blob instead wouldn't do: the atoms keep their values in memory and would save
 * theirs over it on their next change.
 */
export const PersistedSettings = new Map<
  string,
  {
    get: () => unknown;
    set: (value: any) => void;
    /** Whether the blob holds a value, as opposed to it never having been set. */
    isStored: () => boolean;
    /** Back to never having been set, so a later change of default still reaches it. */
    unset: () => void;
    defaultValue: unknown;
  }
>();

function registerPersisted<T>(key: string, store: WritableAtom<T>, defaultValue: T) {
  PersistedSettings.set(key, {
    get: () => store.get(),
    set: (value) => store.set(value),
    isStored: () => _settings[key] !== undefined,
    unset: () => {
      store.set(defaultValue);
      delete _settings[key];
      saveSettingsBlob(_settings);
    },
    defaultValue,
  });
}

/**
 * An atom backed by the settings blob. Exported so feature modules (e.g.
 * `experiments.ts`) can register their own persisted settings without having to
 * add a line here for every one.
 */
export function persistAtom<T>(key: string, defaultValue: T) {
  const store = atom<T>(_settings[key] !== undefined ? _settings[key] : defaultValue);
  store.listen((v) => {
    _settings[key] = v;
    saveSettingsBlob(_settings);
  });
  registerPersisted(key, store, defaultValue);
  return store;
}

/** Put one setting back to its default. False when no persisted setting has that key. */
export function ResetSetting(key: string): boolean {
  const entry = PersistedSettings.get(key);
  entry?.set(entry.defaultValue);
  return !!entry;
}

/** The saved settings as JSON, for a backup file. */
/** A copy of every saved setting (those changed from their default at some point), by key. */
export function GetSavedSettings(): Record<string, unknown> {
  return { ..._settings };
}

export function ExportSettings(): string {
  return JSON.stringify({ format: "spicy-lyrics-ruytha-settings", version: 1, settings: _settings }, null, 2);
}

/**
 * Replace the saved settings with a backup's. Settings are read once at startup, so the
 * caller reloads Spotify after. Throws on a file that isn't a settings backup.
 */
export function ImportSettings(json: string): void {
  const parsed = JSON.parse(json);
  const settings = parsed?.format === "spicy-lyrics-ruytha-settings" ? parsed.settings : null;
  if (!settings || typeof settings !== "object" || Array.isArray(settings)) {
    throw new Error("That file isn't a Ruytha Edition settings backup.");
  }
  saveSettingsBlob(settings);
}

// Setting atoms (persisted)
// "none" paints nothing, so a theme's own background (an image, say) shows through.
export type BackgroundStyle = "dynamic" | "amll" | "starry" | "artist" | "cover" | "color" | "none";
export const BACKGROUND_STYLES: readonly BackgroundStyle[] = ["dynamic", "amll", "starry", "artist", "cover", "color", "none"];
export const $backgroundStyle = persistAtom<BackgroundStyle>("backgroundStyle", "dynamic");
// AMLL style: flow speed multiplier, and whether it holds still once each cover is in.
export const $amllBgFlowSpeed = persistAtom<number>("amllBgFlowSpeed", 1);
export const $amllBgStaticMode = persistAtom<boolean>("amllBgStaticMode", false);
// The lyrics page background swells on each beat (from Spotify's audio analysis).
export const $backgroundBeatPulse = persistAtom<boolean>("backgroundBeatPulse", true);
export type BeatPulseStrength = "subtle" | "normal" | "strong" | "intense";
export const $beatPulseStrength = persistAtom<BeatPulseStrength>("beatPulseStrength", "normal");
// Blur radius (px) for the two image styles, "artist" and "cover".
export const $backgroundBlur = persistAtom<number>("backgroundBlur", 0);
// Who draws synced lyrics: "spicy" (the built-in renderer) or "amll" (the AMLL player).
// Unsynced lyrics always use the built-in one.
export const $lyricsRenderer = persistAtom<string>("lyricsRenderer", "spicy");
// The renderer TTML Reviewer Mode switches to: "review" for the Review renderer, anything
// else leaves the listener's own.
export const $reviewerRenderer = persistAtom<string>("reviewerRenderer", "keep");
// AMLL lyrics: the player's own effects, and where the playing line sits ("upper" is
// AMLL's default, a third of the way down; "center" is the middle).
export const $amllLyricsBlur = persistAtom<boolean>("amllLyricsBlur", true);
export const $amllLyricsSpring = persistAtom<boolean>("amllLyricsSpring", true);
export const $amllLyricsScale = persistAtom<boolean>("amllLyricsScale", true);
export const $amllLyricsPosition = persistAtom<"upper" | "center">("amllLyricsPosition", "upper");
export const $amllHidePassedLines = persistAtom<boolean>("amllHidePassedLines", false);
// For syncers: a readout of the playback time and the playing line's and word's timings.
export const $timingOverlay = persistAtom<boolean>("timingOverlay", false);
// Songs synced by Ruytha (the fork's maker) get shooting stars, a banner and a credit ring.
export const $ruythaSpotlight = persistAtom<boolean>("ruythaSpotlight", true);
// Songs by Tame Impala (or written by Kevin Parker) get the Currents line field and a
// red/cyan split on the playing lyric.
export const $tameImpalaMode = persistAtom<boolean>("tameImpalaMode", true);
// High Hopes by Panic! At The Disco gets a night skyline with searchlights and fireworks on the beat.
export const $highHopesMode = persistAtom<boolean>("highHopesMode", true);
// Background render controls, applied on top of whichever style is picked. Percentages:
// 100 is the style as designed. Bloom adds a glow on the bright parts (0 is off).
export const $bgBrightness = persistAtom<number>("bgBrightness", 100);
export const $bgSaturation = persistAtom<number>("bgSaturation", 100);
export const $bgContrast = persistAtom<number>("bgContrast", 100);
export const $bgBloom = persistAtom<number>("bgBloom", 0);
// Fraction of the screen's pixels the AMLL mesh renders at.
export type RenderQuality = "low" | "medium" | "high";
export const $bgRenderQuality = persistAtom<RenderQuality>("bgRenderQuality", "medium");
// Glow on sung words, as a percentage of the renderer's own (100 is unchanged).
export const $lyricGlow = persistAtom<number>("lyricGlow", 100);
// The cover: the song's Canvas plays inside it when it has one, it can pulse with the
// beat, melt into the background, or take the whole page with the lyrics hidden.
export const $animatedCovers = persistAtom<boolean>("animatedCovers", true);
// While an Apple Music animated cover plays, the page background is drawn from it.
export const $coverMotionBackground = persistAtom<boolean>("coverMotionBackground", true);
// With Canvas Stage on, an album with an Apple Music animated cover plays that instead of the Canvas.
// On by default, since the stage has shown animated covers over Canvases since they came to it.
export const $preferAnimatedCover = persistAtom<boolean>("preferAnimatedCover", true);
export const $coverBeatPulse = persistAtom<boolean>("coverBeatPulse", false);
export const $coverBlend = persistAtom<boolean>("coverBlend", false);
export const $coverOnlyMode = persistAtom<boolean>("coverOnlyMode", false);
// Edit Mode (EditMode.ts): the page punches, shakes and flashes in time with the song.
export const $editMode = persistAtom<boolean>("editMode", false);
// Edit Mode's options: how hard it moves, whether a drop flips the screen, whether the
// type turns in 3D, and whether a picture word's icon is looked up.
export type EditIntensity = "chill" | "normal" | "wild";
export const $editIntensity = persistAtom<EditIntensity>("editIntensity", "normal");
export const $editFlashes = persistAtom<boolean>("editFlashes", true);
export const $edit3D = persistAtom<boolean>("edit3D", true);
export const $editIcons = persistAtom<boolean>("editIcons", true);
// Plays a hand-made edit from ruytha.dev in place of the automatic one, when the song has one.
export const $editCustom = persistAtom<boolean>("editCustom", true);
// Piano Practice (PianoPractice.ts): songs with a piano part uploaded on ruytha.dev show it
// as falling notes over a keyboard in place of the lyrics.
export const $pianoPractice = persistAtom<boolean>("pianoPractice", false);
// Piano Practice's part played on a recorded piano over the song (PianoSound.ts).
export const $pianoSound = persistAtom<boolean>("pianoSound", false);
// Whether the playing song has a piano part, so the controls menu can offer it (not saved).
export const $pianoPartAvailable = atom<boolean>(false);
// Edit Mode's stage covers the whole lyrics page, so its background needn't draw (not saved).
export const $pageBackgroundCovered = atom<boolean>(false);
// A song with no lyrics shows the cover the way Cover Only does, instead of the notice.
export const $autoCoverOnly = persistAtom<boolean>("autoCoverOnly", true);
// A song with no lyrics gets a visualizer (Visualizer.ts): "off", "bars", "terrain", "sphere" or "tunnel".
export const $noLyricsVisualizer = persistAtom<string>("noLyricsVisualizer", "off");
// Cinema View and fullscreen lay the player out like Apple Music's Now Playing.
export const $appleMusicPlayer = persistAtom<boolean>("appleMusicPlayer", true);
// Only the line being sung is shown; everything else is hidden.
export const $singleLineMode = persistAtom<boolean>("singleLineMode", false);
// A lyric's translation, when its lyrics carry one, as a smaller line under it. Off until
// turned on with the Translation button by the lyrics, like Apple Music.
export const $translationsBelow = persistAtom<boolean>("translationsBelow", false);
// Lyrics text size as a percentage of what each view uses by default.
export const $lyricsSize = persistAtom<number>("lyricsSize", 100);
export const $rendererVisualStyle = persistAtom<RendererVisualStyle>("rendererVisualStyle", "spring");
export const isBloomRenderer = (): boolean => $rendererVisualStyle.get() === "bloom";
// Shown as "Fade Away Previous Lines"; the key keeps its old name.
export const $minimalLyricsMode = persistAtom<boolean>("minimalLyricsMode", false);
// Which words sung in syllables are shown as one word: none, all, those whose
// parts line up evenly, or those long enough to be drawn letter by letter.
export type SyllableMerge = "off" | "full" | "steady" | "held";
export const $syllableMerge = persistAtom<SyllableMerge>("syllableMerge", "off");
// A joined word drawn letter by letter times its letters by the syllables it
// was joined from, instead of spreading them evenly over the whole word.
export const $syllablePace = persistAtom<boolean>("syllablePace", false);
// With romanization on, whether it replaces the line's text or shows as a
// smaller row under each line.
export type RomanizationDisplay = "replace" | "underLine";
export const $romanizationDisplay = persistAtom<RomanizationDisplay>("romanizationDisplay", "underLine");
// Tinted box drawn behind a lyrics line while the pointer is over it.
export const $lineHoverBackground = persistAtom<boolean>("lineHoverBackground", true);
// Wide inset on the side a duet line leans away from, so the two voices read as
// separate columns. Off gives duet lines the same slight padding as every line.
export const $duetLinePadding = persistAtom<boolean>("duetLinePadding", true);
// When a song ends on a duet line sung from the right, the credits under it
// (writers, provider, community info) move to the right with it.
export const $creditsFollowLastLine = persistAtom<boolean>("creditsFollowLastLine", false);
// Credits held at the bottom of the lyrics instead of scrolling after the last line:
// the source and community line only, or the songwriters too.
export type PinnedCredits = "off" | "noWriters" | "full";
export const $pinnedCredits = persistAtom<PinnedCredits>("pinnedCredits", "off");
// Lyrics from the community TTML database (CommunityTTML.ts): "off", "fallback" when the
// server has none, or "prefer" over the server's line-synced and plain lyrics too.
export type CommunityLyrics = "off" | "fallback" | "prefer";
export const $communityLyrics = persistAtom<CommunityLyrics>("communityLyrics", "fallback");
// The search-based sources (SearchedLyrics.ts), asked after the community database, same choices.
export const $neteaseLyrics = persistAtom<CommunityLyrics>("neteaseLyrics", "fallback");
export const $qqLyrics = persistAtom<CommunityLyrics>("qqLyrics", "fallback");
export const $skipSpicyFont = persistAtom<boolean>("skipSpicyFont", false);
// The page's font. Starts from the old Use System Font switch so nobody's font changes.
export type LyricsFont = "spicy" | "system" | "sf" | "geist" | "inter" | "bricolage" | "poppins" | "custom" | "file";
export const $lyricsFont = persistAtom<LyricsFont>("lyricsFont", $skipSpicyFont.get() ? "system" : "spicy");
// Any Google Fonts family name, used when the font is "custom".
export const $customFontName = persistAtom<string>("customFontName", "");
// The name of the font file picked for "file" (the file itself is in IndexedDB), and a
// count that goes up with each new pick, so the page re-registers it.
export const $fontFileName = persistAtom<string>("fontFileName", "");
export const $fontFileVersion = atom<number>(0);
export const $showNpvDynamicBg = persistAtom<boolean>("showNpvDynamicBg", true);
// Never inject the lyrics card into the Now Playing sidebar at all.
export const $disableNpvLyrics = persistAtom<boolean>("disableNpvLyrics", false);
// Pull the whole NPV lyrics card out of the sidebar while the current track has
// no lyrics, instead of leaving it up showing the "no lyrics" notice.
export const $hideNpvLyricsWhenUnavailable = persistAtom<boolean>(
  "hideNpvLyricsWhenUnavailable",
  true
);
// Off: a song that simply has no lyrics (not found, local file, DJ, podcast...) shows
// only the song info instead of the notice. Errors still show theirs. The NPV card
// has its own switch above.
export const $showNoLyricsNotice = persistAtom<boolean>("showNoLyricsNotice", true);
// In Fullscreen and Cinema View, a song with no lyrics opens the queue in the lyrics column,
// and the next song with lyrics closes it again.
export const $showQueueWhenNoLyrics = persistAtom<boolean>("showQueueWhenNoLyrics", false);
// Hide Spotify's own lyrics button in the playback bar (ours is left alone).
export const $removeSpotifyLyricsButton = persistAtom<boolean>("removeSpotifyLyricsButton", false);
export const $lockedMediaBox =persistAtom<boolean>("lockedMediaBox", false);
// $popupLyricsAllowed: stored as actual boolean "popupLyricsAllowed" in the settings blob.
export const $popupLyricsAllowed = (() => {
  const initial: boolean =
    _settings["popupLyricsAllowed"] !== undefined ? _settings["popupLyricsAllowed"] : true;
  const store = atom<boolean>(initial);
  store.listen((v) => {
    _settings["popupLyricsAllowed"] = v;
    saveSettingsBlob(_settings);
  });
  registerPersisted("popupLyricsAllowed", store, true);
  return store;
})();
export const $viewControlsPosition = persistAtom<string>("viewControlsPosition", "Top");
export const $ttmlMakerMode = persistAtom<boolean>("ttmlMakerMode", true);
// Last upload mode picked in the Local DB upload screen: "persistent" | "temporary".
export const $ttmlUploadMode = persistAtom<string>("ttmlUploadMode", "persistent");
export const $developerMode = persistAtom<boolean>("developerMode", false);
export const $timelineOutsideMediaContent = persistAtom<boolean>(
  "timelineOutsideMediaContent",
  true
);
// The album's animated cover, played over the still one when it has one.
export const $motionArtwork = persistAtom<boolean>("motionArtwork", true);
// While the motion artwork plays on the NowBar cover, the dynamic background is drawn from it.
export const $motionArtworkBackground = persistAtom<boolean>("motionArtworkBackground", true);
// With Canvas Stage on, what plays when a song has both a Canvas and motion artwork.
export type MotionArtworkPriority = "motion" | "canvas";
export const $motionArtworkPriority = persistAtom<MotionArtworkPriority>("motionArtworkPriority", "motion");
// Motion artwork may fill the Canvas Stage (while Canvas Stage is on); off keeps it on the NowBar cover.
export const $motionArtworkOnStage = persistAtom<boolean>("motionArtworkOnStage", true);
// Volume band below the playback controls in Fullscreen / Cinema View / Popup Lyrics.
export const $showVolumeSlider = persistAtom<boolean>("showVolumeSlider", true);
// Unsynced lyrics scroll through at the song's pace: "basic" follows loudness, "advanced" the voice.
export type StaticAutoScroll = "off" | "basic" | "advanced";
export const $staticAutoScroll = persistAtom<StaticAutoScroll>("staticAutoScroll", "off");
// Where the song's release year sits in the NowBar's artists row.
export type ReleaseYearPosition = "off" | "left" | "right";
export const $releaseYearPosition = persistAtom<ReleaseYearPosition>("releaseYearPosition", "off");
// Playback timing offset in milliseconds (bipolar: negative = earlier, positive = later)
export const $playbackOffset = persistAtom<number>("playbackOffset", 0);
// Clicking a line seeks this much earlier, so Spotify's ~300ms fade-in on seek
// doesn't swallow the start of the line.
export const $seekFadeCompensation = persistAtom<boolean>("seekFadeCompensation", true);
// Start auto-scrolling to a line this many ms before it becomes active.
export const $scrollLeadEnabled = persistAtom<boolean>("scrollLeadEnabled", false);
export const $scrollLeadMs = persistAtom<number>("scrollLeadMs", 250);
// Spring-driven auto-scroll instead of the browser's native smooth scroll.
export const $smoothScrolling = persistAtom<boolean>("smoothScrolling", false);
// A button back to the line being sung while a hand scroll has left it out of view.
export const $showScrollToActive = persistAtom<boolean>("showScrollToActive", true);
// Frame rate cap for everything that redraws every frame (lyrics animation,
// animated background, smooth-scroll glide). On high refresh rate displays every
// extra frame is another repaint of the whole page, so this bounds the per-second
// work. Off by default, which draws on every display refresh as before; the
// slider value only applies once the cap is turned on.
export const $animationFpsCapEnabled = persistAtom<boolean>("animationFpsCapEnabled", false);
export const $animationFpsCap = persistAtom<number>("animationFpsCap", 60);

// Version atom — NOT persisted, set once at startup
export const $spicyLyricsVersion = atom<string>(
  (window as any)._spicy_lyrics_metadata?.LoadedVersion ?? ProjectVersion
);

// Runtime (ephemeral) atoms
export const $currentLyricsType = atom<string>("None");
export const $lyricsContainerExists = atom<boolean>(false);
export const $currentlyFetching = atom<boolean>(false);
export const $currentLyricsData = atom<string>("");
