# Changelog

Changes in **Spicy Lyrics: Ruytha Edition**, newest first. Everything not listed here
works the same as upstream [Spicy Lyrics](https://github.com/Spikerko/spicy-lyrics).

Installed copies update on their own the next time Spotify starts, and the first start
after an update shows what's new.

## 2026-12-10: Piano Practice

### Added

- **Back to the Now Playing panel from Cinema View.** In Cinema View and fullscreen, the corner
  switch has a panel button at its outer end. It closes the view and opens Spotify's Now Playing
  panel (credits, the artist, what plays next) beside the lyrics page.

- **Hover motion in the corner switch.** Pointing at an icon in the Lyrics / Queue switch plays a
  short move of its own: the lyrics bubble chatters, the queue lines step along, the arrow nudges
  toward the current line, the DJ mark turns, the audio note hops and the romanization toggle pops.
  None of it plays with reduced motion on.

- **High Hopes fireworks.** High Hopes by Panic! At The Disco gets a city skyline at night behind
  the lyrics, with searchlights sweeping up and fireworks in time with the song: a few in the verses,
  more through the build, a burst on every beat of the choruses and none in the quiet bridge. The
  playing lyric glows gold. Turn it off in Settings > Background > High Hopes Fireworks.

- **Save to playlists from the heart.** In Cinema View, hold the heart (or right-click it) to open
  Liked Songs and your playlists, ticked where the song already is. Tap one to add or remove the song.
  A quick tap still just likes it.
- **DJ button in Cinema View.** While Spotify's DJ plays, a DJ button joins the Lyrics / Queue
  switch in the corner. Press it to get different DJ picks, like Spotify's own button in the playback bar.
- **Animated covers in Spotify itself.** When an album has an Apple Music animated cover, it now
  plays on that album's page header and on the Now Playing sidebar's cover. Turn it off in Settings >
  Experiments > Animated Covers in Spotify.
- **Piano Practice.** Songs with a piano part uploaded on ruytha.dev get a Piano Practice
  row in the controls menu. It swaps the lyrics for notes falling onto a keyboard, in time
  with the song; each key lights up in its hand's colour (blue for the right, pink for the
  left) while its note plays. It stays on from song to song, and songs without a part keep
  their lyrics.
- **Both hands from one track.** A piano part with both hands in one track is split at
  middle C, so the left hand still shows in its own colour.
- **Piano Sound.** With Piano Practice on, a Piano Sound row in the controls menu plays the
  part on a recorded grand piano over the song, each note as it reaches the keyboard. The
  piano is the Salamander Grand Piano by Alexander Holm (CC BY 3.0).
- **New uploads show up sooner.** A song without a part is checked again after a minute,
  not five.
- **Copy a lyric line.** Right-click a line and choose Copy line to put its text on the
  clipboard. Only the sung words are copied, not the romanization or translation under them.

### Changed

- **Lighter on your PC.** The moving background no longer redraws on every screen refresh: it runs at
  up to 60 frames a second on the lyrics page, 30 in the Now Playing sidebar, and 15 while paused. A
  paused Spotify uses far less of the graphics card. Song changes still fade at full speed.

### Fixed

- **Settings no longer flashes an empty box.** Opening or closing Settings, and the other Spicy Lyrics
  windows, could flash an empty dark box over the lyrics, most visibly with some Spicetify themes.
  The whole window now fades in and out as one piece.
- **Back to the current line, in the corner switch.** The arrow that takes you back to the line being
  sung used to float on its own beside the Lyrics / Queue switch. It now opens a seat in the switch,
  drawn like its other buttons. The NPV card, which has no switch, keeps the floating arrow.

- **A way back from music videos.** A song switched to its music video showed no lyrics, and in
  Cinema View and fullscreen Spotify's switch back to the audio is hidden. While a song plays as its
  video, a note button now joins the Lyrics / Queue switch in the corner, and the "Music video lyrics
  aren't supported yet" notice has a Switch to audio button. Either one switches it back.

- **Smaller window buttons in Cinema View.** The minimise, maximise and close buttons shrink
  while Cinema View is open, so they no longer sit on a dark box over the page. They shrink
  away with the controls when the mouse rests, and grow back when it moves.

- **Quicker close.** Leaving Cinema View or fullscreen now fades out in a quarter of a second
  instead of sliding down off the screen.

- **Centred at rest in Cinema View.** When the controls fade, the cover and title glide down to
  the middle of the screen instead of sitting high, and glide back when you move the mouse.
- **Prefer the Animated Cover works with Canvas Stage.** Turning it off now brings back each
  song's Spotify Canvas on the stage; the animated cover then fills the stage only for songs without
  a Canvas. It's on by default, which keeps the stage as it was.
