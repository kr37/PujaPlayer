# Audit: stability (part 2 of the new audit)

A report for kr37's review, 31 December 2026. **Nothing in the page or the
shell was changed.** One measuring script was added
(`tests/safety/noanswer.js`). The list of fixes is at the end, for kr37 to
choose from. Part 1 is desktop/AUDIT-data-safety.md.

Read against:

- `dev` at cf743b2: page 2.17.012, which is the ce7d0b1 that part 1 read
  plus part 1's fixes 1 to 3 and nothing else.
- The shell on `desktop` at b5e85bd (shell 2.17.0): `lib.rs`, `watch.rs`,
  `ios_native.rs`, `fileserver.rs`, `spare.rs`, the two players
  (`native-audio/ios/…/NativeAudioPlugin.swift`,
  `native-audio/android/…/NativeAudioPlugin.kt`), `MainActivity.kt`, the
  Android manifests, and the vendored wry's Android web view client.
- Media3 1.8.0's own source (the Android player's library), for one
  question: how long its service stays in the foreground after a pause.
- kr37's three devices, at his word ("The Pixel and iPad are connected";
  the card of 31 Dec, 00:47: Remote Control on the Mac to measure on the
  Mac, the iPad and the Pixel). Read only: each device's two logs, the
  systems' own records of how the app's processes ended, memory, and on
  the Pixel some timings with the app in front and nothing pressed.
  Nothing was played, no library was changed, and the Pixel's stay-awake
  setting was put back.

The question (TODO.md, "A new audit", 2): the changes since
desktop/AUDIT-timing.md (page 2.8.011; about 230 entries, 2.10 to 2.17) and
the iPad and Android apps, which no audit saw, against NOTES.md's eight
questions; starting with question 3, nothing waits forever.

## The short version

- **The page, by the measurements the timing audit left, is where it was
  or better.** Left alone it fires 12 or 13 timers a minute and is busy
  0.01 s a minute, as after that audit's last fix; a sync round that finds
  nothing new takes the same four requests. About 230 entries added no
  clock that runs when nothing happens.
- **On kr37's three devices the logs are clean.** Several days each, about
  3,700 lines: no wait for the library's lock, no save that failed or ran
  long, no slower route, no player that failed. The screen was drawn at
  the median 0.2 s after a start on the MacBook, 0.8 s on the iPad, 1.0 s
  on the Pixel. One press in all took over a second, and it was waiting
  for a recording that was still arriving.
- **Question 3 is in good order.** With each of the shell's file commands
  made silent in turn, a save says "Still saving" at 30 s and names the
  command in the log, Play says after 10 s that the storage isn't
  answering, the track in the player still plays, and everything picks up
  by itself when the answer comes. The app's player's questions all have
  their limits since 2.14.021; that limit acted once on kr37's iPad
  (29 Dec) and the page went on.
- **The findings are in the Android app, which is the youngest.** Two
  matter for a puja:
  - **S1. When Android ends the page's process, the app is ended too**,
    because nothing handles it. Seen once on the Pixel (30 Dec). Had it
    been playing, the sound would have stopped. The iPad and the
    computers reload the page and play on.
  - **S2. A stop, or a pause, of more than 10 minutes with the phone
    locked** leaves the app where Android may end it; the lock screen's
    Play then finds nothing. The iPad holds a stop without limit. From
    the code and Media3's. Tried 1 Jan 2027: the card itself leaves the
    lock screen after ten minutes; mended, "The fixes, for kr37 to choose from" 2.
- **The rest is small:** nothing on the iPad or Android records that the
  page's process ended (S3); the apps ask their player where it is twice
  a second whenever they're on screen (S4); the device's record is
  written whole each time a log line changes (S5); the page's memory
  reached 1.9 GB on the MacBook and 681 MB on the iPad in days when very
  long recordings were handled, and what took it isn't known (S6).
- **For the stores:** S1 is the one a store would notice, as a crash in
  Google Play's numbers, not in a reviewer's hands. Nothing found here
  would stop an App Store review.

## How to read this

Each finding says how I know it (the code, a measurement here, a device's
own record), how bad it would be, and how likely. "Measured" means run
here, in Chrome, through the tests' stand-in for the shell, or taken on
the device named. "From the code" means read, not run. Where a thing was
not tried on a device, it says so. The findings are numbered S1 to S7 so
they can't be taken for part 1's.

NOTES.md's questions, for reference: 1 playing is never interrupted; 2 a
press is answered at once; 3 nothing waits forever; 4 nothing waits and
checks; 5 quiet when idle; 6 nothing slow holds what others need; 7 a
freeze is noticed and logged; 8 simple.

## The findings

### S1. Android: when the system ends the page's process, the app is ended with it (questions 1 and 7)

The page runs in a process of its own, which Android may end when
memory is short, and which can also fail by itself (a page out of
memory in the middle of an import). Android then asks the app what to
do (`onRenderProcessGone`). An app that doesn't answer is ended.

