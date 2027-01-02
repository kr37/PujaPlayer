# Playback

How 37 Player plays: items and the queue, silences and stops, loudness, the
screen off and the lock screen, interruptions. Written 30 Nov 2026, kept true since.
The words in brackets say where the full entry is: a file in docs/history/
and the version or date to search for; "as-of" is
docs/history/as-of-2026-11-30.md, which has what NOTES.md said about
playback until this file was written.

## What this touches

A change here can reach these; read the other file's part first.

- **Sync** (sync.md): sending and receiving wait while anything plays
  (`sharedTransferHold`, `sharedWaitWhilePlaying`), by the same switch as
  converting and waveforms.
- **The notice board** (screens.md, "Redraws"): whatever waits for
  playing to stop is called by it, and this file's code is what tells it.
  "Playing" has one meaning there (2.9.055; kr37, 12 Dec 2026): any of
  the players (Playing's, Library's, Edit Playlists', an import review's, the
  Splitter's: `playingHere`), a silence, the wait between two items off
  screen (`playBridge`; with these, `playingAnywhere`), and the 2 s
  after (`playingLately`). Other windows counted until 2.11.018 (one
  window at a time). `sayPlaying` must be called wherever that
  changes: each player's events (`playerSaysPlaying`), a silence
  starting, pausing and ending (by the iOS app's player too,
  `iosNativeSync`, 2.14.008), the bridge. A change it isn't told of is
  found by the board's net (a 4 s clock while playing also looked until
  2.11.018), and logged ("the notice board wasn't told: playing …").
  "still playing" has its minute only while Playing's player plays. A track pressed while its audio is still in
  the shared library is fetched first (one put back at a start, only when
  Play is pressed). "Keep syncing with the screen off"
  lives by the same phone rules about a page that makes no sound.
- **Files** (import-and-files.md): loudness and waveforms are measured at
  import (`analyzeAudio`, `measureTrackLoudness`); a track's kind decides
  how it can be turned up (an MP3 by its frames, the rest through Web
  Audio); what a device can play is found once with samples (2.7.013), so
  a kind it can't decode gets the can't-be-played dialog and not silence.
  The Splitter's pieces copy the original's loudness. New details aren't
  written into the file of the track in the player until it has left it
  (`trackInThePlayer`, 2.9.004): in WebKit that file went from under the
  player.
- **The desktop app** (desktop-app.md): recordings, silences and turned-up
  MP3s all come from the shell's addresses (p37lib on the Mac and Windows,
  http://127.0.0.1 on Linux). A change to how the shell serves a file is a
  change to playback.
- **Platforms** (platforms.md): WebKit's Web Audio faults, Safari before
  15, what iPadOS allows a page off screen.
- **Screens** (screens.md): Playing's toolbar and loudness picker, the
  overlay for another playlist, All settings; a redraw must never lose a
  press on Play (desktop/PLAN-redraws.md).
- **Libraries** (libraries.md): a track used in place whose drive is gone
  (`placeAwarePlay`); deleting a track that's playing. Playing can play
  from a library that isn't the active one (libraries.md, "Playing's own
  library"): every lookup here may be given an ID that carries another
  library. One window at a
  time (2.11.015): a window asked to let go of 37 Player for another stays
  while anything plays in it (`oneWindowPlayingHere`: any player, a
  silence, the wait between two items), so "Use it here instead" never
  stops playing.
- **Diagnosis:** the playback log (below) is the first thing to ask for.

## How it works now

### Items and the queue

- **Highlighted and queued.** "Highlighted" (`selectedItemId`) is the
  screen only. "Queued or playing" (`currentItemId`) changes only through
  `activateItem()`. A click highlights; a double-click or Enter plays from
  the start.
- **A library and an item** (2.11.020): what's queued or playing may be
  another library's, its ID carrying the library (`~<library>~<id>`,
  `isOtherId`), found in that library's read-only copy by the same
  lookups (`findItemContext`, `findLibraryTrack`); nothing else here
  changes for it. Its track with no recording on this device is never
  fetched: the playlist waits at it (below); pressed, a dialog says where
  it is. Reached from the rail's library headers
  (2.11.021; screens.md). [2.11 · 2.11.020; libraries.md]
- **A track's length, not only the player's** (2.13.002): Playing's
  progress and times, a press on its waveform, its hover time, ±10 s, a
  position put back and the lock screen go by `playingLength()`, the
  previews' by `lengthFor` (the shorter of the player's `duration` and the
  track's stored length; either alone). Safari's player on an iPhone or
  an iPad says double for some .m4a files while their sound ends at the
  real time (platforms.md); a length stored double before 2.12.019 is no
  worse than before on a device whose player is right. The playback log's
  "the player has the track" adds the library's length where they differ.
  [2.13 · 2.13.002]
- **Each step is looked up fresh.** When an item ends (`audioEl` "ended" →
  `skip(1)` → `activateItem`), the next is found then, so edits made
  mid-session take effect.
- **Only the latest press counts.** If a track's audio must be fetched
  first, a press still waiting is dropped when another is made. Playing
  never starts by itself minutes later.