- **Fullscreen controls fit the screen.** The controls under the cover are smaller and closer
  together, and padding meant for the cover-only layout no longer pushes them down, so the volume
  slider is back on screen and the cover sits centred.
- **The cover stays put when fullscreen toggles.** In Cinema View the cover, title and controls
  sat low with the volume slider against the bottom edge, then jumped up on entering fullscreen. They
  now keep the same centred spot in both.
- **Animated covers load sooner.** The next song's animated cover is prepared while the
  current one plays, so it's usually ready the moment the song changes. Only the shape
  that's shown is converted, so opening the lyrics page no longer converts two versions at
  once, and only the last few covers are kept in memory.
- **The cover no longer jumps in Cinema View and fullscreen.** When the mouse rested, the
  player under the cover folded away and the cover slid down to recentre, then slid back up
  at the next mouse move. The player now fades out in place, so the cover and title stay
  still.

## 2026-12-08: Canvas Stage plays animated covers only

### Changed

- **Canvas Stage shows only animated covers.** The stage now plays only an album's animated
  cover (its tall version). Songs whose album has none keep the cover and your background
  instead of their Spotify Canvas. Turn off Settings → Experiments → Moving Cover on the
  Stage to bring Spotify Canvases back.
- **A cover that times out is tried again.** The first play of an album converts its cover,
  which can take a while; a song change a minute later tries again instead of giving up for
  the session.

### Removed

- **Cover Bleed.** The flat-colour background taken from the cover's edge is gone.

## 2026-12-06: Cover Bleed and moving covers on the stage

### Added

- **Moving covers on the stage.** When a song's album has an animated cover, the cover's
  tall version fills the Now Bar side of the screen in place of the Spotify Canvas, with the
  title and artist at the bottom. Songs without one keep their Canvas. Needs Canvas Stage on.
  Turn it off in Settings → Experiments → Moving Cover on the Stage to go back to the Canvas.

- **Cover Bleed.** When a cover's outer edge is one flat colour, that colour fills the
  cover's side of the lyrics page so the cover blends into it, and a darker shade of it sits
  behind the lyrics. Covers whose edges aren't one colour, and animated covers, keep your
  background. Turn it off in Settings → Experiments → Cover Bleed.

## 2026-12-06: Christmas theme on every song

### Added

- **Christmas theme on every song.** A new toggle in Settings → Winter treats every song
  as a winter song, so the snow and the frosted lyrics show whatever is playing.

## 2026-12-02: Edit Mode, expanded, and custom edits

### Added

- **Custom edits.** Some songs now have a hand-made edit, and Edit Mode plays it in place
  of the automatic one: animated text, effects, backgrounds and camera moves timed to the
  song. New edits show up within a few minutes, without restarting Spotify. Turn them off
  in Settings → Lyrics → Edit Mode → Custom Edits; turning off the flash on drops also
  drops an edit's flashes.
- **Edit Mode options.** A menu on Edit Mode's player bar (and Settings → Lyrics →
  Edit Mode) sets the intensity (Chill, Normal or Wild) and turns the flash on drops, the
  3D and the icon lookups on or off. Press E to toggle Edit Mode on the lyrics page.
- **Cuts between lines.** Each new line comes in with a wipe, a whip pan, a glitch or a
  zoom-through.
- **Colours from the cover.** Two colour sets taken from the song's cover join the
  rotation, so every song looks a little different.
- **Ad-libs.** Background vocals pop in round the edges on their own timing.
- **Romanization and translations.** With Romanization on, each word shows its
  romanization under it; with translations on, the line's translation shows at the bottom.
  Japanese, Chinese and Korean lines are sized to fit.
- **More gap scenes.** The song's Canvas video and the artist's photo can fill the gaps.
- **Record a clip.** The menu records up to 30 seconds of the window as a video file
  (no sound). Spotify asks which window to share each time.

### Changed

- The background behind Edit Mode stops while it's covered, which saves GPU.

### Fixed

- Snow now falls over the AMLL background too, not only Dynamic.
- Japanese, Chinese and Korean lines are sized properly in Edit Mode, and lines keep clear
  of the screen's edges.
- The Canvas and artist scenes no longer show their edges when the camera turns.

## 2026-11-29: Edit Mode

### Added

- **Edit Mode.** A new button in the lyrics page controls turns the page into a
  typography edit that follows the song. Esc or the button turns it off, and with reduced
  motion on, nothing moves or flashes.
- **Words as they're sung.** Each word comes in on its own timing, stacking into the line
  or filling the screen one word at a time: boxed, tilted, spelled out, shouted, echoed or
  glowing. The colours change with each part of the song.