- **How I know.** From the code: nothing in the shell answers it. The
  web view's client is the vendored wry's
  (`vendor/wry/src/android/kotlin/RustWebViewClient.kt`, 204 lines), and
  neither it nor `MainActivity.kt` has the method; a search of the whole
  `desktop` branch finds the name nowhere. `lib.rs` (line 781) handles
  the same event for the Mac and the iPad only
  (`on_web_content_process_terminate`: the page is reloaded), and for
  Windows and Linux in their own ways (`windows_page_watch`,
  `linux_page_watch`).
- **Seen on kr37's Pixel 6a, 30 Dec** (Android's own record of how the
  app's processes ended): the page's process ended for LOW_MEMORY at
  16:26:39, the app off screen since 10:31. The app itself went on, and
  ended by signal 9 at 19:27:57, in the foreground: the moment it was
  opened again. The page's log has a new start at 19:27:59. Nothing in
  either log says why, since the page that would write it was gone. The
  record doesn't say who sent the signal; this is the reading that fits,
  not a thing watched happen.
- **How bad.** For a library: nothing. Saves are finished within
  seconds of a change, and the place in the playlist is saved every 5 s.
  For a puja: the app's player lives in the app's process, so it stops
  with it, in the middle of a prayer. What kr37 saw on 30 Dec, if he
  noticed, was the app opening as if for the first time that day.
- **How likely.** While playing, low: an app that is playing holds its
  page's process at its own importance, so Android ends others first.
  The likelier road while playing is the page failing by itself: a large
  import, a conversion, the waveform of a very long recording (S6).
  While not playing, it happens: once in the Pixel's three days of
  records.
- **A store:** Google Play counts an app ended this way among its
  crashes, and shows the rate to people deciding whether to install.

### S2. Android: a stop or a pause of more than ten minutes, with the phone locked (questions 1 and 3)

The iPad's player keeps its engine running "without limit at a stop,
30 minutes after a pause or the playlist's end" (the Swift player's
notes, lines 29 to 32), so the lock screen's Play is always there. The
Android player has no such hold.

- **How I know.** From the code: on Android a stop is "a long silence
  held paused" (the Kotlin player's notes). The player's service is
  Media3's, which keeps a service in the foreground while it plays and
  for 10 minutes after a pause: `DEFAULT_FOREGROUND_SERVICE_TIMEOUT_MS =
  600_000`, "the default and maximum value" (Media3 1.8.0,
  `MediaSessionService.java`, lines 172 and 516). The plugin starts no
  foreground service of its own for the player (only `BusyService`, for
  imports and the like), and its wake lock is the player's own, held
  while it plays. After those 10 minutes the app is an ordinary app in
  the background: Android freezes it, and ends it when it wants the
  memory. That it does end this app in that state is in the Pixel's
  record (28 Dec, 23:59: LOW_MEMORY, in the background).
- **Tried on the Pixel 6a, 1 Jan 2027** (shell 2.15.5): at the tenth
  minute the card left the lock screen and the app was frozen, not
  ended, its place kept. Before the trial this said: Frozen, the app wakes at the lock screen's
  Play and goes on. Ended, it can't: the notification's Play has no
  player behind it. Whether the notification stays, and what its button
  then does, I haven't seen.
- **How bad.** The person unlocks the phone, opens PujaPlayer, and it
  starts afresh at the place it saved; nothing is lost but the moment.
  In a puja that moment is the one after a long recitation or a
  meditation.
- **How likely.** It needs a stop of over ten minutes and a phone that
  wants memory meanwhile. On a Pixel 6a with little else open, seldom.
  On an older phone, or one whose owner reads something else meanwhile,
  more.

### S3. On the iPad and Android nothing records that the page's process ended, or that the app didn't close normally (question 7)

- **How I know.** From the code: the shell's watch (`watch.rs`: the
  record `running.json`, the stalls, "didn't close normally", the count
  of the page's process ending) is started only on computers (`lib.rs`
  line 868, `#[cfg(desktop)]`). On the iPad the page is reloaded when
  its process ends, but `page_process_ended` finds no watch
  (`watch::get()` is `None`), so nothing is noted, and the "no loop"
  rule above it (the third end in two minutes leaves the page as it is)
  never acts there: it reloads every time. On the devices: the Pixel has
  no `running.json`.
- **How bad.** Nothing breaks. But a feedback report from an iPad or a
  phone can't show that the page was ended and reloaded, which is the
  first thing to know about "it went back to the start" or "the import
  stopped". And a page that dies at every start (a library too big for
  the device's memory) would reload without end, with a white screen
  between.
- **How likely.** The page's process ending on an iPad: now and then
  (iOS's own low-memory records of 26 and 27 Dec name PujaPlayer's page
  as the largest process, though another was ended; and one start on
  27 Dec came five minutes after the app left the screen with something
  playing, with nothing in the log to say what ended the page before
  it). The loop: not seen, and unlikely.

### S4. The apps ask their player where it is twice a second, playing or not (questions 4 and 5)