- **The read before playing has a limit** (`PLAY_READ_MS`, 10 s;
  `playReadWithin`, `playReadLate`; the timing audit's fix 11, 2.9.023): a
  press, Next or a track's end reads the recording's record, its first
  byte and an MP3's turned-up copy before anything is stopped. Storage
  that doesn't answer in 10 s changes nothing (what plays carries on), the
  log says so, and a dialog says the storage didn't answer
  (`playReadStuckBody`); a read that answers later is dropped. A track
  still on its way gets its 10 s to arrive and 10 s more for the reads.
  Only Playing's player: the previews are as they were (kr37, 9 Dec 2026).
  [2.9 · 2.9.023]
- **No track is ever passed by** (`waitAtItem`, 2.14.037; kr37, 27 Dec
  2026: "waiting and stopping is the correct behavior. Never messing with
  the order of prayers in a spiritual practice"). Come to by the end of
  the item before (`activateItem`'s `opts.ended`), one that can't be
  played now, whatever the reason, becomes the one queued, a dialog says
  why, and Play tries it again, never the one before. Only a person's Next
  or press of another track goes past it.
- **A track still on its way, pressed** (`queueComing`, 2.8.019): a press
  to play it, ⏭ to it or the end of the track before means "this one is
  done": what plays stops, it becomes the one queued at 0:00 (or where a
  session put back left it), and it's fetched first (sync.md). It starts
  if it comes within 10 s (`PRESS_WAIT_MS`; kr37, 3 Dec 2026: "I like the
  10 second grace period to play, even if slightly delayed"); if not,
  "Not here yet", and it waits for Play. Queued without playing (⏭ while
  paused), it's fetched first and waits. A track still coming from an
  offering is pressed the same way, in any library (2.11.038;
  google-drive.md, "Offerings"). Before, nothing changed and the
  track before played on (report 2026-12-04-000724-632f46). A track
  waiting for another device, or failing, still changes nothing. One with
  no recording here that the list to fetch hasn't caught up with yet is
  listed there and fetched the same way (`sharedTrackComing`).
  [2.8 · 2.8.019, 2.8.020]
- **The next track is ready ahead** (`prepareNextTrack`, 5 s after any
  item starts: `NEXT_READY_AFTER_MS`): the first track after this one, past
  silences but not past a stop; only one already on this device. Its
  address is kept (`objectUrlCache`, `nextReadyId`) until it plays, and its
  turned-up MP3 copy is made then too. The log's start line says ", ready
  ahead". [2.5 · 2.5.036; 2.6-2.7 · 2.7.041]
- **A track that's deleted while it plays:** a delete someone makes here
  warns first ("…is playing right now. Deleting it stops it.") and stops
  it; one that arrives from another device or window lets it finish.
  [1.x · 1.4.162]
- **A session put back at a start** shows the playlist of the item put
  back (`restoreSession`). [2.6-2.7 · 2.7.028] If its recording is still
  on its way from the shared library, the start doesn't download it (it
  used to, before drawing the screen, with no limit): the item stays the
  one queued, and Play fetches it as Play does anywhere, 3 s then "Not
  here yet", and starts it where it was (`sessionAudioWaiting`). [2.8 ·
  2.8.013] The same for one still coming from an offering
  (`offeringMissing`), in any library: until 2.12.009 a start in a
  library that isn't shared fetched it whole first (report
  2026-12-22-012224-974ca6: 10 s). [2.12 · 2.12.009] If its file is gone from the disk, nothing is loaded (the
  record comes back with no blob, and `getAudioUrl` gives null), and a
  failure in putting it back is logged and the start goes on: it can't
  leave the theme and Playing undrawn, or keep the desktop app from being
  told the page started; Play on it then goes through `playItem`, which
  says the recording is missing. [2.10 · 2.10.008; 2.11 · 2.11.001]
- **Play inside the click.** In the desktop app the first Play doesn't
  wait to learn which tracks are used in place: it starts, then looks.
  Only a track used in place there is ever marked "stuck"
  (`p37stuck`), and `playing` or `loadstart` clears it.
  [2.5 · 2.5.004; 2.0-2.4 · 2.3.001]
- **A track that won't load is read again** (`playerReadAgain`): one that
  fails before it has played (the player's error, code 3 or 4) is read
  again once from this device's storage, its address and MP3 copy made
  afresh, and played if it was meant to play; a second failure says so
  (`showAudioMissing`). Play on a failed track reads it again too, from
  where it was; before, Play only asked the failed player again, and was
  refused for as long as anyone pressed (Safari, a recording just arrived:
  report 2026-12-03-224745-559cfb). A failure mid-track isn't read again
  by itself, so a session doesn't start over; a track used in place keeps
  its own way. The log line gives the stored file's and the copy's sizes:
  why that first read was bad isn't known yet.
  A player whose source fails (code 3, won't decode; 4, can't be used) is
  paused by the page itself (`stopWhenUnplayable`, every player):
  WebKit and Firefox, as the standard says, leave it "not paused" with its
  error, and Play then showed ⏸ and the lock screen said playing. Not a
  network error (2), whose buffered sound may still be playing.
  [2.8 · 2.8.016; 2.11 · 2.11.011]

### Center or Personal: speed, a place kept, and waiting for a press

One setting on each device, the first in All settings and a menu on
Playing's toolbar (`playingUseControl`, behind the PIN where there is
one; kr37, the same day), **Use of this
device** (`deviceUse`, `personalUse`, `setDeviceUse`; kr37, 27 Dec 2026:
"a broader distinction, Center vs Personal mode", "one setting for Center
vs Personal, with Center the default"). **Center**, as every device
begins: no Speed menu, no places kept, and an interruption carries on by
itself afterwards. **Personal**: the Speed menu, each playlist's place
kept, Playing waiting for a press of play once the phone has paused it
(below, "When the app leaves the screen"), and Playing paused for a file
opened with Play it now (below, "The other players"). The silent loop is the same in
both: it is what plays on with the screen off (kr37 considered Personal
without it: "maybe … too drastic and unnecessary"). A device where speed
or kept places had been turned on by their own switches (2.14.020 to
2.14.032: `speedControl`, `keepPlaces`) counts as Personal until someone
chooses. The apps' own players are told with Play and at a change
(`waits`, shell 2.14.9, which marks the page). [2.14 · 2.14.020, 2.14.033]

- **Speed** (`playingSpeedControl`, `speedOf`, `applySpeed`): the playing
  playlist's own, 0.5 to 2×, on Playing's player only; the voice keeps its
  pitch. `defaultPlaybackRate` holds it, since loading a track goes back to
  that; whatever sets `playbackRate` (`holdClockForSound`, 0 and back) puts
  it back to that and not to 1. A silence keeps its length. In the iPhone,
  iPad and Android apps the speed is their own player's (2.14.026, shell
  2.14.6, which marks the page: `speedPossible`); an older app shows no
  control. The stand-in passes `playbackRate` on: with Play, at once when
  the playing track's changes, and again from `iosNativeSync` if the
  player says another speed than the playlist's (`iosNativeSpeed`). The
  list of speeds is the page's; the players take any from 0.25 to 4×.