- **On the beat.** The frame punches in on the beat, shakes on the first beat of each bar
  and flips its colours on a drop.
- **In 3D.** Each line has its own camera angle, which swings on the bars, words fly or
  flip in, and some lines are extruded.
- **Shapes and icons.** Big shapes sit behind the words, and a picture word (heart, moon,
  fire...) gets an icon from the Iconify library. Only that word is sent to look it up.
- **Gaps.** When nobody's singing, one of seven scenes made from the song's title and
  cover fills the screen (scrolling bands, a spinning record, giant letters, columns, an
  orbit, a 3D cube or a tunnel), with dots counting down to the next line.
- **Player bar.** Previous, play/pause, next and seek show when you move the mouse.

## 2026-11-29

Brought up to Spicy Lyrics 6.6.0.

### Added

- **Terms of Service and Privacy Policy.** The first time it starts, Spicy Lyrics asks
  you to approve its terms and confirm you've read its privacy policy, which cover the
  Spicy Lyrics service this fork uses for lyrics. Both can be read again under
  Settings → About → Legal.
- **Load Stats.** A small line under the credits says how fast the lyrics loaded and which
  server answered; click it for the details. It can be turned off under
  Settings → Experiments.
- **Winter.** A seasonal Settings tab with snow and frost on the lyrics page. It stays
  hidden until the Spicy Lyrics service switches it on.

### Changed

- Lyrics requests can run a quick check of the client first, when the Spicy Lyrics
  server asks for one.

### Fixed

- **Lyrics losing sync** when Spotify stops reporting the playback position for a moment.
- **The cover stuttering** as it slides to the middle for a song without lyrics.
- **Keyboard navigation in notices**, which skipped parts of the dialog and could land on
  disabled buttons.

## 2026-11-28

### Changed

- **The background reacts more to the music.** It gets brighter and more colourful
  through loud parts and dims through quiet ones, and its flow speeds up and slows down
  further between them, reacting to a drop in about half a second. The beat pulse hits
  harder on the first beat of each bar and also kicks on sharp hits between the beats.
  The AMLL background now follows the song too: its colour and flow speed rise and fall
  with the energy, and its flow surges on each beat. Pulse Strength has a new **Intense**
  level. To bring back the steadier reaction, turn
  off **Energy-Reactive Background** under Settings → Experiments.

## 2026-11-26

### Added

- **More lyrics sources.** Songs the Spicy Lyrics server has no lyrics for can now get
  them from three more places, asked in this order:
  - **AMLL TTML DB**, a public database of hand-synced, word-by-word TTML files, matched by
    Spotify id or by ISRC, so other releases of the same recording find them too.
  - **NetEase Cloud Music**, word-synced for many songs and line-synced for most others.
  - **QQ Music**, line-synced.

  NetEase and QQ Music are searched for the song, and a result is only used when its
  title, artist and length match, so a different song or version with the same name is
  turned down rather than shown. The credits name the source. Each has its own row under
  Settings → Lyrics → Sources: **When Missing** (the default) or **Off**, and for the
  first two also **Over Line Sync**, which uses their word-synced lyrics in place of the
  server's line-synced and plain ones.

## 2026-11-25

### Added

- **Visualizer for songs without lyrics.** Pick one under Settings → Cover, and a song
  with no lyrics gets something that moves with it: **Bars** along the bottom of the page,
  a **Terrain** of ridges stretching away in 3D, a **Sphere** of points turning round the
  cover, or a **Tunnel** of rings flying out from behind it. They follow Spotify's analysis
  of the song (how loud it is, the notes playing and the beat). Local files get a slow
  wave instead. Off by default.

### Fixed

- **TTML Reviewer Mode keeps your font.** Turning it on no longer swaps a custom lyrics
  font back to the default, and turning it off no longer changes the font either.
- **Middle-click scrolling works with the Review renderer.**
- **Pinned credits line up with AMLL and Review lyrics.** With either renderer, pinned
  credits sat small in the page's bottom-left corner instead of under the lyrics.
- **Peeking at the lyrics from Settings clears the whole window.** With some Spicetify
  themes, holding the peek button left a dark, blurred panel over the lyrics.

## 2026-11-22

### Added

- **Review renderer.** A third Lyrics Renderer next to Spicy and AMLL, made for checking
  a sync. Each word fills evenly from its start time to its end time and pops up as it
  starts, so both ends of its timing are easy to see. Nothing blurs or springs, every line
  stays readable, and long gaps show as dots that fill across the gap. Click a word to jump
  to it. Pick it under Settings → Lyrics, or set Settings → TTML Reviewer → Reviewing
  Renderer to Review so TTML Reviewer Mode switches to it.

