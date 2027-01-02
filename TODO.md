# PujaPlayer: to do

Everything that's open, in one place. A session reads this whole at its
start, to see whether its task touches something already asked for. kr37
edits it whenever he likes; a line he moves or numbers stays as he put it.

**The current copy is the one on `dev`** (kr37, 2 Dec 2026: "dev is the
only one that can be definitive"). `main`'s is as of the last merge.

- One line each: what it is, who asked and when, and in brackets where the
  detail is. `[2.5 · 17 Nov]` means docs/history/2.5.md, the entry of that
  date (search for the words). `[list 11 Nov]` is desktop/TODO-2026-11-11.md, `[list 14 Dec]`
  desktop/TODO-2026-12-14.md.
- Done items leave the list: the entry in docs/history/ is the record.
- A to-do is listed only here. The detail can be anywhere.

## Inbox

kr37 types anything here, in any form. The next session files it below and
says where it went.


## Right now (31 Dec 2026)

Kept current, not added to. A conversation that starts work puts its line
under "In progress" and pushes it to `dev` at once; it takes the line out
when it finishes, and brings the rest up to date.

- **In progress:** the App Store (#1): the app's record is made in App
  Store Connect; the texts, privacy answers and screenshots are in
  desktop/STORE-LISTING.md. Left: kr37's answers there, a try on a real
  device, then the upload (page 2.15.017 is on `main` since #94). Google Play is another
  conversation's.
- **In progress:** "Other players don't interrupt the main player" (2 Jan,
  kr37): no other player ever stops Playing's. In detail, for the other
  conversation on `dev` (kr37, 2 Jan, 12:28 AM: "be verbose"):
  - **Takes page 2.17.038 and shell 2.17.8.** Please use .039 on. As of
    12:35 AM the page's change is written and its tests pass, not yet on
    `dev`: being written up, then pushed in one commit.
  - **Touched in 37-player.html:** `splitPlayRange` and `openFilePlayer`
    (each loses its line that paused Playing); the apps' own player:
    `iosNativeElement` (the wrapped `play`), the new `iosNativeOver`, one
    call to it in `iosNativeSync` and in `iosNativeSnapshot`,
    `iosNativeTick`'s idle test, three fields of `iosNative`. Nothing in
    `activateItem`, `togglePlay`, the previews' own code, sync or redraws.
  - **Other files:** help/100 Setup.md (one phrase; help.json and the
    built-in Help made again), tests/mainplays.js (new), iosnative.js,
    debug-hooks.js (at its end), topics.txt, README.md; docs/notes/playback.md
    and import-and-files.md, NOTES.md (one standing decision), the end of
    docs/history/2.17.md.
  - **Shell:** branch `previews-over`, from `desktop`: the Swift and Kotlin
    players (`over`), ios_native.rs, native-audio/src/lib.rs. Both compile
    on GitHub. Not pushed to `desktop` (that starts a build) till kr37 says.
  - **Left:** the write-up, the push, kr37's trial on the iPad and the Pixel.
  - `check-previews-over` was for that compiling only; can be deleted.
- **Merged into `desktop`:** #97, shell 2.17.7, 1 Jan: the stability
  audit's shell fixes, tried well on the Pixel and the iPad.
- **Released:** #100, page 2.17.037, 1 Jan: the page sticking while files
  arrive (.035; tried on kr37's Surface and iPad), Play undone after a
  stall (.036), receiving with no network (.037). Before it: #99, .034:
  the top bar, open menus; #98, .031: the two audits' page fixes
  (sync.php changed in .020); #96, page 2.17.014, 31 Dec: details travel alone
  (2.17.003 to .007, desktop/PLAN-details-alone.md: a title, artist,
  album, number or picture changed is no new revision, so no recording
  is sent, and a folder library writes what comes into its own files),
  a followed library let go of its offering (.013), and the data-safety
  audit's fixes 1 to 4, after kr37's trial on his Mac and Surface.
- **Builds** (Releases page): 127m (page 2.15.010, shell 2.15.1) follows
  `main` and is on the public home page since 28 Dec; kr37, 29 Dec: "127m
  works on all devices". 134m (page 2.17.002, shell 2.17.0, for dragging
  out and Copy) was started 30 Dec at kr37's word; it isn't on the home
  page until he runs "Desktop app on the home page". The test site offers 133d (shell
  2.17.0). The
  shell's log is docs/history/shell.md on `desktop`.
- **Branches not merged:** `wifitest`, `driveshare` (test pages), `chat`
  and `ffmpeg-nosimd` (old); nothing waits on them. Wholly merged, so they
  can be deleted: `gentler-fetch`, `site-move`, `pujaplayer` and the two
  `claude/project-thread-…`. Tag `ios-archive` keeps the old `ios` step by
  step.

## Next

Agreed work. kr37 orders and numbers these.

- The page's background work (kr37, 26 Nov; desktop/AUDIT-timing.md): all
  fifteen fixes are built, the last on 12 Dec (2.9.055). **Left:** the
  notice board's safety net looks every 30 s while something waits and
  logs a report it was never given ("the notice board wasn't told: …" in
  the background log). kr37, 12 Dec: "if the log seems clean, first make
  the net less frequent and then maybe remove it". Look for that line in
  reports and device logs; each one is a missing `boardSay` to fix.
  **Looked 28 Dec** (272 reports): none since 21 Dec. The last is report
  2026-12-23-200808-6db984 (an iPhone, Safari installed, 2.12.004, 21 Dec
  10:28 PM): playing stopped with the screen off and nothing said it, as
  "screen-off syncing couldn't start: NotAllowedError" was logged (the
  phone had taken the sound?). Not found by reading; the net stays.
  [2.9 · 2.9.055; docs/notes/screens.md, "Redraws"]

#1. **The App Store and Google Play** (kr37, 22 Dec): the iPhone and iPad app and the Android app, both built from `desktop` and on kr37's devices; the features that needed shell changes are in (shell 2.15). Store copies always follow Released, with no "Version to follow" (kr37, 29 Dec; shell 2.15.2). Next, kr37's: the Play account and its 14-day closed test (12+ testers), the App Store record, the export-compliance answer (the iOS app uses Apple's own encryption since shell 2.15.2), the listing's texts (desktop/STORE-LISTING.md), release signing, Play's certificate in assetlinks.json. [desktop/PLAN-stores.md]

(Not numbered yet.) **Offerings over local Wi-Fi ("Nearby"), what's left** (built and released, #84 and #93): "What it holds…" on its rows (the picker, as on a cloud offering's); giving while another library is open, a bigger job that would make a followed one much more often reachable (kr37 met it 28 Dec; his to decide, "not this moment"). [desktop/PLAN-nearby.md, "Step 2, as built", "Decided"]

(Not numbered yet.) **A new audit: data safety first, then stability** (kr37, 26 and 30 Dec 2026): both parts are written (31 Dec), desktop/AUDIT-data-safety.md and desktop/AUDIT-stability.md. What's left: "For kr37", below. [2.17 · 31 Dec, both entries]

(Not numbered yet.) **Free up space, what's left** (kr37, 17 and 26 Dec 2026; Undo's kept files done in 2.14.022): converted tracks' kept originals and audio not in the library on the same page (both are on Library cleanup now); in a folder library, the files already on the waiting list (`FILES_GRACE_MS`). [docs/notes/history-and-undo.md]

(Not numbered yet.) **Are the details inside the files, always?** (kr37, 30 Dec 2026: "with the aim to keep the files that people could pull from Explorer always up to date, but checking what the implications of that are, since we avoided that for certain circumstances"). Known places where a file's own details aren't the library's: a recording used in place (an edit to one says so and offers Copy or Move, 2.15.028); over 256 MB in WebKit's browser storage (`BIG_REWRITE_BYTES`; in the apps only an Ogg or a WebM, since 2.15.026); kinds with no writer (raw AAC). Look for others. For files that lack details already there is Check library's eleventh step (2.15.020), run by hand. Since 2.17.006 a folder library's files follow what other devices change, with no recording sent (desktop/PLAN-details-alone.md); not in a browser's storage, and not for files a device had before it joined (Check library's step). [docs/notes/import-and-files.md, "Tags"]