- **How I know.** From the code: `setInterval(iosNativeSync, 500)`
  (37-player.html, line 80134), which asks the shell (`p37_native_cmd`,
  "state") whenever the app is on screen, whether anything plays or is
  queued or not; each look also works out the playlist's key
  (`iosNativeKey`: every item, each looked up in the library). Off
  screen it's every 5 s. **Measured on the Pixel** (page 2.17.006, in
  front, nothing pressed, three minutes after two minutes' rest): the
  page's thread busy 4.63 s (2.6% of the time), 2.99 s of it script;
  5,300 writes by the app's process. The same page left alone in a
  browser is busy 0.01 s a minute (below).
- **How bad.** Battery, a little, next to a lit screen. It is the one
  place in the apps that waits and checks where the other side could
  tell: both players already know the moment anything changes.
- **How likely.** Always, in the two apps.

### S5. The device's record is written whole each time a log line changes (question 5)

- **How I know.** From the code: `DEVICE_MIRROR_KEYS` holds the two logs,
  and any change to one sends all nine values to the shell a second
  later (`deviceMirrorSend`), which writes `device.json`. A repeated
  line ("checked: nothing new …, 24 times, the last at …") changes its
  count in place, which is a change. **Measured:** the MacBook, screen
  locked, nobody using it: `device.json` (216 KB) written twice in three
  minutes, its size unchanged, and its log showing one check of the
  shared library every three minutes. The Pixel, in front: once in three
  minutes (154 KB), and its backup beside it.