## 2026-11-15

### Added

- **Flag Lyrics.** Turn it on under Settings → TTML Reviewer, then select words on the
  lyrics page to flag them: a type (timing, spelling, wrong words, line break, syllable
  split) and a note. Flagged words stay underlined, a click reopens the flag, and the bar
  under the lyrics steps between flags and copies the whole review as Markdown. Flags are
  kept per song. It works with Spicy's own renderer.
- **Review in TextFlag.** Settings → TTML Reviewer opens the playing song's lyrics in
  TextFlag, where you can flag lines with timing or wording problems and export your notes
  as Markdown. It uses the TTML file itself when you loaded or saved one. Nothing is
  uploaded: the lyrics go straight from Spotify to the tool.

### Fixed

- **An old version starting after an update.** When GitHub's limit on lookups was
  reached, Spotify could start a copy of Spicy Lyrics up to a week old and show an update
  notice. Reinstall the loader (`spicy-lyrics-ruytha.mjs`) and run `spicetify apply` to
  get the fix.

## 2026-11-15

Brought up to Spicy Lyrics 6.5.10.

### Added

- **The queue in Cinema View and fullscreen.** A switch in the corner of the lyrics flips
  between the lyrics and what plays next. A setting can open it on its own for a song with
  no lyrics.
- **Up Next.** In the last 30 seconds of a song, fullscreen and Cinema View show the next
  song in the queue under the lyrics. It can be turned off under Settings → Experiments.
- **Lyrics Size.** A new setting makes the lyrics text bigger or smaller in every view.
- **Pinned Credits.** The songwriter and lyrics source lines can stay at the bottom of the
  lyrics while they scroll.
- **A lyrics offset for each song.** A song that's always early or late keeps its own
  offset, on top of the general one.
- **The release year in the NowBar**, before or after the artists. It's off until you pick
  a side under Settings → Interface.
- **Unsynced lyrics scroll through the song** at the pace it plays, instead of standing
  still.
- **A portrait fullscreen layout.** Compact fullscreen in a window taller than it is wide
  gives the lyrics nearly the full width.
- **TTML Reviewer mode** under Settings, which puts your settings aside so a sync can be
  judged on its own, and puts them all back when you turn it off.
- **Player Below the Cover**, an experiment that's off by default, puts the player under
  the cover in Cinema View.

### Changed

- **Better romanization.** Every script is romanized a line at a time. Japanese romaji
  is spelled the way lyric sites write it (kyou, wa, wo), Korean letters land on the
  syllable that sings them, and Chinese gets its pinyin per character. The old Japanese
  spelling is one switch away under Settings → Experiments (Romaji as Written).
- **Romanization under each line now lights up syllable by syllable**, and turning it on
  or off slides the rows in and out without reloading the lyrics. The Romanization
  setting picks between that and replacing the line; your old choice is kept.
- **Join Split Words has more choices**: all words, only evenly sung ones, or only held
  ones, plus Keep Syllable Pace for joined words drawn letter by letter. Anyone who had
  it on gets the evenly sung choice, which is what it did before.
- **Simple Lyrics Mode is now the Bloom style** under Renderer Visual Style. If you had
  Simple Lyrics Mode on, you get Bloom.
- **Long titles scroll more smoothly**, back and forth at a reading pace, and only when
  they don't fit.
- The back-to-the-line button follows the new Scroll to Active Button setting, so it can
  be turned off.

### Fixed

- Upstream fixes for TTML files with no-break spaces or words without an end time,
  interlude dots on words sung past their line, Greek lyrics caching, and the Canvas
  loading twice when skipping songs quickly.

Your Ruytha Edition features stay as they are. The Animated Covers you already have keep
the cover square, so Spicy Lyrics' own animated artwork waits while they're on, and the
dock and controls menu keep their look.

## 2026-11-13

### Fixed

- **Saved lyrics load again after another Spicy Lyrics build has run.** Another build can
  upgrade the local lyrics database that every build shares, and this one then couldn't
  open it at all, so saved TTMLs and the Lyrics Manager stopped working. It now opens
  the database at whatever version it's at, and lets go when another build needs to
  upgrade it. Running two Spicy Lyrics builds at once is still not supported.

## 2026-11-12

### Changed