- **Places** (`placeKeep`, `placeOf`, `goToPlace`): an item and how far
  into it, a silence too (its own clock; it's taken up part-way by
  `activateItem`'s `at`, one step, so the iPad app's player is told once),
  noted with the session's place and as another item is taken up;
  let go at the playlist's end, where the first item is queued, not playing
  (`playlistFinished`; kr37, 26 Dec 2026). Queueing or starting the
  playlist goes there and says so in a note at the bottom; a row pressed
  starts at its beginning. A new way for a playlist to end, or to be taken
  up, must call these.

### Silences and stops

A silence's length may be part of a second, to a hundredth (2.14.019):
`fmtSilence` writes it, `silenceNameFor` names it, and an import reads it
back from that name (`secondsOfSilenceName`), since the exported file is
whole MP3 frames.


- They live only inside playlists, each one independent, never shared.
  Portable exports write them as `STOP - name.wav` / `SILENCE - name.wav`.
- A stop waits for a click. A silence's time is real time
  (`advanceSilence`).
- **On a computer** (`useSilenceClock()`), a silence also plays a silent
  recording exactly as long as the time left, in pieces of up to 30 s
  (`runSilenceClock`); each piece's `ended` looks at the clock. A covered
  or hidden window gets timers late (a 60 s silence took up to 69 s), but
  `ended` comes on time. In a browser the page makes the pieces
  (`silentWavBlob`); in the desktop app the shell serves them
  (`…/_silence/<ms>`, `desktopSilenceUrl`), and the page makes its own
  only if one won't play or the shell is older.
  [as-of, "A silence's clock on a computer"; 2.6-2.7 · 2.7.007]
- **On a phone or tablet** (`silentLoopUsed()`), the silent loop carries a
  silence along (below).

### Loudness