- **How bad.** About 100 MB a day written by an app doing nothing, on a
  computer left on. No harm to an SSD; it's noise in the device's own
  figures (the iPad's, S7).
- **How likely.** Always, in every app.

### S6. The page's memory: 1.9 GB at its highest on the MacBook, 681 MB on the iPad (questions 1 and 6)

- **How I know.** Measured on the devices, not explained. The MacBook's
  page process: 694 MB charged to it at 1:50 AM, **1.9 GB at its
  highest** since 3:22 PM the day before, 1.0 GB of what it held being
  WebKit's own memory for the page. That day its log has a recording of
  255:47 (1.26 GB) replaced, analysed ("waveform and loudness of a
  255:47 recording, a piece at a time, took 14 s") and sent. The iPad:
  iOS's low-memory records of 26 Dec (PujaPlayer's page the largest
  process: 253 MB then, **681 MB at its highest**) and 27 Dec (139 MB,
  189 MB). In neither was PujaPlayer or its page the one ended.
- **What isn't known.** Which step takes the memory. The steps are
  written to work a piece at a time (`DiskBlob`, `JoinedBlob`,
  `tests/desktopmem.js`), and none of them should hold a recording
  whole.
- **How bad.** On the MacBook, nothing. On an iPad Air with 3 GB, a page
  that reached what the MacBook's did would be ended by iOS: the page
  reloads, the app's player plays on (that part works), and an import or
  a conversion under way starts again. On Android it is S1.
- **How likely.** Only with recordings of hours. kr37's teachings are
  that.
- **Measured since, 1 Jan 2027** (fix 6): the Mac app built apart, under
  an ID and folders of its own beside kr37's, page 2.17.024 and shell
  2.17.0, a folder library, recordings of 255:47 (an MP3 of 368 MB, two
  mono WAVs of 1,354 MB), each step driven by a script in the page and
  the page's process sampled twice a second. In MB: the page before, at
  its highest, a minute after; seconds.

  | Step | Before | Highest | After | s |
  |---|---|---|---|---|
  | An empty library | 80 | 80 | 125 | 8 |
  | Import the MP3, its waveform, loudness and print | 97 | 191 | 128 | 89 |
  | Import the WAV, the same | 107 | 164 | 116 | 118 |
  | Play, seek, play, stop | 116 | 140 | 125 | 68 |
  | Title and album changed | 126 | 165 | 127 | 11 |
  | Those written into the WAV | 127 | 146 | 128 | 20 |
  | The WAV replaced with another | 129 | 405 | 160 | 79 |
  | **Back up now (1.6 GB)** | 160 | **1,413** | 143 | 28 |
  | **Shared, everything sent (1.7 GB)** | 102 | 394 | 90 | 33 |
  | **The WAV converted to MP3** (measured again 1 Jan, below: 1,736) | 77 | **911** | about 100 | 620 |

  The app's own process never passed 77 MB. WebKit's network process
  stayed under 90 MB but in sending (18 to 889, and 888 a minute later)
  and for 25 s at the end of converting (375). What holds it:
  - **The backup:** `blobCrc32`, through the one stream of
    `blobReadThrough`. WebKit doesn't let go of a stream's reads while
    it runs, so the page grows to the recording's size (that call alone:
    1,364 MB; `realBlob` alone: 236 MB). Freed some 44 s after. The same
    checksum read in slices of 8 MB: 152 MB. A longer recording would go
    higher, which may be kr37's 1.9 GB; not shown. **Fixed, 2.17.026,**
    and measured again in the same app: 139 MB at its highest, the
    backup's file whole byte for byte.
  - **Sending:** each 16 MB piece handed to `fetchWithLimits` as a Blob
    leaves about 8.4 MB in the network process, kept until the app is
    quit. The same pieces sent by a plain `fetch` leave almost nothing,
    and so does `fetchWithLimits` given bytes. It comes with the answer
    that function wraps again; which line, not found. Against the tests'
    server on the Mac, not a real host. **Not fixed.** 2.17.026 sent
    each piece as bytes, on a trial of 40 pieces in 5 s that had stayed
    at 96 MB. Measured whole, the same 1.7 GB then took the page itself
    to 2,369 MB (the bytes aren't let go while the sending runs), the
    network process at 108 MB at most and 8 MB after; everything arrived
    whole. Worse for an iPad than what it replaced, so it was taken out
    in 2.17.027. **Fixed, 2.17.028,** another way, each way first tried
    on the whole 1.7 GB from a freshly started app (MB: before, highest,
    a minute after, five minutes after):

    | Way | Page | Network process |
    |---|---|---|
    | As it was (2.17.027) | 76 / 202 / 76 / 77 | 6 / 866 / 866 / 866 |
    | Bytes (2.17.026) | 77 / 2,427 / 2,266 / – | 6 / 107 / 6 / – |
    | The browser's own answer for a file sent | 77 / 203 / 76 / 76 | 6 / 141 / 6 / 6 |
    | The wrapped answer read to its end, its reader cancelled | 77 / 203 / 76 / 76 | 6 / 921 / 891 / 890 |
    | One 16 MB buffer used again for the bytes | 76 / 292 / 110 / 110 | 6 / 73 / 6 / 6 |
    | **The answer read whole, handed on as a plain Response** | 77 / 203 / 76 / 76 | 6 / 174 / 18 / 18 |

    The last is what 2.17.028 does in WebKit (`fetchWithLimits`, for a
    file or piece sent): it keeps the 60 s limit on an answer that
    stalls (tried in the app: given up after 60.2 s, said in the log),
    which the browser's own answer would lose. With it in the page, the
    1.7 GB shared for real: the page 89 / 145 / 91 / 91, the network
    process 33 / 169 / 34 / 33. And files sent whole, 30 of 20 MB: the
    network process 33 / 274 / 35 / 35, where 2.17.025 left 634 MB (all
    of what was sent: so whole files were kept too, not only pieces).
    Everything arrived byte for byte. The buffer used again is the only
    way in which the network process writes nothing to the disk (a Blob
    sent is written there once more, 1.7 GB for 1.7 GB, which bears on
    the iPad's disk-writing reports); tried once, on pieces only, and it
    still makes reads WebKit must collect: a later step, on the iPad.
    Not tried: a real host over HTTPS, Google Drive's uploads (the same
    branch), Safari, the iPad. Why the wrapped answer makes WebKit keep
    the Blob isn't known.
  - **Converting:** the converter keeps the whole MP3 as it grows,
    `core.FS.readFile` then copies it out and the page makes a Blob of
    it. It grows with the recording's length. **Built, 2.17.030: the
    result past 16 MB is taken out in 8 MB pieces, as a Blob.** Measured
    on the Mac before it went in (1 Jan, one run each, a fresh app each
    time; A is 2.17.028, B the change, V1 and V2 two further ways tried
    in a working copy and not built):

    | The page, MB | A | B | V1 | V2 |
    |---|---|---|---|---|
    | before | 89 | 88 | 88 | 92 |
    | highest while converting | 1,682 | 1,656 | 810 | 686 |
    | the step as the result is taken out | +769 | +98 | +150 | +82 |
    | highest while the MP3 is stored | 1,024 | 543 | 1,000 | 786 |
    | highest after it is stored | 265 | 255 | 1,255 | 1,148 |
    | **highest of all** | **1,736** | **1,758** | **1,255** | **1,148** |
    | a minute after the job | 152 | 95 | 1,253 | 1,130 |
    | five minutes after | 132 | 96 | 122 | 111 |
    | the network process, highest | 407 | 146 | 269 | 55 |
    | the whole job, s | 602 | 522 | 463 | 461 |

    The MP3 is the same in all four, byte for byte (368,329,712 bytes,
    one SHA-256), 255:47 long, and plays. So the change does what it
    was written for, and no more: the step at the end is gone, **the
    highest point is not lower.** Most of it builds up while converting:
    the converter's output file is one array, and each time it is full
    a new one an eighth larger is made and the whole file copied across
    (`MEMFS.expandFileStorage`), the old ones staying until WebKit
    collects them (1,385 of 1,603 MB near A's peak was that kind of
    memory). That is also why A reached 1,736 MB here and 911 the night
    before: the highest figure swings with when the old copies are
    collected; the step at the end is the steady one. V1 keeps what
    ffmpeg writes in 8 MB parts (the file's write and read taken over in
    the worker), V2 also hands each finished part to the browser as a
    Blob: both halve the converting part or better, with the same bytes,
    but in both the page then sat at 1,100 to 1,250 MB for up to a
    minute after the MP3 was stored and dropped by itself, which A and B
    did not do (the details written into the new file and its sound
    print happen around then). The diffs: docs/history/2.17.md,
    "2.17.030".

    **Built, 2.17.031: room for the result, once.** Simpler than V1 and
    V2: where the page can say about how big the result will be (a
    bitrate and a length), the converter's file is given that much right
    after its first write, so it is one array from then on and is never
    copied (`roomForOut`). Measured the same afternoon, the same job,
    against five runs of the code as it was (B above, B twice more, and
    two runs of a first version of this whose room was lost at once,
    given before the first write, which the converter answers by putting
    an array of its own in the file's place):

    | The page, MB | as it was, five runs | **with the room, two runs** |
    |---|---|---|
    | highest while converting | 1,366 to 1,682 | **990, 1,097** |
    | **highest of all** | **1,366 to 1,758** (the middle one 1,488) | **1,082, 1,097** |
    | a minute after the job | 95 to 109 (one run 1,228) | 106, 107 |
    | the converter's own run, s | 355 to 417 | 415, 416 |

    The room given, 376,743,136 bytes, was the file's one array at the
    end in both runs; the MP3 is the same byte for byte in every run of
    the day, and an AAC of 15 minutes too. About a quarter off the
    highest point, and the two groups don't overlap; two runs are few.
    **The rise after the MP3 is stored is not V1's or V2's:** it came in
    one run of the code as it was (1,248 MB, still there five minutes
    later) and in one of the two runs with the room (830 MB for half a
    minute), and not in the others. Something after storing sometimes
    holds the whole MP3 for a while; what, isn't found. **Left as a
    limit** (kr37, 1 Jan: "it's fine if people with limited devices
    can't do certain things with ridiculously large files"): about
    1.1 GB for a recording of four hours is still more than a phone or
    tablet may give a page (docs/notes/platforms.md, "Memory and long
    recordings").
  - **Replacing** stayed under the mark (276 MB over its start): 8 MB
    pieces waiting to be collected, by a look near the top.
  - Importing, analysing, playing and writing details hold no recording.
  How this differed from use: the window was hidden (the page told it
  was seen; WebKit still slowed its timers, so the seconds are rough),
  the player muted, and the app started again before sending and before
  converting.

### S7. A details write that the shell never answers holds that track's file for good (question 3)

- **How I know.** Measured (`tests/safety/noanswer.js`, below): with
  `fs_rename` silent, the details write waits, and holds the library's
  lock, so the next save waits behind it. The save's notice covers it
  ("Still saving" at 30 s; the log names `fs_rename`). From the code:
  part 1's fix 1 (2.17.010) added one wait of its own, a second write of
  the same track waiting for the first, and the renaming of files
  passing that track by; both last as long as the first write does, and
  it has no limit.
- **How bad.** No worse than before the fix, when the second write hung
  on the same silent command; said here because fix 1 is mine. Nothing
  is damaged: the file is written beside the old one and takes its place
  only at the end.
- **How likely.** It needs a disk that stops answering in the middle of
  a write and never answers again. A network drive, an SD card.

## Checked and found sound

- **What runs when nothing happens (questions 4 and 5), measured here**
  with the timing audit's own run (`tests/timing/run.sh`), the full test
  suite running beside it:

  | Left alone for a minute | After the timing audit's fixes (2.9.038) | Now (2.17.012) |
  |---|---|---|
  | Playing, Library, Edit Playlists, not shared: timers fired, busy | 12, 12, 13; 0.01, 0.09, 0.02 s | 12, 12, 13; 0.01, 0.01, 0.01 s |
  | A sync round that finds nothing new: busy, requests | 94 ms, 4; ×4 137 ms | 106 ms, 4; ×4 163 ms |
  | In a shared library, in IndexedDB: busy, requests a minute | 0.33 s, 6.0 | 0.25 s, 4.2 |
  | The same, kept as files | 0.90 s, 3.7 | 0.76 s, 5.5 |
  | A receiving pass with nothing it can fetch, kept as files: took, busy | 153 ms, 47 ms; ×4 519 ms, 175 ms | 220 ms, 83 ms; ×4 1,057 ms, 574 ms (see below) |

  The last row is slower than it was, and it is the page, not the
  suite beside it: these are its numbers measured again alone. A pass
  over 400 waiting tracks in a library kept as files costs about half
  as much again as it did, and three times as much on a slowed
  processor, still with no piece over 50 ms. It runs every 30 s for ten
  minutes after joining and every three minutes after, so this is 0.1 s
  a minute at most; I didn't look for which change added it. The other
  rows were measured with the suite running and came out no worse.

  The page's repeating clocks: 15 `setInterval` in the code (21 at
  2.8.011), of which two run all the time: the place and the end watch
  every 5 s (line 54643), and housekeeping's one table. The rest start
  with what they serve and stop with it. The apps add S4's.
- **A shell command that never answers (question 3), measured**
  (`tests/safety/noanswer.js`: a library kept as files, four recordings;
  one command silent for 40 s while a row is played, a title changed,
  Settings opened and a file's details written, all at once):

  | Silent | A row's Play | The save | The details write | Said |
  |---|---|---|---|---|
  | `fs_stat` | not started; at 10 s a dialog, "This device's storage isn't responding" | waits | waits | "Still saving" at 30 s; the log names the command and how long |
  | `fs_read` | the same | waits | waits | the same |
  | `fs_write` | plays in 0.1 s | waits | waits | "Still saving" at 30 s; the log |
  | `fs_rename` | plays in 0.1 s | 0.2 s | waits (S7) | "Still saving" at 30 s, for the save after it; the log |
  | `fs_list`, `fs_copy`, `fs_remove`, `fs_mkdir`, `fs_place` | plays | 0.2 s | 1 s | nothing to say: these four things don't ask them |

  In every case Settings opened, the row whose track the player held
  played within 0.1 s, at most six calls waited in the shell (they don't
  pile up), and within 8 s of the answer coming the save was done and
  the details written, with no press. Play's read has its limit now (the
  timing audit's 2.13, "still as they were", no longer is).
- **The app's player's questions (question 3; TODO.md asked).** Every
  call the page waits for has a limit: where it is (3 s, twice a
  second), a changed playlist (3 s), a speed (3 s), Play (9 s)
  (`iosNativeAnswer`). The others (pause, seek, a speed from the menu,
  relayout) are sent and not waited for; letting go has 400 ms. One has
  no limit and is waited for: `resume`, inside the stand-in player's
  `play()`. Nothing queues behind it: presses aren't taken one behind
  another (`pressTimed` gives each up after its own time), and the
  twice-a-second look puts the screen right from the player. **On the
  iPad:** "no answer to where it is; not waited for any longer" once in
  four days (29 Dec, a second after the app came back on screen), and
  the log carries on normally after it.
- **The shell's side of those questions.** Each is answered on the
  system's main queue (Swift: `DispatchQueue.main.async`, then the
  answer; Kotlin: `P37.main.post`, the same), so one is late only while
  the app's main thread is held, which the systems themselves end an app
  for. A question given up by the page leaves one waiting thread in the
  shell until then, of a pool of 512.
- **Android's file bytes** (`fileserver.rs`): a thread for each request,
  10 s to read a request; a write that takes minutes doesn't hold a
  read. **On the Pixel:** `fs_stat` 4.7 ms at the median (200 asked, the
  slowest 8.1 ms); 64 KB read in 18 ms, 8 MB in 38 ms.
- **The iPad's player through a locked screen** (from the code): a
  silence is timed with the engine running; a track's end that isn't
  told is moved past after two seconds ("nothing waits for good", its
  own words); an interruption, the headphones, a change of route and
  the sound service restarting each have their handling.
- **A page started while the player plays** takes the player's place
  and gives it the playlist afresh (`iosNativeTell`; tested in
  `tests/iosnative.js`). This is what makes the iPad's reload (S3)
  harmless to a puja.
- **Five of the history's Stability lines, checked against the code:**
  2.14.021 (three waits have a limit: they do); 2.15.011 (the wait for
  Google capped at 80 minutes: `OFFERING_HOLD_MAX_MS`); 2.17.007
  (details that came aren't written while the converter should wait:
  `detailsCameRun` asks `convertShouldWait` before each); 2.9.022 (a
  save that runs long says what it waits on: measured above); the timing
  audit's fix for Play's read (measured above). All five hold.
- **The devices' logs, counted** (the playback log's 400 lines and the
  background log's up to 1,000, each device; 25 to 31 Dec):

  | | Pixel 6a | iPad Air 3 | MacBook |
  |---|---|---|---|
  | App, page | shell 2.15.5, 2.17.006 | 2.15.1 | shell 2.17.0, 2.17.009 |
  | Starts logged | 31 | 28 | 27 |
  | Screen drawn: least, median, most | 0.4, 1.0, 4.0 s | 0.2, 0.8, 1.5 s | 0.1, 0.2, 0.7 s |
  | A wait for the lock; a save failing or long; the slower route; the player failing; play() refused | none | none | none |
  | A press over a second | 1 | none | none |
  | "no answer to" the app's player | none | 1 | (no such player) |
  | The page frozen by Android | 10 times, up to two hours, nothing playing | | |
  | Lines with "failed" | 5 | 3 | 16 |

  The one slow press (the Pixel, 28 Dec: 12.0 s) was a row whose
  recording was still arriving, with three recordings and five pictures
  coming in those seconds: the wait kr37 decided on (27 Dec, "never
  skip or reorder prayers"). Every "failed" line is the network's (a
  fetch that failed, pCloud's sign-in revoked or timing out, one folder
  chooser on the Pixel), none the library's.

## What I couldn't settle

- **The iPad's two reports of heavy disk writing** (settled since, 1 Jan
  2027: recordings being saved as they arrived; fix 9, below) (iOS's own: 26 Dec,
  1.08 GB in 8.6 hours; 28 Dec, 1.07 GB in 2.3 hours, all of it with the
  app in front; no action taken). They are about the app's own process,
  not WebKit's, and the stack is 13 unnamed frames of the app under a
  thread of its own, the same shape both times. iOS reports any app
  that writes over 1 GB in a day, and a library arriving is that: the
  iPad's log of those days has hundreds of "received" lines. S5 is not
  it (at most about 70 MB a day by the log's line count). The build's
  symbols would name the frames (2.15.1: UUID
  0034DD28-075B-3521-85A5-A2C3EDC063C4).
  One thing this bears on, from part 1: with details written into the
  files (choices A and C there), a change to the album of several
  hundred long recordings writes every one of those files again on each
  device that holds them. That is tens of gigabytes of writing a device,
  whichever of A and C carries it.
- **Three reports of a WebKit page using much processor** on the MacBook
  (25, 28 and 29 Dec). None names PujaPlayer; they may be Safari's.
- **S2 on a phone**, and S1 while playing. Both want a trial by hand
  (below).
- **Not looked at:** the Windows and Linux shells' own changes since the
  boundaries audit; Nearby's connections under load; pCloud's requests
  through the shell; the Splitter and the converter on the phone; an
  iPad suspended in the middle of a large write.

## The measurements

- `tests/safety/noanswer.js`: the table above. About ten minutes for the
  nine commands (`WAIT=40`); `CMDS=fs_write WAIT=40 node
  safety/noanswer.js` for one. No pass or fail: it prints what happened.
  With the stand-in shell, so it shows what the page does, not what a
  real disk does.
- `tests/timing/run.sh` on `dev`, unchanged, for the first table.
- The devices: taken by Remote Control on kr37's MacBook, with adb for
  the Pixel and the iPad's own tools; the raw files are on that MacBook
  in /tmp/pp-audit (they hold real names, and a restart may clear them).
  Nothing of theirs is in this repository but the counts above.
- The full test suite was run once on `dev` at cf743b2, for part 1's
  fixes: 313 tests, 308 passed. Of the five, `drive` had lost its port
  to this audit's own timing run and passes alone; `dragout` passes
  alone (its look at where the files lie can fall inside the renaming
  of them); `dbl`, `offering` and `meet` fail the same way on the page
  as it was before the fixes (ce7d0b1), so they are older than this
  audit (docs/history/2.17.md, under 2.17.012; TODO.md).

## The fixes, for kr37 to choose from

Marked **(store)** where a store would meet it.

1. **Android: answer when the page's process ends** (S1). **Built, shell
   2.17.1 and page 2.17.023** (kr37, 1 Jan 2027: "Please go ahead with
   fix 1"): the second of the two below, but the page alone is made
   again, not the app. Tried on the Pixel, 1 Jan (shell 2.17.6):
   playing, at a stop, on and off screen, three in two minutes; the
   sound went on each time. In the
   vendored wry's web view client, or the shell's activity:
   `onRenderProcessGone` answered, a line kept for the next start's log,
   and the app started afresh by its own hand when nothing plays (what
   `MainActivity` already does for a second screen). While something
   plays, the choice is kr37's: start afresh at once and stop the sound
   (what happens today, but said), or let the player play on without a
   page and start afresh when it next pauses or the app is opened. The
   second keeps a puja going; it's the one I'd build. **(store: Google
   Play's crash numbers)**
2. **Android: hold a stop as the iPad does** (S2). **Built, shell 2.17.2**
   (kr37, 1 Jan 2027), **and 2.17.6 and .7,** since Android has a clock
   of its own that takes a paused player's card away: a press of Play on
   the lock screen worked at 1:48 PM, at the stop since 9:32 AM, on
   battery (report 2027-01-01-204906-6337c7). The player's service
   kept in the foreground at a stop without limit, and 30 minutes after
   a pause or a playlist's end, by the plugin's own hand, since Media3
   won't for more than 10 minutes. Before building: the trial below, so
   it's known what the phone does today.
3. **The iPad and Android: a record of the page's process ending** (S3;
   **built,** Android's in shell 2.17.1, the iPad's in 2.17.3; tried on
   the Pixel and in the iPad Simulator, 1 Jan):
   a line for the next start's log ("the page's process ended at …; the
   page was reloaded"), and the iPad's "no loop" rule made to act (it
   needs only a list of the last ends kept where the watch isn't).
4. **The app's player tells the page** (S4): an event from each player
   when its state changes, and the twice-a-second look kept only while
   something plays (for the time and the seekbar). Smaller: the look
   every 5 s while nothing is queued. **The page's half built, 2.17.025**
   (kr37, 1 Jan 2027: "I'm happy for you to build everything in the
   stability audit"): the smaller one, and the page hears
   "p37-native-changed" from a shell whose answers carry `events`. The
   players' half (Swift, Kotlin): shell 2.17.4.
5. **The device's record: the logs sent less often** (S5): a count
   changed in place sent at most every ten minutes and when the page is
   left; a new line as now. **Built, 2.17.025** (tests/devicequiet.js).
6. **Measure the page's memory with a recording of hours** (S6):
   replacing it, its waveform and loudness, its details written, its
   sending, in WebKit and on the iPad; then a test with a ceiling, as
   `tests/desktopmem.js` has for reads. **Measured in the Mac app,
   1 Jan 2027** (S6, "Measured since"): the backup by hand is fixed in
   2.17.026 and sending in 2.17.028 (a first fix, .026, made the page
   grow instead and was taken out, .027), each measured again in the
   app on the whole job. Converting: the result is taken out in pieces
   (2.17.030: the step at the end gone) and its file is given its room
   once (2.17.031: the highest point a quarter lower, about 1.1 GB;
   left as a limit, above, under "Converting"). No ceiling in a test:
   what was found is WebKit's own (a stream's reads kept, a Blob sent
   kept by the network process, bytes read kept by the page) and
   Chrome, which the tests run, does none of it; bigread and netlimits
   check that WebKit's way round is the one taken. The iPad itself: not
   measured. The measuring scripts: tests/timing/macmem.
7. **A guard from the measuring script** (question 3; TODO.md's
   "perhaps a test that finds such waits"): `noanswer.js` with three
   commands and its table as checks (the save says so by 35 s, Play by
   12 s, everything picks up), in the suite. A new wait that says
   nothing would fail it. **Built, 2.17.025; in the suite since 1 Jan
   2027 with all nine commands** (`noanswer`, `noanswer2`; kr37: the
   whole of it, and the full run side by side on GitHub instead of a
   shorter test).
8. **A details write that has waited a minute says so by name** (S7), as
   a wait for the lock does (`lockWait`). **Built, 2.17.025**
   (`detailsSlowWatch`; checked in `noanswer`).
9. **The iPad's disk writing: name the frames** with the build's
   symbols. Ten minutes on the Mac that built 2.15.1; then it's known.
   **Done, 1 Jan 2027: it was recordings being saved as they arrived.**
   28 Dec (build 2.15.1, its own symbols still on the Mac, so certain):
   `p37_pcloud_get`, `pcloud::get`, `write_all` (pcloud.rs, a recording
   fetched by the shell and added to its file 256 KB at a time), 25 of
   the 26 samples; the other is `p37_device_put` copying the device's
   record to its backup (S5). The iPad's log has three recordings of 108
   to 116 MB arriving as the sampling began, and about 520 MB more
   received in those 2.3 hours. 26 Dec was another build than this
   report said, 2.14.4 (UUID CB41E05E-132F-3942-A7E6-A4F48139DBF2), of
   which no copy is left; the same commit built again has the shell's
   calls at the same distances (five checked, to the byte), so by that
   match and not by a direct reading: `fs_write`, `write_piece`,
   `append_at`, `append`, `write_all` (files.rs: the page handing a file
   over piece by piece), 87 of the 90 samples. Which files, the report
   can't say, and the iPad's log no longer reaches that day. Nothing
   writes without cause. Since 28 Dec the iPad has no new disk-writing,
   crash or processor report of PujaPlayer's; four low-memory records,
   in none of which PujaPlayer was ended or the largest (its page 87 to
   112 MB then, 359 to 395 MB at its highest).

Trials by hand, which no fix needs but 1 and 2 would be surer for:

- **The Pixel, a stop:** a playlist with a stop; play to it, lock the
  phone, leave it 20 minutes (use another app or two first, to make it
  want memory), then press Play on the lock screen.
- **The Pixel, the page's process ended while playing:** with something
  playing, `adb shell am kill` won't do it (the app is in use); ending
  the "sandboxed_process" of the app by its number does. Does the sound
  stop? Does the app come back by itself?
  **Tried, 31 Dec 2026** (the Pixel 6a, Android 17, app 2.15.5, page
  2.17.021, nothing playing: a Play key didn't start it). `kill` is
  refused without root; the WebView's own `Page.crash`, by its DevTools
  socket, ends the page's process. 28 ms later: "Render process's crash
  wasn't handled by all associated webviews, triggering application
  crash"; the app's process was gone within 0.7 s, the home screen in
  front, no media session, and nothing of the app came back in two
  minutes. Again with a track playing (its position moving, the audio
  track started): the sound stopped 0.6 s after the page's process
  ended, with the app's process; the lock screen's card went with it.
  Android restarted the playback service 1.4 s later in a new process
  ("Scheduling restart of crashed service … for start-requested"): a
  media session with nothing loaded, no sound, no window; stopped after
  a minute ("due to app idle") and the process frozen. So S1 is as
  read, for a crash. Still untried: Android ending the page for memory,
  which reports itself differently, and what Play does in that minute.
- **The iPad, a recording of hours:** replace one, with Xcode's memory
  gauge or the low-memory records read after.

My order, if asked: 1 and 2 before Google Play's closed test begins,
since both are about a puja on a phone and the test's fourteen days
would show them; 3 with 1 (the same place in the code); 7 soon, because
it's cheap and keeps question 3 answered; the rest when their areas are
next open.