## For kr37: to do, to try, to decide

- **The data-safety audit, part 1** (31 Dec): desktop/AUDIT-data-safety.md.
  Built: fixes 1 to 3 (`main`, #95), 4 (2.17.014), 8 to 11, 16, 5, 15
  and 14 (2.17.015 to .021). Left: 13 (the shell's), and 15's second
  half (old recordings' prints; a disagreement said and settled), once
  no device is on a page before 2.17.020. Tried by kr37, 31 Dec, well.
  [2.17 · 31 Dec, "The data-safety audit, part 1"]
- **The audit, part 2: stability** (31 Dec): desktop/AUDIT-stability.md.
  kr37, 1 Jan: build them all. Built: 1 to 4 in the shell (#97), 4 to
  9 in the page (2.17.025, .026). Left from 6:
  sending (.028) untried on a real host, Drive, the iPad. [2.17 · 31 Dec, "The stability audit, part 2"]
- **Tests that fail on `dev`** (GitHub, 1 and 2 Jan): endwatch,
  pausesync there, once; here `meet`, `dragout` now and then. On `main`
  too: WebKit `importlog`, `detailsafe`, `playaddr`, `readagain`;
  Firefox `drive`, `follow`. [2.17 · 2 Jan 2027, "Before #98"]
- The Wi-Fi share audit's fixes (2.13.005 to 2.13.014; released, #83,
  its big files and sync.php 2.13.012 tried by kr37 on 24 Dec).
  To try (build 118d, F13): the Mac app left behind other windows for
  an evening still syncs (its log has rounds all through).
  [2.13 · 23 Dec, "The Wi-Fi share: the audit of the connection"]

- To try, 2.15.024: Check library's last check alone, on a library of one's
  own kept as files, then on a shared one (nothing is sent since 2.17.005:
  each device runs its own). [2.15 · 2.15.020, 2.15.024]
- Details travel alone (2.17.001 to .006, on `dev`; sync.php 2.17.005 on
  both sites since 30 Dec, kr37).
  Tried by kr37, 30 Dec, renames between the Mac app and an iPad in a
  Drive library: only the details went, and the Mac wrote its file
  (report 2026-12-31-025719-99d1ca). **To try** still: a picture; a recording over 48 MB sent
  from two devices at once; Drive and pCloud, which no test reaches.
  **To decide:** step 5, the other kinds' sound (nothing in sync would use
  it: a shared library holds only MP3 and M4A); whether a device in a
  browser's storage stops writing its own edits into its files too; the
  folder search's 128 KB read per file found, on a slow line.
  [desktop/PLAN-details-alone.md; 2.17 · 2.17.001 to 2.17.006]
- To try, 2.15.028, an app: edit a track used in place, then OK, Copy and
  Move in turn. And edit the track that's playing, close PujaPlayer, open it:
  half a minute later its file has the edit, unless it's the current track
  still. [2.15 · 2.15.028]
- To try, 2.15.026, an app: rename a recording over 256 MB; a few seconds
  later its file (Show in Finder or Explorer) has the new title. In a shared
  library it's sent again whole. [2.15 · 2.15.026]
- To try, 2.15.018, the Windows app on the test channel: split a track, then
  Show in Explorer on a piece, and drag it into iTunes: its name, artist,
  album, number and picture come with it. An MP3 first; iTunes may show
  nothing for a WAV. [2.15 · 2.15.018]
- To try, pCloud in the apps (it works on every kind of device he has,
  28 Dec): PujaPlayer unlinked in the pCloud account (does signing in again
  give the same folder?), Deny on pCloud's page (it shows again after the
  unlink), a VPN. [desktop/PLAN-pcloud.md]
- To try: "Version to follow"'s restart on the Mac, and its closing on the
  iPad and Android (Windows works both ways, 28 Dec). [2.15 · 2.15.004]
- To try, 2.15.015, the old iPad (Safari 16.6): the big .37p again, into a
  new library. If it stops: the dialog, Reopen PujaPlayer, Carry on, or
  Delete what came in. Its log now says how much each try got through. [2.15 · 2.15.013]
- To try, 2.15.019: Duplicates, with a copy that has no audio on the
  device: the one with audio is kept, and takes what it lacks from the
  others; and with copies in different formats. [2.15 · 2.15.019, 2.15.023]
- To try, 2.15.011 on the test site: three devices take one offering from
  the real Google, and what their logs say of the waits. One device so
  far (kr37's iPad, 30 Dec, 51 tracks): refused twice, everything in
  after 52 minutes, a hold ending 13 to 17 minutes after it began. Still
  to see: several devices at once, and the apps' artwork after 2.17.008.
  [2.15 · 2.15.011; desktop/PLAN-sharing.md, "Open"]
- To try, a phone or the iPad app: a track whose recording isn't there yet
  is waited at, never passed by. [2.14 · 2.14.037]
- To send, if wanted: docs/DRAFT-pcloud-request.md, a note to pCloud's
  developers. The apps have pCloud without it (2.15.001), so it would now
  be only for browsers, and says otherwise: to be reworded first.

- To see at Play's closed test (shell 2.14.5; `bmgr` did, 26 Dec): a
  phone-to-phone copy and Google's backup carry a library's records.
  [2.14 · 2.14.017]
- To try (2.14.011), the iPad app at 130%: a dialog in the middle, and
  the text sharp. [2.14 · 2.14.011]
- To try, the iPad and Android apps (2.13.020–021): a removed library's
  folder shown in Files, and Find a library folder… there.
  [2.13 · 2.13.020, 2.13.021]
- To try: an https offering link opening the phone and tablet apps. On
  27 Dec one tapped in WhatsApp on the iPad opened Safari, though
  `.well-known/` names the app (report 2026-12-27-132506-9be549; pasted
  into the app, it worked). And "Open in the PujaPlayer app", the app
  closed and open. [2.12 · 2.12.001]
- To try: an iPhone taking an offering from Google Drive. To decide:
  whether to say when recordings stop coming. [2.11 · 2.11.037–2.11.044]

- To try: in a shared library, a stick used in place, then out at a
  start: asked once to fetch its tracks; Not now isn't asked again.
  [2.9 · 2.9.080]
- To try: Copy to another library from a Drive library with tracks still
  coming: asked first (a Stop, take them out, or leave out those
  playlists). [2.9 · 2.9.081]
- To try: Move from a folder with copies of the library's tracks and a
  file of yours: the review says what goes, the summary what went and
  what stayed. With 2.14.042 too. [2.10 · 2.10.000, 2.10.004]

- To try (2.9.060): nothing should look different. In a shared library, a
  track deleted on one device is no longer kept by another just because
  that one had measured its loudness or length meanwhile; a device that
  leaves with tracks it never sent, the others stop waiting for them.
  [2.9 · 2.9.060]
- To try on Heruka's iPad (iPadOS 16.6; kr37 will): converting a long
  recording, 3–4 hours, from Library cleanup, since 2.9.050 lets every
  browser convert up to 4 hours by itself, on the strength of kr37's newer
  iPad (report 2026-12-11-193853-433c16). [import-and-files.md, "Long
  recordings"; 2.9 · 2.9.050]
- To try (2.14.042): Import while another import is under way (looking
  through, at its review, being brought in) says so, and Show it brings
  it back. [2.14 · 2.14.042]

- Copy to another library into the Drive library again: it
  says how many were given their audio or artwork from here, and the Drive
  library's sync log says they weren't downloaded. [2.9 · 2.9.001]

- To try again, kp's iPhone (it failed on 2.13.034, report
  2026-12-27-091221-44107f; kr37 has tried Personal with WhatsApp, 28 Dec): on 2.15.010,
  set to Personal, WhatsApp plays and records messages while PujaPlayer is
  paused. [2.15 · 2.15.002]
- To try, an iPhone: the Home Screen app keeps the choices made in Safari.
  [2.5 · 2.5.051]
- To try, IKRC's old MacBook: converting while playing. Only if it shows
  "the window didn't respond" is the audit's fix 17 needed.
  [2.5 · 20 Nov, "The audit of every place"]
- To decide: whether the old name ever changes on people's disks and
  Drives ("37 Player's own files", "37 Player – …"; recommended: no). kr37's
  own idea for the first was "Database". [2.11.006]

## Fixes and small changes

- **A file save dialog for Settings → Backups → Back up now** (kr37,
  1 Jan 2027). In the Mac app the file lands in Downloads unasked (a
  download, `downloadBlob`; Exports too); kr37 took "Choose a folder…"
  under Check my backup files for where it saves. The shell's to ask
  (as `saveOutOnAndroid` does on Android). [backups.md, "Backups by hand"]
- A report from a computer's app says "in a browser tab" and no shell
  version (`setupEnvironment` names only the phone and tablet apps; still
  so on 28 Dec, report 2026-12-29-054015-9ae0a1). kr37 sent one titled
  "version?" to learn his Mac app's, report 2026-12-27-160032-e9eec3.
- A Home Screen app from an iPad's Safari 16.6 is offered the name "37
  Player" (kr37, report 2026-12-30-052620-61428f). Likely the manifest
  built into the page, which still has it. [platforms.md]
- The first run on a phone or tablet asks "Do you use Google Drive?"; it
  should ask about a shared library (kr37, report 2026-12-30-051806-18c355;
  `sgSafeStep` and its two buttons, nine languages).
- Help 128 says Undo keeps "the last 30" changes; it keeps 36 hours of
  them, however many. [docs/notes/history-and-undo.md]
- **Still 37-player.html** in the repository and in a backup folder
  (platforms.md, "The site's address"). Not asked.
- **A recording deleted in Finder or Files isn't noticed** (found by
  reading the code, 25 Dec 2026; not tried): in a library kept as a
  folder, `storedAudioIds` lists the tracks' .json records, not the
  recordings, so `sharedFindAbsentAudio` counts it as here and Sync now
  doesn't fetch it again, though its comment says it repairs "a file
  deleted from the folder"; an import's review doesn't say it's missing
  either. Library cleanup's Missing audio does look at the file.
- **WebKit refuses one read of a stored recording past about 100 MB**
  (macOS 27.3; platforms.md, "WebKit, everywhere it runs"). Receiving is
  fixed (2.13.005). **Put off** (kr37, 23 Dec: "Maybe we just put those
  off for the future. We can put them off again."): the other places
  that read a whole stored recording at once, which would fail the same
  way there for a file that size: measuring and analysing
  (`measureAudio`, `decodeBlobToBuffer`, `measureTrackLoudness`), the
  Splitter (`splitByDecoding`, `splitFineAnalysis`), details written
  into a music export's files (`buildMusicEntries`; the export's own
  read is done, 2.17.024), a repair (`repairDamagedAudio`),
  and naming a format's fault (`describeFormatProblem`). Not looked at
  one by one: some may already be kept from big files by their own
  limits. [2.13 · 2.13.005]
- **The desktop app's folder look-through reads every picture** under
  64 MB as it goes (`placeFileAt`, for covers): a folder of images is
  slow. One per folder can be a cover. Found 19 Dec (2.11.030).
- **opusgain fails in WebKit** (GitHub's engines run, 19 Dec, runs
  50531313836 and 50533246474): the Ogg copy with its header gain raised
  decodes 6.02 dB louder but its player gets "stuck"; the original plays.
  The same from an app page as from a blank one, so not the page; it
  passed in Linux's WebKit on 29 Nov. The test page's Opus way, not the
  app's playback. [testing.md; 2.8, "Opus on the test page"]

- **The version banner, once windows from before the guard are gone**
  (kr37, 19 Dec 2026; 2.11.019): a few months after one window at a time
  reaches `main`, take out `versionAnnounceStart`, `newerVersionElsewhere`,
  `showNewerVersionBanner`, the strings `newerVersionOpen` and `reloadBtn`,
  twowin and `old.html`, as 2.11.018 did once ("the version announcement
  goes"). [libraries.md, "One window at a time"]

- **A .37p opened from Files on the iPad** (the computers' apps open one from shell 2.15.0): after the first store version (kr37, 28 Dec); about a day with the iPad at hand. Not Android. [2.15 · 2.15.000]

- **History doesn't show every kind of change** (report
  2026-12-11-155356-e24bb4, kr37: "a possible to-do for later"): Check
  library updating the dates on all files, and audio arriving for tracks
  that had never received it from the shared library (another device
  hadn't sent it), are in Undo's history but the History page has no way
  to show them. [history-and-undo.md]
- **The Pixel's libraries out of reach** (kr37's Pixel, page 2.8.011,
  4 Dec; reports 2026-12-04-173120, -174128). After What's on this device
  cleared about 14 GB while playing and transferring, and a switch to a
  library kept in a folder on the phone, every start waited forever at
  the folder check. Ways out built in 2.8.033 (fixes 2–4). Still to do:
  1. Apply with ~2000 tracks cleared: what it does, and keeping it from
     swamping storage while playing and transferring. [docs/notes/sync.md;
     2.8 · 2.8.033]
- Deleting a track should stop the work on it (its upload, its
  conversion). kr37, 17 Nov. [2.5 · 17 Nov, "From kr37's tests on his new Mac"]
- Memory at a start (783 MB, briefly 1.2 GB), and the start reading the
  waveforms before drawing anything. [same entry; 2.5 · 18 Nov,
  "Waveforms, the start"]
- Stop during an import only takes effect between files. [same entry]
- Joining's "the shared library's copy never reached the server; this
  device's is kept and sent" (`sharedReconcileAudio`, case 2) guesses with
  no wait, as 2.4.002 did: keep the shared library's, and list this
  device's copy on the sync cleanup page. Found 9 Dec.
  [desktop/PLAN-sync-cleanup.md, "Automatic remedies"]
- A folder library still takes a file of exactly the size listed when the
  shared library has no copy to compare it with
  (`sharedLinkKeptRecordings`; with a copy there it is compared, 2.17.004):
  for the sync cleanup page to show. Found 9 Dec.
  [desktop/PLAN-sync-cleanup.md, "Automatic remedies"]
- Google Drive full: small changes should keep flowing when only big files
  can't go. [1.x · 1.4.140]
- **Engine tests, not yet known** (each passes in Chrome; the whole run of
  28 Dec found no fault of the page's): silenceshell in WebKit; drive in
  Firefox; by chance, conv, stoplock and bridge3 in WebKit and sleptwatch
  in Firefox. [docs/notes/testing.md, "Not yet known"]
- The first run's "Keeping it safe" step: the choices named for what they
  are, and a way back after "No". kr37, 26 Nov. [2.6-2.7 · 26 Nov]
- MP3s are turned up without Web Audio; Opus, WAV, AIFF and AAC still go
  through it. [2.8 · 29 Nov, "Loudness without Web Audio"]
- Whole files still pass through the page in exports, the Splitter and
  "Check stored files". [2.5 · 2.5.035, "Less of a recording in memory"]
- Play it now (a file opened with PujaPlayer): an MP3 may not seek
  correctly. kr37, 20 Nov. [2.5 · 20 Nov, "The silent WebM, settled"]
- History: a way to jump to a date in a long list; a track moved to
  another artist reads as a renamed artist. [2.5 · 14 Nov, "History redesign"]
- Edit several tracks at once on Edit Playlists (column B). kr37, 20 Nov.
  [2.5 · 20 Nov]
- More in the rows' ⋯ menus (2.9.064): Convert, Check for duplicates,
  "Send this file with feedback"; Show in Finder / Explorer (in a track's
  menu from 2.15.000) for a folder, an album or a playlist too.
  kr37, 17–20 Nov and 13 Dec. [2.5 · 17 Nov, 18 Nov, 20 Nov; 2.9 · 2.9.064]
- Very small windows keep play/pause, the track and next. kr37, 6 Nov.
  [1.x · 6 Nov]
- A watermark when Library's Show hides the rest of the library. kr37,
  7 Nov. [2.0-2.4 · 7 Nov]
- Edit Playlists: sort column B by track number or title; arrange column A
  alphabetically. [list 11 Nov]
- Reconsider converting WAV to MP3 by default in a library used in place.
  [2.0-2.4 · 8 Nov, "From the Mac mini"; list 11 Nov]
- wry: issue #1822's fix (pull request #1988) is in wry's `dev` since
  13 Dec, not yet in a release (the newest is 0.58.2, looked 28 Dec). When
  it's out: Tauri 2.13 or later (2.13.1 is out; the shell has 2.12.5, wry
  0.57.1), the vendored wry made the new release, and our change 1 dropped.
  Changes 2 and 3 (the picker as a sheet, big body reads; shell 2.8.1) are
  offered from kr37's fork as issue #2002 and pull request #2001, both
  open, so `desktop/vendor/wry` stays until they are in. The commits aren't
  signed, which wry's guidelines ask for; sign them on the MacBook if a
  maintainer asks. [2.5 · 20 Nov, "Upstream"; docs/notes/desktop-app.md]

## Big features

- **A big file converted by a computer in the library** (kr37, 11 Dec,
  "Cleanup 9p": "I do like the Bigger option"). When the device that
  imports a big file can't or shouldn't convert it (a phone or tablet; one
  where converting failed or stopped PujaPlayer), it goes up to the shared
  library marked as waiting to be converted, and one computer in the
  library (a desktop app, or a computer's browser within its 1.1 GB)
  claims it and converts it, so only one new version is ever sent. An
  exception to the 20 Nov rule (sync.md, "A shared library holds only what
  plays everywhere": the importing device converts; receiving devices
  aren't asked, since they can't tell what others can play, several
  converting would each send a version, and they're often unwatched
  playback machines), which a claim by one computer answers. Open: how a
  claim is made and given up (a computer that goes away mid-way), what
  phones and tablets do with the big file meanwhile (an iPad can receive
  one since 2.9.049, report 2026-12-11-195503-208624), and what the person is told.
  [sync.md, import-and-files.md]
- **A sync cleanup page** (kr37, 9 Dec: "only the user really knows (or
  might know)"): a section of Settings, reached by a Fix… link on each red
  sync notice, that says what's known (who saved it, when that device was
  last heard from, this device's copy) and offers choices: Send my copy,
  Find or replace, Stop waiting (13 Nov's design, folded in), Delete
  everywhere. With it: the earlier recording played meanwhile,
  automatically, on a device with no copy (kr37, 9 Dec); telling devices
  with one name apart. Questions for kr37 at its end.
  [desktop/PLAN-sync-cleanup.md]
- **What's left of 31 Oct's sharing plan** (links are offerings, Mirror is
  Receive updates only, periodic work is in `housekeeping`: all built): a
  link opening a "Try out" tab filled with it (kr37, 5 Dec); a daily Drive
  tidy by one device, and the space of several Drive libraries in one
  place. [docs/notes/google-drive.md and sync.md, "Agreed, not built"]
- **Use in place in Chrome and Edge.** Agreed 14 Nov, not built; to check
  on real machines first. [2.5 · 14 Nov; docs/notes/libraries.md]
- **Help for each screen,** and on-screen guidance for a newcomer (Edit
  Playlists' columns). kr37, 6 Nov. [1.x · 6 Nov; 1.x · "First-time guidance"]
- **Shared Library Management inside PujaPlayer** (what `sync.php list` and
  `cleanup` do). kr37, 7 Nov. [2.0-2.4 · 7 Nov; list 11 Nov]
- **Droplet shares behind a switch in All settings,** Google Drive the one
  offered. [desktop/PLAN-protections.md, "Later"]
- **A droplet library's storage filling up:** a quota and a warning
  (Drive's part is built). kr37, 30 Oct. [1.x · 30 Oct]
- **Playing controls:** arrow keys seek, a chooser for the jump's
  length. [list 11 Nov]
- **A magnifier on Playing's waveform seekbar.** [list 11 Nov]
- **In-playlist loudness:** set the loudness of any track in a playlist,
  applying only within that playlist (its other playlists keep the
  track's own). kr37, 8 Dec: "though it might not be so big".

## Ideas, not decided

- Converting a recording of hours with less memory. kr37, 1 Jan 2027:
  no intention now. [platforms.md, "Memory and long recordings"]
- From a .37p, only its recordings, waveforms and pictures, no playlists
  (Merge brings both). kr37, 18 Dec. [2.11.007]
- **The apps first, the browser to try it out:** put aside until the
  stores approve (kr37, 28 Dec); a skeleton. [desktop/PLAN-two-modes.md]
- Other storage for shared libraries: Dropbox; iCloud and MEGA put
  aside. [1.x · 20 Oct, "Other storage"; desktop/RESEARCH-icloud-mega.md]
- A QR join code. [1.x · "Sync"]
- Whether, and how, the desktop app encourages a backup or a shared
  library. kr37, 7 Nov. [2.0-2.4 · 7 Nov; list 11 Nov]
- Playlists kept as folders of files on disk: an export that writes them
  so. [list 11 Nov]

## Conversation to-dos

Where a conversation leaves what it didn't get to: dumped here under its
name, not sorted. kr37 or a later session moves each line up into a
section above, or deletes it.

    ### <the conversation's name> (date)
    - …

### Menus that closed as files arrived (1 Jan 2027)
- **A picture's kind is lost in a shared library** (found in report
  2027-01-02-012603-67d617; kr37: "don't do the artwork yet"): stored as
  octet-stream, so Split and Stitch label it so and iTunes shows none.
  Label it on arrival as the sound is (`typedAudioBlob`); Split and Stitch
  look at the bytes (as `libraryArtworkFor`); Drive's uploads and sync.php
  could say it too. Made pieces stay.

### Cleanup 9p (11 Dec 2026)
- **Big files on a phone or tablet, the import's side** (agreed with kr37,
  not built; converting big files on an iPad works, report
  2026-12-11-193853-433c16, so the wording can be calm): a warning in the
  import's review before anything is stored, naming the big files, that
  they might be better converted on another device (or imported and
  converted on another device, in a shared library); if imported anyway, a
  dialog at the end: imported, now converting them to smaller files to save
  space on this device, so the library isn't put at risk if it runs short;
  if PujaPlayer closes meanwhile, just open it again (OK / Cancel; "right
  then" means as soon as nothing plays). The next start, after a
  conversion that ended PujaPlayer, says so and that the file was left as
  it is (Library cleanup can try again). On a phone or tablet, after such
  a conversion, the original isn't kept and "Keep the originals?" isn't
  asked. On a computer's browser, one quiet line in the review, without
  "with a warning" (kr37: "why scare them twice?"). With 2.9.050's 4
  hours, "big" means long. kr37 rejected a backup as the protection: on a
  full device it only takes more space.
- **A big file that couldn't be converted, or was cancelled, on a phone
  or tablet in a shared library:** send it up as it is, to protect the
  track, or hold it back? Leaning to send (kr37: "if it can handle the
  WAV, why wouldn't it send some version of that audio track up?"), and
  with the "Bigger option" (Big features) a computer converts it.

### Cleanup 9m (10 Dec 2026)
- Check library's stage 2 (`checkStoredFiles`) reads every file whole:
  long on a big folder library. Could it read less?
- The M6's 2,813 newly dated tracks: do the Pixel and HKBC get the dates?


## Still open? (for kr37 to say)

Found in older notes with nothing later that settles them. Not checked on
a device since. Delete what's done or no longer wanted; the rest moves up.

- A warning on every device when no device has backed up the shared
  library for about 7 days. [1.x · 24 Oct, "Left from 24 Oct 2026"]
- The Linux app's page process aborting inside GStreamer (the T470,
  28 Nov): not reproduced here; his WebKitGTK and GStreamer versions and
  the abort's own message were asked for. Since shell 2.7.14 the window
  reloads and the log says so. [docs/history/shell.md on `desktop`,
  "Shell 2.7.14"]
- The not-loaded guard and the storage watchdog, on a full iPad.
  [1.x · 23 Oct, "Next conversation"]
- A sync in airplane mode tried each remaining file in turn, quickly.
  [list 11 Nov]
- The rest of desktop/TODO-2026-11-11.md: its lines without a "Done" or
  "Fixed" have been brought in above; the long accounts under "New library
  joining process" and "Making a good plan" led to
  desktop/PLAN-library-backups-sync.md and weren't gone through line by
  line.

### Audit data safety, then stability (31 Dec)
- Report 2026-12-31-213923-ec4edc: a library let go of its offering and
  joined to the giver's shared library keeps both of each playlist the
  offering had left tracks out of (those with no recording).
- `conv` in WebKit hung once at its import (#96's first run, fine run
  again): not explained.