- **Even out loudness:** By album (the default, "recommended"), Off, or By
  track (`levelKind`, `setLevelMode`), to a reference of −18 LUFS
  (`LEVEL_REFERENCE_LUFS`). By album is one gain for the album (its name
  and artist), from its tracks' loudness averaged by energy and length,
  leaving out any track more than 10 LU below that average
  (`albumLoudness`, `ALBUM_RELATIVE_GATE_LU`): a sadhana's silence tracks,
  whose soft bell measures about −48 LUFS, would otherwise make the album
  look quieter and its chanting play louder; they still take the album's
  gain, so their bells stay soft. Silence inside a track doesn't lower an
  album (a track's level is measured without it); its length only weighs
  that level against the album's other tracks. Albums are gathered once
  per task (`albumTracksByKey`). A track's own Volume (✎, `volumeDb`) is
  added on top in either mode, and with evening out off. [2.9 · 2.9.011,
  2.9.012]
- **A bell without a picture shows the bar's bell** instead of ♪
  (`artStandIn`): amber for a supplied one, blue for the person's own.
  Drawn, never stored. [2.14 · 2.14.023]
- **A bell** (a track marked `bell`, from Edit Playlists' Bell; 2.14.018)
  isn't evened out by itself, which would make it as loud as the chanting
  (`bellLevelDb`): in an album it is plainly the soft part of, that album's
  gain; anywhere else it plays at `BELL_PLAYS_LUFS`, −41.4, where kr37's
  bell came out in its own album. The same By album and By track. A bell
  never counts in its album's loudness. Its own Volume goes on top, set in
  the Bell dialog or in ✎, for every place it's used (kr37, 26 Dec). The
  page carries kr37's bell at its end (bells/embed_bells.py); a page older
  than 2.14.018 on another device of a shared library doesn't know the mark
  and turns a bell up.
- **No limit at the peak** (`trackLevel`, `over`): evening out and a
  track's own boost go past the peak if that's what it takes; the details
  say how far, and loud moments clip.
- **Every player the same.** Playing's, the Library's, Edit Playlists' and
  the duplicates page's players all follow the setting and Playing's
  slider (`applyLevel`, `setMainVolume`).
- **Turning down** is the player's own volume. Where a page can't set it
  (iPhone, iPad: `VOLUME_CONTROLLABLE`), an MP3 is turned down in a copy,
  to the nearest 1.5 dB step; anything else plays at its own level there,
  and the log (once per track) and its details say so (`levelCantDownSaid`,
  `editVolumeCantDown`). An iPhone or iPad is told by what it is
  (`APPLE_TOUCH`: its name, or "Macintosh" with a touch screen), not by
  reading a set volume back: iPadOS 16 on a Center's iPad kept the value
  and ignored it, so until 2.9.057 nothing was turned down there (kr37,
  12 Dec 2026: "-22 sounds the same as -2"). Playing's slider is hidden
  there (`no-volume-control`). [2.9 · 2.9.057]
- **Turning an MP3 up** changes each frame's global gain, in steps of
  1.5 dB, to the step at or above what's wanted (`mp3GainSteps`); the
  volume trims the rest. Nothing is decoded and the file itself never
  changes.
  - In the desktop app (shell 2.8.0 on) the shell turns it as it serves
    the file: the track's address with `/.p37gain.<n>.mp3` on the end
    (`mp3ShellGainUrl`; the page asks `fs_mp3_turnable` first). Any size,
    nothing held in the page. [2.8 · 2.8.000]
  - Elsewhere the page plays a copy in memory (`mp3GainPatch`,
    `playerSourceFor`, `loadPlayerSource`; `mp3GainTidy` keeps only the
    copies in use), up to `MP3_GAIN_MAX_BYTES` (120 MB on a phone or
    tablet, 400 MB otherwise). [2.6-2.7 · 2.7.040]
- **Turning anything else up** (M4A, FLAC, WAV, Opus, an MP3 too big for
  a copy) routes the player through Web Audio (`levelCtx`,
  `createMediaElementSource` into a gain). Once routed, a player stays so
  until the window is reloaded. Settings → Playback → "A quiet track that
  can't be turned up by itself" can say "Play it at its own level"
  (`turnUpVia`), and then Web Audio is never used. The log names the track
  that caused the routing and why. [2.6-2.7 · 2.7.040, 2.7.042]
- **Web Audio's rules:**
  - A track that wants turning up never plays until it can be
    (`guardLevelOnPlay`): it's paused before any sound, the engine is
    asked to start, and it plays from the same spot once hooked in. If
    the engine isn't running within 3 s (`LEVEL_HOLD_MS`) it stays paused
    with a note asking for one click in the window. If hooking in itself
    fails, it plays as it is. [2.6-2.7 · 2.6.008; 2.8 · 2.8.001]
  - The first click or key hooks in every player holding such a track
    (`hookInLoadedPlayers`). The desktop app starts the engine as it opens
    (`ensureLevelCtx()` at start). [2.6-2.7 · 2.6.005, 2.6.009]
  - A track once heard without its boost keeps that level until it's
    replaced (`el._heardUnboosted`): no jump of 18 dB after a pause.
    [2.6-2.7 · 2.6.007]
  - A recording from the shell's address is marked
    `crossOrigin = "anonymous"` before routing (`isP37libUrl`,
    `isDesktopHttpUrl`), or Web Audio may give silence. [2.5 · 2.5.057]
  - While a routed track plays, the engine is looked at every second and
    restarted from any state but running (`levelRoutedPlaying`,
    `levelWatchTick`). The watch runs only then: a routed player's "play"
    starts it (`levelWatchArm`) and it stops at the first look that finds
    none playing (2.9.037, the timing audit's fix 12). [1.x · 1.4.188;
    2.9 · 2.9.037]
  - No routing at all in Safari before 15, or a web view as old
    (`LEVEL_ROUTE_ALLOWED`): tracks play at their own level there.
    [2.6-2.7 · 2.7.022]
  - In the Linux app a routed player's clock runs about a second ahead of
    its sound after a start or seek; `holdClockForSound` holds the clock
    (speed 0, never `pause()`) until the sound catches up. [2.5 · 2.5.005]

### The other players

The Library's (`playLibraryPreview`), Edit Playlists' (`edPreviewEl`), the
Splitter's (`splitPlayRange`), the duplicates page's (`dupPlay`), an
import review's (`reviewAudio`), Library cleanup's for a recording not in
the library (`orphanRow`) and "Play it now" (`openFilePlayer`).

- **None of them ever stops Playing's** (kr37, 2 Jan 2027; NOTES.md).
  They sound together. A new player must neither pause `audioEl` nor call
  `togglePlay`; mainplays.js runs each (but the review's) over a playing
  playlist, and a new one gets its line there. Until 2.17.038 the Splitter and Play it now
  paused it. [2.17 · 2.17.038]
- **But a file opened from outside, on a Personal device,** pauses Playing
  (below). [2.17 · 2.17.038.1]
- **The other way round:** Play on Playing, and each new item there,
  stops Edit Playlists' preview; the Library's plays on. Opening the
  Splitter stops the Library's.
- **In the phone and tablet apps** Playing's is the app's own player and
  the others are the web view's, which iOS and Android count as another
  app: one starting takes the sound from the other. From 16 Dec 2026 (the
  app's player, 2.10.003) to shell 2.17.7 the page therefore asked the
  app's player to let go first (`release`), which paused Playing, and on
  the iPhone and iPad put its track back to where it had last been started
  or moved to. Since shell 2.17.8 (it marks the page, `__p37NativeOver`)
  the page says `over` 1 before a player of its own starts (the wrapped
  `play` in `iosNativeElement`) and the app's player plays on under it: on
  the iPhone and iPad its audio session mixes meanwhile, on Android it
  gives up the audio focus and doesn't mind its loss. Once none has played
  for a second, `over` 0 (`iosNativeOver`, at the page's looks at the
  player, no clock of its own). Not left on: a session that mixes isn't on
  the lock screen, and a call wouldn't pause a player without the focus.
  The app takes the sound back itself on Play there, and on the iPhone and
  iPad as the app leaves the screen; either stops the preview. With
  nothing playing on Playing the iPhone and iPad's session is given up, as
  before. An older shell: `release`, as before. Not yet tried on a device.
  [2.17 · 2.17.038; shell · 2.17.8]
- **Known, in the apps:** an alarm or a call's ring just while a preview
  plays over Playing pauses the preview, and then Android may refuse the
  sound to Playing, which stays paused. Another app's recording begun just
  then is cut off as Playing takes the sound back.

### Files opened from outside

Double-clicked in Explorer or Finder, or Open with (the apps, and one
installed from Chrome, Edge or Brave), or shared from Android
(`takeOpenedFiles`, `openWithFiles`). kr37's design with a session, 2 Jan
2027, from his trials on the Surface ("very natural way to handle it").

- **Always the small player** (`openFilePlayer`), whichever was chosen:
  its controls are there as long as it sounds, and closing it ends it. Import
  and play used the Library's player until 2.17.042: that can be hidden,
  and going to Playing stops it.
- **Personal: played at once, no question.** Playing is paused, a silence
  too, keeps its place, and stays paused when the small player closes.
  Import is a button there, which ends the sound.
- **Center: asked first** (Play it now / Import / Import and play), so a
  stray double-click never adds sound to a puja. Then both sound, and the
  small player's dialog covers Playing's Pause until it's closed: fine, he
  says, as playing without importing is outside PujaPlayer's way of working.
- **Shared from Android: always asked,** Personal or not.
- **Import and play** (`importOpenedFiles`, `playAfterImport`: that import's
  own list of files, so never another's): the small player takes the
  import's summary's place, with its lines, and plays what came in, or was
  there already, from the library, evened out as anywhere.
- **Several together** (Windows gives them one by one): added to the
  question, or to the small player's list (`openedAsk`, `openedPlayer`).
  One opened more than 2 s after the last is played at once.
- **Over another dialog:** they wait for it to close.
- **Offered only for what plays at once** (kr37, 2 Jan 2027: "if people,
  for import, choose files or a folder containing any type that we can play
  or convert, then we do it, but we only list ourself to the OS as a player
  for files that we can play instantly, without converting"). Eleven types,
  tried in Chrome: mp3, m4a, m4b, aac, wav, flac, ogg, oga, opus, weba,
  mka; the Windows setup.exe's list (windows/hooks.nsh) and the browsers'
  (manifest.webmanifest) are kept the same. Not .webm: it plays, but is
  mostly video. An .m4a may hold Apple Lossless, which Chrome can't play:
  the small player says so. The Mac app still says "any audio"
  (`public.audio`), so macOS lists it for WMA too; narrowing that needs a
  try on a Mac. Android's Share takes any audio: sharing is bringing in.
  [2.17 · 2.17.038.1, 2.17.042, 2.17.044; shell · 2.17.8]

### Interruptions (a call, Siri, an alarm)

Only a track playing through the sound engine can be silenced by one, so
only it counts (`levelRoutedMain`). The engine is first asked to run
again; a lock or a hidden page lets it at once. An engine still held 3 s
later pauses Playing, keeping its place (`levelInterruptionPause`), and
Playing carries on by itself when the sound is back
(`levelInterruptionEnded`), unless something else was chosen meanwhile. A
silence, or a track not routed, plays on. [2.6-2.7 · 2.7.012, 2.7.020]

### Phones and tablets: the screen off and the lock screen

- **The problem** (October 2026): on Android and iPadOS a track that
  starts while the app is off screen plays for a couple of seconds, then
  goes silent with its time still running.
- **The silent loop:** while the app is off screen and playing, a silent
  10-second recording loops on its own player (`silentKeepAlive`,
  `updateLoopHold`), so the page never stops making sound in the phone's
  eyes. It also carries silences along. (Not all through a track in
  Safari on a Personal device: "Another app's sound first", below.)
  - It stays on between items (`playBridge`), through a stop
    (`stopHold`), and for up to 30 minutes after a pause off screen
    (`pauseHold`), so the lock screen's play still works. The setting is
    "Keep the lock screen ready at stops and pauses (mobile devices)".
    - The Android app's own player does without the loop: its service
      stays in the foreground, and its session says "playing" for 0.3 s
      every 9 minutes and when the screen comes on, or Android takes the
      card away after ten minutes (shell 2.17.2, .6, .7).
  - It must be **made ready by a tap** (`primeSilentLoop()`): iPadOS lets
    a player start by itself only once a tap has started it.
    [2.6-2.7 · 2.7.029]
  - **Off screen, never stop the last sound the page makes, even for a
    moment:** a `play()` right after a `pause()` doesn't happen there.
    [2.6-2.7 · 2.7.032]
- **The lock screen's buttons:** "play" only plays and "pause" only
  pauses (they never toggle); a pause while paused resumes nothing, under
  the pause hold and while syncing goes on too (it resumed until 2.11.036:
  an iPhone sends one as another app takes the sound), and under the
  pause hold it ends the hold (next point). Under the pause
  hold the lock screen is told "paused" again as the loop really starts
  (WebKit sets "playing" then), so it shows play. Back and forward 10 s move the track by the
  lock screen's `seekOffset`, or in a silence the silence's own time;
  forward past a silence's end ends it at once. A silence paused part-way
  off screen sets the pause hold (`pausedPartway()`).
  [2.6-2.7 · 2.7.030, 2.7.031, 2.7.032]
- **The phone taking the sound lets 37 Player go** (2.11.036; report
  2026-12-20-053053-6f1bb1, an iPhone recording a WhatsApp voice
  message): the phone's pause while paused under the pause hold ends the
  hold, the loop with it (2.13.034.1; report 2026-12-27-091221-44107f,
  an iPhone paused for a WhatsApp voice message: the phone hands the
  sound back within a second, WebKit starts the loop again by itself,
  and the message is cut off; the pause comes first). A pause of the
  loop 37 Player didn't make ends it too, where it comes (in four of ten
  such moments in the reports it didn't, or too late), and a pause of a
  playing track it didn't make
  (`mainPauseIntendedAt` older than the last `playing`) sets none, so
  the loop isn't started into the other app; screen-off syncing is held
  the same way. Then the lock screen may let 37 Player go, and play
  needs the app opened. Temple first is untouched: a dedicated iPad
  isn't recording, and under the hold its lock screen shows play, so no
  pause is pressed there.
- **Once the phone has paused Playing, only a person starts it again,
  on a Personal device** (`personalUse`; a Center's carries on by itself,
  as every device did to 2.14.028) (2.14.030, 2.14.033 to 2.14.035; the same report: a track playing as the voice message was
  started). The phone paused the track and, within the second, WebKit
  started it again and sent the lock screen's "play", five times in
  seven seconds, cutting the message off each time. A page is told
  "paused" and later started again, never which app took the sound or
  whether it has finished. So after a pause PujaPlayer didn't make
  (`phoneTookAt`: a "pause" with none of the page's own just before
  it; the page often pauses and plays again in one breath; told by when
  the pause happened, the event's own time, since with the page held up
  it can be heard of half a minute late, and kr37's own Pause was taken
  for another app's and his Play undone, 2.17.036),
  a start it didn't ask for is paused again, at once or minutes later,
  with no pause hold, and the "play" WebKit sends with that start is
  ignored; a pressed play, on the lock screen or in the app, plays.
  On Android the page also pauses the player and the loop at the
  phone's pause (2.14.034, 2.14.035); in Safari it doesn't since
  2.15.002 (next point).
  While that holds, leaving the screen keeps no lock screen ready
  either (2.14.031: on an iPad another app can take the sound with
  PujaPlayer still on screen), and the log says "paused from outside
  PujaPlayer" for such a pause on screen.
  The phone and tablet apps' own players keep the same rule themselves
  (the page's is left out there, `iosNativeOn`: a press on the lock
  screen and the phone's own start reach the page the same way), told
  Center or Personal by the page since shell 2.14.9 (`waits`). Shells
  2.14.7 and 2.14.8 stay paused whatever the setting; an older one
  plays on by itself. Not
  covered: Playing paused by PujaPlayer itself for a silenced engine
  (`levelInterruptionPause`, which carries on when the engine runs).
- **Another app's sound first** (`otherAppFirst()`: an iPhone or iPad
  in Safari, set to Personal; 2.15.002). Measured on kr37's iPad with
  `record-test.html` (28 Dec 2026), pressing record in WhatsApp while a
  track played: the first press failed every time with the silent loop
  on (Safari starts the track again within the second), and one time of
  two with the page's own pause at the iPad's pause; a track alone, the
  lock screen's title and buttons, the engine and a copy in memory
  recorded. Four pieces followed each other with the iPad locked, with
  no loop and with the loop only around each change. So there:
  - the loop is on only from a track's last 10 s until 5 s into the next
    (`loopForTrack`), and through silences and stops, where a first press
    can still fail;
  - the page adds no pause at the iPad's: Safari starts the track when the
    recording is over, and `phoneStarts` pauses it then;
  - a track paused on screen, then left, keeps no lock screen ready (the
    loop alone spoils the first press too); paused from the lock screen,
    it does;
  - a pause in a track's first five seconds isn't "Android's slip"
    (`mainTrackResumed`), so nothing is started again.
  A new player that sounds off screen must keep to the same. Seen on his
  iPad the same day: the first press recorded, twice of two.
  [2.15 · 2.15.002]
- **The player plays only when 37 Player asks** (`mainWantsPlaying`):
  iPadOS sometimes starts the player by itself at an unlock. A `play`
  event the page didn't ask for, after a pause it did ask for, is paused
  again at once and logged. So is a start after a pause the page didn't
  make (a call, another app; the point above; left alone until 2.14.030).
  [2.6-2.7 · 2.7.019]
- **A phone that pauses a track within 5 s of its start,** off screen and
  with no press, gets it restarted once. Later pauses are respected.
- **Known, cosmetic:** whenever the track isn't sounding, what the lock
  screen shows as playing is the loop, so a paused track or a silence can
  show the loop's time. iPadOS chooses whether to show previous and next
  or ±10 s.

### Computers

- **No silent loop** (`silentLoopUsed()` is false): no pause or stop
  hold, and the lock-screen setting isn't shown.
  [as-of, "Not on computers"]
- **A "play" on waking is ignored:** a Media Session "play" that comes
  more than a minute (`WAKE_PLAY_AFTER_MS`) after a "pause" that found 37
  Player already paused, with nothing played since. A second press plays.
  [as-of, "A computer's "play" on waking is ignored"]

### The desktop app

- **One way of playing:** every recording plays from its address, whatever
  its size (`audioRecordForPlay` asks the store `{whereItLies: true}`;
  `audioObjectUrl`). Nothing the page holds in memory is played: not
  recordings, not silences, not turned-up MP3s. A library still in the
  browser's storage plays from there. A way back without a new page:
  `window.__playFromMemory = true` in the console, until the next start.
  [2.6-2.7 · 2.7.014]
- **The iOS app (2.10.003, shell 2.10.3):** off screen, WebKit
  suspends the page once nothing of its own plays, so the app's own player
  (AVAudioEngine) is Playing's player all the time: the page's `audioEl` is
  a stand-in for it (`iosNativeElement`), and only it moves from one item
  to the next; the page follows it (`iosNativeSync`, `iosNativeFollow`:
  twice a second on screen, but every 5 s while the player has nothing in
  it, `iosNativeTick`, 2.17.025; a shell whose answers carry `events`
  sends "p37-native-changed" at each change and is then looked at twice a
  second only while it plays, `iosNativeChanged`; no shell does yet). A
  track's level and the slider go with the playlist in dB, so it turns
  tracks up without Web Audio. No silent loop, no Web Audio there, and the
  page's clocks for it start only there. Off screen, the 5 s save
  (`snapshotIfProgressing`) asks the player where it is
  (`iosNativeSnapshot`). [2.10 · 2.10.003; shell · "A bare iOS test"]
- **The app's player has a list of files, made by the page**
  (`iosNativeQueueNow`, `iosNativeTell`): a track with no recording here
  goes without one, and the player waits at it, as at one that won't open
  (its `held`, shell 2.14.10; passed by before). The page then does what a
  browser does (`iosNativeHeld`): fetched first and started within 10 s
  of the player's coming to it, or said why not. On the iPhone and iPad
  off screen the page is asleep: the player waits until someone's back.
  The files' places are whole paths, so one moved is told too: a track's
  file after an edit (`renameRecordings`' `moved`), and the whole list
  when a page starts while the player plays on, since the start renames a
  renamed library's folder (2.14.038). Such a page takes up the player
  where it is, paused or at a stop too (`putBack`, 2.17.023): what the
  start puts back is the place last saved, which can be many items old
  when the page's process had ended and the player went on alone.
  The page keeps the list
  until its key (`iosNativeKey`) changes, so whatever changes which file
  a track plays must be in the key. A recording arriving from the shared
  library keeps its revision, and is counted there (`audioStoredHere`,
  2.14.036); before, a playlist started while it downloaded skipped those
  tracks for good. Told on screen within half a second, off screen at the
  5 s save on Android; on the iPhone and iPad the page is asleep off
  screen, so there what arrives counts once the app is back in front.
- **The page's questions to the app's player have a limit**
  (`iosNativeAnswer`, 2.14.021): one that iOS's sleep left unanswered kept
  the page from ever following it again, the time and seekbar still.
- **Its known cost:** a kind the Mac can't decode runs its time in silence
  from an address, where from memory it would fail. The check of what this
  device can play marks such a kind first.
  [2.5 · 20 Nov, "The silent WebM, settled"]

### Work while playing

One switch ("Only when not playing" / "Any time",
`standardizeOnlyWhenIdle`) decides whether converting, a shared library's
sending and receiving, and waveform making go on during playback. Never
set, it's "Only when not playing" on phones and tablets.
[1.x · 1.4.025, 1.4.026]

### The playback log

Settings → Playback (`playLog()`, 400 lines): track starts, the app
leaving and returning to the screen, pauses the phone made, lock-screen
presses, the sound engine's states, what was turned up and how, a "still
playing" line each minute, the page opening, closing and freezing, and the
page's own script errors. Keep it. Ask for it first whenever playback
misbehaves on a device. Since 2.9.052 (kr37, 11 Dec 2026) it holds only
that: what goes on behind playing (sync, imports, conversions, backups,
the start's jobs) is in the device's background log (testing.md, "The
logs"). A line that names a track carries the track's library
(`playLog(msg, libOfId(id))`: on Playing it may be another than the open
one), so a shared library is sent only its own.

## Decisions, and why

- **Temple first** (kr37, 26 Nov 2026): "the principal use for 37 Player
  on a mobile device is a dedicated iPad in a meditation room that is not
  receiving phone calls … our design should make that use case perfect, if
  possible, and worry less about phone interruptions … If, during a puja,
  the screen locks, playback proceeds well, and coming out of lock doesn't
  resume a paused playback." It narrowed the interruption pause: the
  engine reads "interrupted" whenever a page is hidden and nothing sounds
  through it, so a locked iPad in a silence could have paused a puja.
  [2.6-2.7 · 2.7.020]
- **After the phone has paused Playing, only a person starts it again**
  (kr37, 27 Dec 2026): "Devices that receive interruptions like this are
  personal devices, not devices that are used for pujas in centers. If
  there is an interruption, we don't need to restart", then "It's
  seeming to me that we just can't know what's going on and so it's
  difficult to make the right decision. When recording on Whatsapp, it's
  common to make back-to-back recordings within a few seconds", and to
  never restarting by itself: "Yes, let's do that." It replaces "an
  interruption carries on by itself afterwards" (kr37, 23 Nov, his phone
  in the car, hands-free: after a call, play is pressed now). Tried the
  same day and dropped: refusing only a start within five seconds
  (2.14.029), which left the teaching playing between two recordings.
  It held for every device for three versions, where it would have
  cost a Center's iPad a puja held by Siri woken by mistake or an alarm;
  since 2.14.033 it is the Personal half of Use of this device, and a
  Center's device carries on as before ("Center: … our playback is the
  highest priority for the device").
  [2.6-2.7 · 2.7.012; 2.14 · 2.14.029, 2.14.030, 2.14.033]
- **Evening out is followed every time** (kr37, 20 Nov 2026): "If
  loudness is on, then we need to play according to loudness, and if it's
  off we don't. Not willy nilly." So a track that wants turning up waits
  for the engine. Considered and not done: playing it quiet, or switching
  evening out off for the session; both make the level depend on how
  playing was started. [2.6-2.7 · 2.6.008]
- **All players follow Playing's loudness and slider** (kr37, 20 Nov
  2026: "I'd like all the players to follow the loudness setting on
  Playing"). [2.6-2.7 · 2.6.005]
- **By album is the default** (kr37, 6 Nov 2026): most sound-desk people
  don't know replay gain; Tharpa's albums differ in level, but within an
  album the levels suit each other, and playlists mix albums. Since
  2.2.005 a dropdown with "By album (recommended)" first. Every new library
  starts with it on, joined, restored and followed ones too (`root`'s first
  value, 2.15.016; kr37, 30 Dec 2026: "It really should always be on when
  installing"). The setting is each device's own for that library: a shared
  library doesn't carry it. One already here keeps what it has saved; no
  choice saved plays as Off.
  [1.x · 6 Nov, "steer people to Loudness By album"; 2.0-2.4 · 2.2.005;
  2.15 · 2.15.016]
- **No cap at the peak.** kr37: loud enough on small speakers, with a
  warning, beats too quiet (1.4.098). And on 29 Nov 2026: "Some tracks
  have a few wildly louder moments - metal water bottle banged into the
  mic, etc. Those moments should just clip." [as-of, "No peak limit";
  2.8 · 29 Nov, "Loudness without Web Audio"]
- **Away from Web Audio where we can** (kr37, 29 Nov 2026): "Web Audio
  comes up as an issue or likely issue so often that I think we ought to
  be looking for an alternative." That morning every routed track on his
  Mac was silent until the app was quit. Weighed: (A) only ever turn
  down, to a lower reference; (B) turn up in the file's own frames; (C)
  the shell turns it as it serves. B and C were built for MP3. Ruled out:
  turned-up copies kept on disk (about 90 GB more for his library), and a
  Blob of pieces with only the changed bytes (minutes to make; it crashed
  Safari on the iPad). A file too big for a copy falls back to Web Audio,
  with his switch to play it at its own level instead.
  [2.8 · 29 Nov, "Loudness without Web Audio"]
- **One way of playing in the desktop app** (kr37, 23 Nov 2026: "one way
  of playing, not one for big files and one for small"). On 16 Nov he had
  decided against it (32 MB is small, and moving most tracks to another
  way of playing risked the main function for no seen gain); the freeze of
  18 Nov showed what a recording held by the page can cost.
  [2.5 · 2.5.035, "Less of a recording in memory"; 2.6-2.7 · 2.7.014]
- **Steady playing, in this order** (kr37 and Claude, 16 Nov 2026): no
  whole files through the page; close the gaps in "wait while playing";
  the next track ready before it's needed; measure; only if sound still
  stops, native playback in the app.
  [2.5 · 2.5.035, "The desktop app receives a recording onto one file"]
- **No silent loop on a computer** (18 Nov 2026): his MacBook froze after
  two hours with the lid closed. The media process hung by itself inside
  Apple's framework at the loop's last stop; the loop had started and
  stopped 60 times since the morning before, all for a lock screen a
  computer doesn't have. Not done (kr37: no more background work): a
  watch on the page from the shell. [as-of, "Not on computers"]
- **Silences come from the shell in the desktop app** (kr37, 23 Nov
  2026), so no audio the page made plays there. [2.6-2.7 · 2.7.007]
- **Deleting a track that's playing asks, then stops it** (kr37's design,
  4 Nov 2026). He first read past the warning in a busy dialog, so it's a
  strip at the top in the colours of what's playing. [1.x · 1.4.162]
- **A turned-up track waits up to 3 s for the engine, not 1.5 s:** a slow
  computer's engine took just over 1.5 s, and giving up costs the play
  itself. [2.8 · 2.8.001]
- **Lock-screen "play" and "pause" never toggle:** a stray "play" from
  the phone used to pause a playing track. [as-of, "Lock-screen commands"]

## Agreed, not built

- **A silence played in front on the iPad** (kr37, 28 Nov 2026: at a
  temple "the most likely thing anyone would want to skip past is a
  silence … put this fairly high on the list"). Plan: play each silence
  on the main player as a silent recording of its own length, the loop
  going on behind; then the lock screen shows the silence playing, with
  its own time, pause means pause, and forward skips it. It touches the
  guard, saving the place, ready ahead and the level route. Open: whether
  forward in a silence should go straight to its end. A paused track
  under the pause hold needs the same thought.
  [2.6-2.7 · 28 Nov, "First after the release"]
- **Other kinds turned up without Web Audio:** Opus by its header's
  output gain (the test page does it; whether Apple's Safari applies it
  is still to try), WAV and AIFF sample by sample in a copy, AAC by a
  parser. [2.8 · 29 Nov, "Loudness without Web Audio"]
- **The lock screen's time while paused:** keep the media session on the
  track (`playbackState` "paused", `setPositionState`), if cheap.
  [2.5 · 17 Nov, "iPad lock screen after pausing"]
- **The Linux clock hold** isn't tried by ear on the previews, and a
  turned-up track's last second there isn't measured. [2.5 · 2.5.005]
- Things to try on a device are in TODO.md, "For kr37".

## Tests

Run the ones for what you changed (tests/README.md).

- The queue and steps: play, stop, nextready, restoreview, firstplay,
  stuckpause, delplaying, deltidy, readagain, presscoming, playread;
  another library's playlist: playlib.
- Files opened from outside: openwith, openshell.
- The other players over Playing: mainplays (each in turn, Center and
  Personal), iosnative (the apps': `release` and `over`).
- Silences: silclock (no animation frames or timeupdates from page load),
  silenceshell (the shell's silence, the fallback, an older shell).
- The screen off and the lock screen, run as an iPad: ph, stoplock,
  bridge3, lockguard (the guard, the tap, ±10 s, a silence paused off
  screen), awk2, pausesync, phonetakes (the phone taking the sound). Computers: noloop, wakeplay,
  latepause (Pause and Play while the page is held up).
- Speed and places: personal. Bells: bell.
- Loudness: playloud, hookin (the hold, hooking in, the engine at start),
  levelwatch, soundinterrupt, mp3turnup, mp3turnshell, mp3gain and
  opusgain (the test page, against ffmpeg), clocklead.
- The desktop app's address: playaddr.
- A track's length over the player's: lengths (a player made to say double).
- The log: pageerrorlog.
- These tests check the logic only. What a phone really does off screen
  has to be tried on the phone, with the playback log.