- **Download the loader again for a steadier start.** Replace your installed
  [`spicy-lyrics-ruytha.mjs`](https://github.com/Ruytha/spicy-lyrics-ruytha-edition/raw/main/builds/spicy-lyrics-ruytha.mjs)
  with the new one and run `spicetify apply`, once. Spicetify sometimes fails partway
  through starting up, which left Spicy Lyrics missing until Spotify was restarted; the
  new loader notices, reloads Spotify's page once to recover, and shows a notice if that
  didn't help. It also stops waiting on GitHub after 4 seconds and retries a failed
  download. Everything else keeps updating on its own as before.
- **Smoother playback.** The title and artist scroll now only runs when a title is too
  long to fit. It used to run all the time, and was most of the page's styling work
  during playback.
- **A smaller download.** Language detection for romanization uses a lighter library, so
  the extension is about a quarter smaller (519 KB compressed, from 674 KB). It also
  recognises Bulgarian lyrics, which it used to mistake for another language.
- **A tighter Apple Music player.** The fullscreen player is smaller and its rows sit
  closer together. The title lines up with the cover, the times are easier to read, the
  heart has a firmer outline, and shuffle and repeat turn white when they're on.
- **Lyrics Liftoff is on by default.** It stays on for anyone who never changed it, and
  can be turned off under Settings → Experiments.

### Fixed

- **A loaded TTML survives a renderer switch.** Switching between Spicy's and AMLL's
  renderer used to drop a temporary TTML and fetch the song's own lyrics.
- **Toggles keep their pill shape** under themes that change the switch's corner radius.
- **No more remote config warning on every start.** Settings the server sends for other
  clients are now expected rather than reported as problems.

## 2026-11-07

### Added

- **Lyrics Liftoff.** A silly experiment, off by default, under Settings → Experiments.
  Each word shrinks to nothing as it's sung, flips upside down and flies off the top of
  the screen. Interlude dots climb away one by one and drop back, and the list overshoots
  as an interlude ends. Line-synced lyrics work too, split into words. It only applies
  to Spicy's renderer, not AMLL's.

## 2026-11-05

### Added

- **Translations under the lyrics.** When the lyrics come with a translation, a new
  **Translation** button by the lyrics shows it as a smaller line under each lyric, like
  Apple Music, on both renderers. It's off until you turn it on, and the button only
  appears for lyrics that have one. Many songs' lyrics from Spicy Lyrics already do.
  TTML files can carry them inline (`x-translation`) or, now also, in the head the way
  Apple Music's do (`<translations>`). A background vocal's translation that only
  repeats the line's isn't shown twice. Also under Settings → Lyrics → **Translations
  Under the Lyrics**.

### Changed

- **Romaji with word gaps.** The romanization line for Japanese lyrics used to run each
  line together ("aikawarazudappishiterumainichi"). It now has gaps between the words
  ("aikawarazu dappi shi teru mainichi") and still lights up syllable by syllable. This
  also works for lyrics already cached.

### Fixed

- **"Made by" window.** spicylyrics.org retired the profile embed, so clicking a TTML
  maker showed an "Embeds have been retired" page. The window is now just their card:
  picture, name and an **Open profile** button that opens the full profile in your
  browser. The site doesn't allow its pages to be shown inside other apps, so a
  browser view in Spotify isn't possible.

## 2026-11-04

### Added

- **Several background lines on AMLL.** When a lyric has more than one background vocal
  (TTML with several `x-bg` spans in one line), the AMLL renderer used to run them
  together on one row. Each now gets a row of its own under the lyric, and so does its
  romanization. The Spicy renderer already showed them as separate lines.

## 2026-11-03

### Changed

- **Romanization under the lyrics.** With romanization on, the lyrics now stay in their
  own script and the romanization shows as a smaller line under each one, like Apple
  Music, on both the Spicy and AMLL renderers. Lines that are already in Latin letters
  don't get a copy. Settings → Lyrics → **Romanization Under the Lyrics** turns it off
  for the old behaviour, where the romanization replaces the lyrics.

- **The romanization line is synced.** It lights up from left to right in time with the
  lyrics, using the same timing: syllable by syllable for word-synced (TTML) lyrics, and
  across the whole line for line-synced ones. On AMLL it's brighter on the line being
  sung, so the lit part stands out.

## 2026-10-30

### Added

- **Apple Music Player.** In Cinema View and fullscreen the player is laid out like Apple
  Music's Now Playing: the title and artist on the left with the heart across from them, a
  thin timeline with the times under its ends, large skip and play buttons, and the volume
  between a quiet and a loud speaker. It's on by default; Settings → Appearance →
  **Apple Music Player** turns it off for the centred controls with a round play button.

- **Cover Only for songs without lyrics.** When a song has no lyrics, the page shows its
  cover large in the middle, the way Cover Only does, instead of a notice. The lyrics come
  back with the next song that has them. Turn it off under Settings → Cover → **Cover Only
  for Songs Without Lyrics**.

### Changed

- **New player controls in Cinema View and fullscreen.** The controls used to sit on top of
  the cover: a big heart in the middle, the buttons along its bottom edge and the volume
  down its side. They now sit under the cover like a music player: the title, the
  timeline, shuffle, skip and repeat around a solid play button, then the heart beside a
  flat volume slider. The cover stays clear. When the mouse rests, the timeline and
  controls fold away and the cover grows back, leaving just the cover and the title;
  moving the mouse brings them back. Compact mode, the popup and Canvas Stage keep their
  own layouts.

### Fixed

- **Keeping your background behind animated covers.** Settings → Cover → **Background
  Follows the Cover** could only be switched off with Moving Artwork set to Apple Music
  Cover, yet animated covers also take over the background with Spotify Canvas and
  Prefer the Animated Cover on (the Apple Music Look). The switch now works whenever
  Moving Artwork is on; turn it off to keep AMLL, Kawarp or any other background.

## 2026-10-29, second update

### Changed

- **Profile card.** Clicking **Made by** or **Uploaded by** opens a window that starts with
  a card for that person: their picture, name and role, and **Open profile**, which opens
  their full profile on spicylyrics.org in your browser. spicylyrics.org is retiring the
  embedded profile page; while it lasts it shows under the card, and once it's gone the
  card stays.

### Fixed

- With themes that paint every popup solid (GlassHome, for one), holding the eye button in
  Settings turned the window into a grey box instead of showing the lyrics. Spicy Lyrics'
  windows and the controls menu now keep their own look under those themes.

## 2026-10-29

### Added

- **Tame Impala mode.** Songs by Tame Impala, featuring them, or written by Kevin Parker
  get the look of the Currents cover: thin violet-to-orange lines flow across the
  background and bend around a slowly drifting sphere, rippling harder on each beat. The
  playing lyric splits into magenta and cyan like a psychedelic print, and a banner says
  so when the song starts. Turn it off under Settings → Background → **Tame Impala Mode**.

### Changed

- **Smoother scrolling with AMLL.** The mouse wheel used to move AMLL's lyrics a whole
  notch at once and let them spring after it, so they trailed the wheel and wobbled to a
  stop. Now they glide straight to where the wheel puts them, following it closely.
- **A light spring on the interface.** Settings and other windows, the lyrics page
  controls and their menu, the cover sliding in and swapping sides, the back-to-the-line
  button and the arrival banners now settle with a slight spring. With Windows'
  reduce-motion setting on they keep the plain ease.

### Fixed

- **Lyrics stay in time after Cover Only.** Turning Cover Only off could leave the lyrics
  out of sync, with the playing line in the wrong place or highlighting at the wrong
  moment. They're drawn afresh when they come back, with either renderer.
- Skipping from a Tame Impala song to another song could leave Tame Impala mode on for
  the new one. It now turns off unless the new song is theirs too.

## 2026-10-28

### Fixed

- **Apple Music Look keeps your Spotify Canvas.** It used to switch Canvas off. Now albums
  with an Apple Music animated cover play that, and every other song keeps its Canvas. If
  the look already turned your Canvas off, set Settings → Cover → Moving Artwork back to
  **Spotify Canvas**.
- Settings → Experiments said Canvas Stage only works with the Dynamic background. It
  works with every background except None, and the note now says so.

## 2026-10-27, second update

### Added

- **Load a TTML file in one click.** With TTML Maker Mode on, the lyrics page controls have
  **Load TTML File**: pick a .ttml and it shows on the playing song right away, without
  saving it to the Local Lyrics DB. Dropping a .ttml on the lyrics or pasting one with
  Ctrl+V does the same.
- **Temporary lyrics are marked.** While a TTML loaded just for now is showing, a badge in
  the lyrics' top corner says so, and its **Revert** button brings the song's own lyrics
  back. Otherwise they come back the next time the song plays.
- **Crashes in Copy Debug Info.** The copied debug info now also lists the latest uncaught
  errors, with where they happened, so bug reports show what broke.

### Changed

- **Smoother beat-driven background.** The background's speed now follows each beat closely
  instead of catching only some of them, so the kick on every beat is clear.

### Fixed

- With Prefer the Animated Cover on, an album whose animated cover failed to load showed a
  still cover. It shows the song's Canvas instead now.

## 2026-10-27

### Added

- **Controls menu.** The lyrics page buttons fold behind one glass button that opens a
  menu, one labelled row per action, with a tick on the ones that are on. It opens
  toward whichever side has room, and closes on a click outside or Escape. Settings →
  Experiments → **Controls Menu** brings the row of buttons back.
- **Single Line Mode.** Settings → Lyrics → **Single Line Mode** shows only the line being
  sung and hides the rest, leaving the screen empty between lines. Unsynced lyrics still
  show in full.
- **Prefer the Animated Cover.** With Moving Artwork set to Spotify Canvas, Settings →
  Cover → **Prefer the Animated Cover** plays an album's Apple Music animated cover
  instead of the song's Canvas. Songs from albums without one keep their Canvas.
- **Copy Debug Info.** Settings → Advanced → **Copy Debug Info** copies versions, settings,
  the playing song and recent errors, to paste into a bug report. Nothing is sent
  anywhere and no account details are included.

### Changed

- **The background moves with the beat.** It speeds up on each beat and drifts slower in
  between, so its motion follows the music. Settings → Experiments → **Beat-Driven
  Background Motion** turns it off.

### Fixed

- Duet lines from TTML files sat on the main side. Lines sung by the second singer (v2)
  now go on the duet side, in line-synced files too, and in files that don't list their
  singers.
- Holding the eye button in Settings didn't show the lyrics behind the panel; the starry
  background stayed in front.

## 2026-10-24

### Added

- **Middle-click scrolling.** Press the mouse wheel on the lyrics and move the pointer up
  or down to scroll, faster the further it goes, like in a browser. A quick click keeps
  it going until the next click; holding and dragging stops on release.
- **Fonts from a file.** Settings → Appearance → Font → **From a File** uses a .ttf, .otf,
  .woff or .woff2 you pick, without installing it on the computer. The Custom font field
  also takes more installed-font names now.

### Changed

- **Settings icons in one colour.** The section icons all use the theme's blue.

### Fixed

- Cover Only in Cinema View and fullscreen hid the lyrics but left the cover in its
  corner. It now moves to the middle and grows, like on the normal page.
- Turning Cover Only on or off sent the cover sliding to the left when it was on the
  right. It keeps its side now.
- The back-to-the-line button sat over the player controls when the cover was on the
  right; it moves to the left corner then. It also hides while the lyrics are hidden.
- Popup Lyrics showed Spotify's font instead of the one picked in Settings.
- Popup Lyrics' AMLL background and Apple Music covers stopped while Spotify's main window
  was hidden.

## 2026-10-23, fourth update

### Added

- **Apple Music look.** Settings → Appearance → **Apple Music Look** sets up AMLL lyrics
  and background, Apple Music animated covers, the melted cover and SF Pro in one click.
  The message that pops up has an Undo.
- **Background follows the cover.** While an Apple Music animated cover plays, the page
  background is drawn from it, so the whole page moves with the artwork. Settings →
  Cover → **Background Follows the Cover**.
- **Lyric Glow for AMLL.** With the AMLL renderer, the playing line now glows softly too,
  following the Lyric Glow slider.
- **Reset a tab.** Each settings tab has a button at the bottom that puts its settings
  back to their defaults, after a second click to confirm.
- **Back up and restore settings.** Settings → Advanced → Backup saves every setting to a
  file and loads it back, for keeping or moving to another computer.

### Changed

- **Apple Music covers match exactly.** Albums are found on Apple Music by their barcode,
  in your own country's store first, so deluxe editions and albums outside the US find
  their cover. A light sweeps across the cover while one loads for the first time.

### Fixed

- The timing overlay covered the player controls in Cinema View, fullscreen and the
  popup. It now sits in the top-right corner there.

## 2026-10-23, third update

### Added

- **Canvas on every background.** Canvas Stage, the song's Spotify Canvas filling the
  cover's half of the page, now works with AMLL, Starry Night and the image and color
  styles too, not only Dynamic.
- **Apple Music animated covers.** Settings → Cover → **Moving Artwork** → Apple Music
  Cover plays an album's animated cover from Apple Music inside the cover square, for
  albums that have one (After Hours, for one). Albums without one keep the still cover.
- **Cover Only.** Hides the lyrics and shows the cover large in the middle of the page.
  Turn it on with the new button on the lyrics page, the C key, or Settings → Cover.
- **Cover moves to the beat.** Settings → Cover → **Move to the Beat** makes the cover
  swell on each beat, like the background.
- **Melt into Background.** Settings → Cover drops the cover's frame and fades its edges
  into the background.
- **Render controls.** Settings → Background → Render has Bloom, Brightness, Saturation
  and Contrast for the background, and a Render Quality choice for AMLL.
- **Lyric Glow.** Settings → Lyrics sets how much sung words glow, from off to 250%.
- **Fonts.** Settings → Appearance → **Font** offers Spicy Lyrics, Spotify's font, SF Pro,
  Geist, Inter, Bricolage Grotesque and Poppins, or any Google Fonts name under Custom.

### Changed

- **Settings redesign.** Each section has its own coloured icon, there's a new Cover
  section, every page opens with a line on what's in it, and About leads with who makes
  the fork.
- **New lyrics page controls.** The buttons are now one glass dock in three groups (view,
  lyrics, settings), with a new icon set drawn for the fork. A switch that's on shows a
  dot under its icon, and Close is a down arrow that puts the page away.
- **About** now links to Ruytha's website, Discord and Ko-fi.

## 2026-10-23, second update

### Added

- **Spotlight on Ruytha's syncs.** Songs synced by Ruytha, who makes this fork, greet
  you with a banner, send shooting stars across the background on the beat, and ring
  Ruytha's name in the credits. Turn it off under Settings → Background → **Spotlight
  Ruytha's Syncs**.
- **What's new.** After the fork updates, the first Spotify start shows the newest
  changes from this changelog, once.
- **AMLL lyric options.** Settings → Lyrics → AMLL Lyrics can turn off the blur on other
  lines, the springy motion and the enlarged playing line, hide lines once they're sung,
  and move the playing line to the middle of the page.
- **Pulse Strength.** Choose Subtle, Normal or Strong for Pulse to the Beat under
  Settings → Background.
- **Timing overlay.** For syncers: Settings → Lyrics → For Syncers → **Timing Overlay**
  shows the playback time to the millisecond, with the start and end of the line and
  word playing. Click it to copy the time.
- **Report a bug.** Settings → About has a button that opens a new GitHub issue for the
  fork with your versions and main settings filled in. Nothing is sent until you submit
  it.
- **Back to the current line with L.** Press L on the lyrics page to jump back to the
  line playing, same as the button.

## 2026-10-23

### Added

- **Pulse to the Beat.** The lyrics page background swells and brightens on every beat,
  harder on confident beats in loud sections, then eases back. It follows Spotify's beat
  data for the song, works with every background style, and pauses with the music. Turn
  it off under Settings → Background → **Pulse to the Beat**; it also stays off when
  Windows' reduce-motion setting is on.
- **Profile viewer.** Clicking **Made by** or **Uploaded by** under the lyrics opens the
  maker's or uploader's Spicy Lyrics profile in a window inside Spotify instead of your
  browser. Their makes and uploads, views, search and sort are all there, and **Listen**
  plays a track straight away. Close it with Escape, the ✕, or by clicking outside it.
- **Back to current line.** When you scroll the lyrics away from the line that's playing,
  a button appears in the bottom-right corner to take you back. The arrow points towards
  the playing line. Works with both the Spicy and AMLL renderers, even while paused.
- **Clear this song's cache.** A trash button in the lyrics page's top controls removes
  the current song's cached lyrics and loads them again. Previously this was only in
  Settings → Advanced.
- **Ruytha theme.** Settings, dialogs and the lyrics page controls now use
  [ruytha.dev](https://ruytha.dev)'s night-sky colours, glass and fonts (Geist and
  Bricolage Grotesque). Lyrics keep Spicy's own look.
- **Starry Night background.** A new option under Settings → Background: a night sky with
  gently twinkling stars, matching ruytha.dev.

### Fixed

- The night-sky background showed up as a grid of squares in the settings window.

## 2026-10-22

### Changed

- **Updated to Spicy Lyrics 6.4.70**, which supports Spotify 1.3.6. Includes upstream's
  fixes for Spotify's newer Now Playing layout and Canvas videos, popup lyrics and
  fullscreen.
- **Installs through a self-updating loader.** Install `spicy-lyrics-ruytha.mjs` once and
  every new build reaches you on your next Spotify start, without reinstalling. See the
  [README](./README.md#installation).

### Added

- **AMLL background.** A new option under Settings → Background: a flowing mesh gradient
  made from the cover art. It follows the Limit Frame Rate setting, slows down while
  paused, stops while Spotify is minimized, and falls back to Dynamic (Kawarp) if WebGL
  isn't available. **AMLL Flow Speed** and **AMLL Still Mode** settings sit underneath it.
- **AMLL lyrics renderer.** Settings → Lyrics → Lyrics Renderer → **AMLL** draws synced
  lyrics with AMLL's lyric player: word-by-word fill, blur on nearby lines and spring
  scrolling. It works in every view (lyrics page, fullscreen, the Now Playing card and
  popup), and supports click-to-seek, duets, background vocals, romanization and your
  sync offset. Songwriters, the lyrics provider and community sync credits show under the
  last line. Unsynced lyrics still use Spicy's renderer.
