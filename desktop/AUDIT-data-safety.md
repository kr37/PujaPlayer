# Audit: data safety (part 1 of the new audit)

A report for kr37's review, 31 December 2026. **Nothing in the code was
changed.** Three measuring scripts were added under `tests/safety/` (at
the end). The list of fixes is at the end, for kr37 to choose from. Part 2
(stability) is not begun: kr37 decides about it after this.

**Built the same day**, at kr37's word ("Please go ahead with Fixes
1 - 3"): fixes 1, 2 and 3, on `dev` as 2.17.010, .012 and .011
(docs/history/2.17.md; `tests/detailsafe.js`). The findings below are
as they were found, before those.

**Added the same day**, at kr37's word ("would you now examine the
thread, 'Build details that travel alone'"): the conversation that
built 2.17.001 to .007 was read after the report was written. What
came of it is marked "added" below: a second way into F1 (measured),
a line in F2, F11, fix 16, and the part "After reading the
conversation that built it".

Read against:

- `dev` at ce7d0b1: page 2.17.009, sync.php 2.17.005. Other
  conversations pushed after it; they weren't followed.
- `main` at 1d4ff97 (#94, page 2.17.002), where a finding says "on main
  too": it was read, or run, there as well.
- The shell on `desktop` at b5e85bd (shell 2.17.0): `files.rs`, and what
  the page asks of it.
- The code first, as asked. desktop/PLAN-details-alone.md and
  docs/history/2.17.md were read only after every finding below was
  written down; where they and this differ is its own part.

The question (TODO.md, "A new audit"): can anything damage a library,
lose or overwrite a file, or wrongly decide two files are the same
recording? Everything that writes, replaces, deletes or matches a
library's files.

## The short version

- **Is 2.17.003 to .007 safe to release to main? Not as it stands, and
  it is close.** Read by itself, with every device on it, I found
  nothing in it that loses or damages a recording, and one thing in it
  makes a library safer than `main` is today (a spoiled details write
  is no longer sent to everyone). Three things first, in "The answer
  on 2.17.003 to .007" below: fix F1, decide F2, and try the rest of it
  on real devices (kr37 tried renames on 30 Dec; a picture, long
  recordings and a device on the old page are untried).
- **The one finding that damages a recording (F1) is already on main.**
  In the apps, two details writes of one long recording that overlap
  cut its sound: an MP3 loses its end, an M4A no longer plays. Every
  check passes, because the size comes out right. Measured here on
  `dev` and on `main`. Details travel alone adds a new way into it
  (writes that come unasked from another device) and takes away its
  worst effect (the cut file being sent). Added: the same fault lets
  a file renamed in mid-write give one track another track's sound,
  where two tracks of one title exchange their paths. Measured too.
- **A device still on today's released page, in a library with newer
  ones (F2), can put its older recording over a newer one** when it
  joins with its own files, and its Check library makes the others
  download again. Only between a release and every device's update.
- **Nothing else found loses a file by itself.** F3 to F8 are narrower:
  a changed file that is never sent, a backup made while a file is
  being rewritten, a conversion not checked for its length, a power cut
  during a big write, Replace, and one gap in the folder search.
- **What deletes is sound.** Every path that removes a recording was
  read: none removes one that a track still uses, except through F8's
  gap, and all but Replace in a browser's storage leave a way back
  (Undo's 36 hours, a folder's waiting list, the Trash, the shared
  library's versions).
- **For the stores:** none of these is something a reviewer is likely
  to meet in a session. The numbered fixes say which are in the page
  the stores would get.

## How to read this

Each finding says **how I know** (read in the code, or measured; where
read only, it says so), **how bad** it would be for someone's library,
and **how likely**. Line numbers are `37-player.html` at ce7d0b1.
"The apps" are the desktop, iPad and Android apps, whose libraries are
folders of files; "a browser's storage" is IndexedDB.

Two words used throughout. A recording **read where it lies** is one
the page holds as a path and offsets on the disk, not as bytes
(`DiskBlob`): in the apps, every recording over 32 MB
(`DISK_BLOB_MIN`), which is an MP3 of about 35 minutes at 128 kbps, or
a WAV of 3 minutes. A **details write** is `rewriteFileTagsIfPossible`:
the title, artist, album, number and picture written into the file.

## The findings, in order

### F1. Two details writes of one long recording at once cut its sound

**How I know: measured** (`tests/safety/rewritetwice.js`, on `dev` and on
`main`), after reading it in the code.

A details write of a recording read where it lies builds the new file
as "the new details, then the old file from byte N to its end", and the
app copies that stretch on the disk when the write runs
(`rewriteId3Tags`, `rewriteMp4Tags`, `joinedFile`; `createWritable`'s
`fs_append_range`, line 6522). Between reading where the sound lies and
copying it there are many awaits, and the library's files have one lock
that the copy waits for (`FolderLibraryStore.put`, line 3946). Nothing
keeps two writes of one track apart: `detailsWritingNow` (line 42155)
is set by each and awaited only by the sender.

So when a second write of the same track begins before the first has
finished, and the first changed the file's length (a picture, most of
all), the second copies its stretch out of the first one's result, at
the old file's offsets. The new file's size is exactly what was
expected, and size is all that is checked (`putRewrittenAudio`; the
piece count in `createWritable`).

Measured, a 3 MB MP3 and M4A (read where they lie from 1 MB in the
test), given a picture of 298,687 bytes and written twice at once:

| | one after the other | both at once |
|---|---|---|
| MP3 | the sound byte for byte the old file's | 298,701 bytes of the picture stand where the sound should begin, and as many bytes of sound are gone from the end (9 s at 256 kbps; 19 s at 128). ffprobe still says 95 s. |
| M4A | decodes with no error | does not play: ffmpeg reports 9,134 lines of errors. Its index points 298 KB before the sound, and the sound's end is cut off. |

In both, the library's size for the file and the file's size agree.

**Who can start two at once.** A details write is started without
being waited for from the track's editor (`openEditLibraryTrack`,
`replaceLibraryTrackFileWith`), from a change to many tracks
(`openBulkEditLibraryTracks`, `renameArtistOrAlbumAcrossTracks`,
`mergeLibraryGroups`: all the tracks' writes begin together and queue
at the lock), from Duplicates, an import's picture, a conversion; and it
is waited for in Check library's last step, the start's "details
waiting since last time", `retagWhenFreeSoon` and, since 2.17.006,
`detailsCameRun`. Each of those is orderly in itself. They are not
orderly against each other:

- a picture set on an album of long recordings, then set again (the
  wrong one was chosen) while the first round is still writing;
- since 2.17.006: details or a picture **arriving from another device**
  for tracks the person here is editing at that moment. The person's
  write has read the old file; the arrival's write puts the picture in;
  the person's write then copies from the changed file. Nobody did
  anything twice;
- a track on both waiting lists at a start (`retagWaiting` and
  `detailsCame`).

A change of title, artist, album or number alone is safe: the new file
goes to a new path, and the old one stays for a minute
(`FILES_SUPERSEDED_MS`), so the second write still copies from the old
file. A browser's storage is safe: a Blob read from IndexedDB is a
snapshot.

**How bad.** One recording damaged for good on that device, silently.
On `main` (and every version since 2.5.035) each details write is a new
revision, so the cut file is **sent to every device** as the newest;
the earlier revision stays in the shared library for History's Bring
back, if someone notices in time (30 days on the droplet). On `dev`
(2.17.005 on) it is not sent: the shared library's copy stays whole,
but nothing on the device knows its own copy is cut, so nothing
fetches it again. Outside a shared library there is no other copy but
a backup.

**How likely.** Seldom: it needs a recording over 32 MB in an app, and
two writes within the time one takes, which is the time to copy the
file on the disk (well under a second on a computer's SSD; seconds on
a phone, an SD card, a USB disk or a folder a cloud service watches)
or, for a change to many tracks, the time the whole round takes. Long
recordings are what these libraries hold, and a wrong picture chosen
again is an ordinary thing to do. I'd expect it to have happened to
someone already, unnoticed.

**Added: the same opening, through a rename.** Measured
(`tests/safety/renamequeued.js`, on `dev` and on `main`).

A folder library renames its files to follow the details, 2.5 s after
the last save (`scheduleRecordingRenames`, `renameRecordings`), under
the same lock. What it won't move is a track in a player, being sent,
or waiting to be converted (`canMove`, line 51867); a details write
under way isn't asked about. So when the rename pass gets the lock
between a write's reading and its copy, the write copies from the
path its file has just left:

| what was changed | what the write finds at the old path | what comes of it |
|---|---|---|
| an album's name (the file moves to another folder) | nothing | the write fails; the file, moved, keeps its old details. Said in the console only, not in the log. |
| the numbers of two tracks of one title, artist and album, exchanged ("01 Dedication", "02 Dedication") | the other track's file | **the other track's sound is copied into this track's file**, over its own. Same length here, so the size is as expected. |

In the test the rename had to be asked for within about 100 ms of the
write's beginning (Chrome on Linux, files of 3 MB); at 200 ms the
write had the lock first and all was sound. On a device the opening is
the time a write takes to read the file's details and the picture
before it asks for the lock.

Who meets it: a write that begins 2.5 s after some save. One edit's
own write begins at its save and has the lock long before, so it is
clear of its own rename. A
change to many long recordings is not: all their writes begin at once
and read side by side while the first ones copy, and the rename pass
arrives 2.5 s in. kr37's own case (the album put right on several
hundred teachings) is this one. What it costs there is the first row:
files that keep the old album inside, with nothing said. Check
library's step for files that lack their details reads each file, so
it finds them and writes them (`writeLackingDetails`). The second row needs two tracks
that take each other's place, which NKT libraries have (several
"Dedication" in one album) and which is still seldom done. On `main`
the wrong sound is then a new revision, sent to every device.

### F2. A device on the released page, in a library with newer ones

**How I know: read**, in both pages (`main` at 1d4ff97, lines 70052 to
70103 and 57390 to 57399; `dev`, `trackCopyIs`, `sharedUploadFiles`).
Not run.

From 2.17.005 a recording's `fileSize` in the shared document says
what it was when its revision was made, and the copy that goes up
under the revision's name is the sending device's own, with its
details in it (PLAN-details-alone.md, "found 30 Dec"; 2.17.md: "seldom
the listed size to the byte"). The document keeps its shape, and
`SYNC_DOC_FORMAT` is written but never read for a shared library
(only offerings refuse a newer format), so every older page goes on
syncing. But the older page reads the size as it always did:

- **Joining with its own files** (`sharedReconcileAudio` on main, case
  3): "the server's copy is another size than listed, so it is
  damaged; this device's is kept and sent". Where this device's copy
  is the older of the two, it would have lost by case 4 (the newer
  wins); now it wins, and its older recording goes to every device as
  the newest. 2.17.005 took this rule out of the new page for exactly
  this reason; the old page still has it.
- **Check library's size step** on the old page sets `fileSize` from
  its own file, for every recording it received from a new page with
  details in it: no longer the odd case but the usual one. Each newer
  device then takes those for other recordings and downloads them
  again (`sharedSameAudio`). Data, not loss, and it settles after one
  round.

- **Added: a device that goes back** from the new page to the
  released one (Version to follow, from Test to Released; kr37's Mac
  and iPad would be such, set back). The released page doesn't know
  `sizeHere` and `tagsHere` as this device's own
  (`SYNC_LOCAL_TRACK_FIELDS` on main has neither), so it sends them
  with the track. New pages strip them on receiving; other old pages
  keep them, as if they described their own files. The builder told
  kr37 so on 30 Dec ("harmless clutter"), and I agree it mends itself:
  a details write reads the file before it trusts what is recorded,
  and Check library's size step sets the size. Until then such a
  device shows another device's size for a recording, and may leave a
  file's details unwritten.

**How bad.** The first: newer recordings replaced by older ones across
the library, to be found and brought back from History by hand. The
second: a library downloaded again on each device.

**How likely.** The first needs an old-page device that joins (or
joins again) holding its own copies of tracks the library has in
another revision, in the days after a release: rare. The second needs
someone to press Check library on a device not yet updated: likely
enough at a Center with a computer that is seldom opened. Devices that
follow Released update at their next start online, so the time is
short for most, and open-ended for one that stays shut.

### F3. A file changed while another is being received is never sent

**How I know: measured** (`tests/safety/arrivewindow.js`), after reading.

A file the person puts into the library is a new revision, which is
what sends it; a file that syncing receives is not, and
`syncWritingFiles` says which while `idbPut` is called.
`sharedFetchFileOnce` raises it and then awaits twice before lowering
it (lines 71480 to 71486: the received file is typed, then stored).
`fillTrackAudio` (line 44237) raises it only around the call itself,
and its comment says why. The copy from another library (line 36628)
is as `sharedFetchFileOnce`.

Measured: while a 40 MB recording was being stored for one track (240
ms in Chrome here), a picture put on another track got no new
`artRev`. It will never be sent; this device shows it and no other
does. The same holds for a recording: a conversion that finishes in
that time, a Replace file, a split's piece. A conversion also changes
the track's type and size, which do travel, so the others are told of
an M4A they never get.

The other way round: two receives that overlap (the background pass is
one at a time, but a recording fetched now for playing, and artwork,
run beside it). The first to finish lowers the flag for both, and the
second's file is then stored as this device's own new revision and
sent to everyone again.

**How bad.** Nothing lost. Devices disagree about one track for good,
with nothing to say so; or a recording goes round once more.

**How likely.** For a person's own change, small: it must fall in the
moments a received file is stored. For conversions more: a device that
has just joined receives hundreds of recordings while it converts
those that came, and each conversion's end has a few chances in a
hundred of landing there.

### F4. A long recording read while its file is being replaced

**How I know: read.** Not run.

A recording read where it lies is read by path each time, in pieces of
8 MB, and only each piece's length is checked (`DiskBlob.arrayBuffer`,
line 6229). A details write replaces the file at the same path
(a picture; any write that doesn't change its name). 2.17.005 keeps the
shared upload and a details write apart (`trackFileReaders`, set in
`sendOne` only, line 70686) and the player has its own rule. Nothing
else that reads a recording is kept apart from one:

- a backup or an export (`buildManualBackupEntries`,
  `buildNativeZipEntries`): every recording is taken first, as a path
  and the size it had, and read when its turn comes, which for a big
  library is minutes to hours later. A file that grew meanwhile goes
  into the backup at its old length: its end missing, silently. One
  that shrank fails the read, which is said;
- a copy to another library, the zip for other software, an offering
  being published, the Splitter and stitch (their pieces come out
  wrong; the source is untouched), and the converter's input.

Until 2.17.006 a details write followed only something the person did
on that device, so it seldom fell inside their own export. Since
2.17.006 it comes by itself when another device changes a title or a
picture.

**How bad.** A backup that holds a cut recording, found when it is
restored. The library itself is untouched.

**How likely.** Small: a recording over 32 MB, written during the
export, at the same path.

### F5. A conversion's result is not checked against its source's length

**How I know: read** (`converterConvert` line 43279, `applyConvertedAudio`
line 44095). Not run.

The converter's output is taken when ffmpeg ends with 0 and gave a
file; then only "can this be decoded at all" is asked
(`analyzeAudio(...).likelyUnplayable`). Its length isn't compared with
the source's, which the page knows twice over (`info.duration` from
the converter's own probe, and the track's). The converter's reads of
its input do stop it on a read that fails (`lazyInput`, line 43066).
The converted file replaces the recording as a new revision, on every
device. The original is kept on the converting device only
(`orig:<id>`), until the person answers "Keep the originals?".

**How bad.** If ffmpeg ever stops early with 0 (a damaged frame in the
middle of the source is the usual cause), every device gets the short
recording, and the whole one is on one device until that question is
answered with Discard.

**How likely.** Small, and I have no case of it. It is the one
automatic step that replaces a sound with another, so it is the one
worth a cheap check.

### F6. In the apps, a big file is not flushed to the disk before it replaces the old one

**How I know: read** (`files.rs` at b5e85bd: `append`, `append_range`,
`fs_copy`, `fs_rename`). Not run.

A file of 8 MB or less is written aside, flushed (`sync_all`) and
renamed over: whole or not at all, even through a power cut. Anything
bigger, and every on-disk copy, is written aside in pieces and renamed
over **without a flush**. After a power cut or a crash of the system
(not of the app) in the next seconds, the name can point at a file
that is short or empty, with the old one gone.

**How bad.** One recording, or the few written in those seconds.
**How likely.** Very small on any one write. 2.17.006 makes these
writes come in rounds and unattended, on every folder device. The
app being closed or killed in mid-write is safe: the rename is last.

### F7. Replace empties the library before the new one is in

**How I know: read** (`offerNativeImportNow` line 63524, `idbClearAll`
line 6805, `clearExcept` line 4032). Known, and partly guarded since
1.4.154.

"Replace" for an import, and "Restore exactly" for a backup, clear
everything and then copy the file's recordings in. A file that can't
be read is refused before the clear (a cut-off zip has no list at its
end), and a marker says afterwards that a replace was cut off. A zip damaged in its middle, or the app closed
part-way, leaves neither library whole. In a folder library the old
recordings stay 24 hours on the waiting list, under their own names;
in a browser's storage they are gone at once.

**How bad.** As bad as it gets, for the person it happens to.
**How likely.** Very small: the person asked for the replace and
confirmed it, and the file is still there to try again ("carry on").
The download-first way that a shared library's Replace already uses
(`idbPruneAllExcept`) would close it.

### F8. The folder search may give one file to two tracks

**How I know: read** (`findRecording` line 4200, `dropSuperseded` line
4340). 2.17.004 says as much: "by the list of records where it has
been read already".

Since 2.17.004 a file another track's record points at isn't offered
to a second track, by `this.recordings`; but that list is used only if
something has read it already, and is not read for the purpose. Where
it hasn't been, two tracks of one name, artist, album and number (a
duplicate, with files "X.mp3" and "X (2).mp3") can end with both
records on one file. Removing or replacing either then takes the file
from the other: `dropSuperseded` looks at that track's own record
only. (`tidy` does look at every record.)

**How bad.** One recording, on that device. **How likely.** Very
small.

### F9. "The same sound" is three samples and a length

**How I know: read** (`soundMark`, `sameSound`, `sharedSameAsServer`).

Two copies are the same sound when the sound has the same length to
the byte and the same first, middle and last 64 KB. Used only between
a file already matched by its ID or its name and the shared library's
revision of that track, and "unsure" is "no". A recording repaired in
place (a click taken out in an editor, saved again at the same
constant bit rate) has the same length and, away from the repair, the
same bytes: it would be taken for the revision it replaces, at joining
with one's own files. The rule before it (the whole file's size, its
first and last 64 KB) had the same gap and no middle sample, so this
is no worse than `main`, and a little better.

**How bad.** One device keeps another edit of a recording than the
others, unseen. **How likely.** Very small. What would end it is in
the fixes (15).

### F10. What the tests can't see

- `tests/tagdisk.js` and `tests/splittags.js` check that a rewritten
  file "plays" by ffmpeg's standard output, where ffmpeg writes
  nothing: errors go to standard error, and it still ends with 0. The
  check passes for a file full of decode errors (the M4A of F1 would
  pass it). `mp3crc.js` reads standard error, as it should.
- 2.17.003 to .007 were tested in Chrome on Linux through the tests'
  stand-in shell; their own entries say "not tried on a real device,
  against Drive, or against the droplet's sync.php; the full suite not
  run". Since then kr37 tried renames between the Mac app and an iPad
  in a Drive library (30 Dec, TODO.md; report 2026-12-31-025719-99d1ca):
  only the details went, and the Mac wrote its file. A picture, a
  recording over 32 MB, and the droplet are still untried.
- The plan lists a test of "an old page and a new page in one library
  (`old.html`)". None of the tests named for .003 to .007 is one, and
  only `twowin.js` opens `old.html`. F2 is what it would have met.

### F11. Added: three places still know a recording by its name and size

**How I know: read** (`fillTrackAudio` line 44233 and the import's
review, line 46626; `bringInFill` line 36625; `copyToLibraryNow` line
78581). The builder's conversation named them ("still by size
today"); the report's "import's already here" below is about another
path, a file that is in the library already.

- **An import that fills a track with no recording here.** A file of
  the track's title and album, and exactly its size, is stored as the
  track's revision, "not sent or downloaded", with no look at the
  shared library's copy: the rule the folder search had until
  2.17.004. And where only the length is about the same (2 s, or 1%),
  the review offers "overwrite", chosen already; with it the file
  becomes a new revision and replaces the recording on every device.
  That is the person's choice on a screen that shows it. But since
  2.17.005 it is the usual outcome for a file taken from another
  device's folder, whose size differs by its details: the same sound
  goes up whole, where `sameSound` would have known it.
- **A track that is in two libraries on one device** (`bringInFill`,
  `copyToLibraryNow`) takes the other library's recording as its own
  revision when the two listed sizes are equal, whatever the two
  revisions are. The plan's "found 30 Dec" said these should go by
  the revision or the sound; 2.17.003 left them on the size.

**How bad.** A wrong recording under a track, on one device, in the
first and third; in the second, a recording sent again to everyone.
**How likely.** Very small for a wrong one: the title, album and
exact size must all agree. The needless send is likely for anyone who
carries files between devices by hand.

## Checked and found sound

Read through, with nothing to report:

- **Import's "already here"** is a comparison of the whole files' bytes
  (`sameFileBytes`), never of names or sizes alone. An import carried
  on after a stop skips a recording only at the same ID, the same size
  and the same first and last 64 KB (`storedAudioMatches`).
- **Use in place.** A folder used in place is never written by the
  page or the shell (`desktopInvoke`, `may_change`). Move's "put the
  originals in the Trash" checks each file's size again, goes to the
  system's Trash, takes a folder only when it is empty, and never the
  library's only reference. The shell refuses paths outside the roots
  it was given, the home folder and a drive's top.
- **Duplicates** removes only what the person marked, shows what each
  card is, and its removals are Undo's, with their files kept 36
  hours.
- **Check library** deletes no recording in any step. Its size step
  now writes this device's own size (`sizeHere`), and its last step
  sends nothing.
- **The Splitter and stitch** make new tracks and leave their sources
  as they were. A failure removes only the pieces it made.
- **Small files in the apps** (the library's records, anything to 8 MB)
  are written aside, flushed and renamed. A record's file is written
  before the record that names it.
- **Receiving.** A received file is counted against the length the
  shared library gave, a web page in a recording's place is refused, a
  new revision replaces this device's copy only once it is here whole,
  and the old copy plays meanwhile.
- **Sending in pieces.** A part on the server is added to only by the
  copy that began it (`uploadMark`, sync.php's `put_piece`); with an
  older sync.php the page carries on only a part it began itself. A
  file there is never written over. Drive's upload is one call's own;
  pCloud's is known by the mark.
- **sync.php.** A version is never written over; a save is refused
  unless it follows the newest; every write is checked, and a full
  disk answers "nothing saved". `cleanup` keeps every file that a kept
  version, or an offering, names.
- **Removals through syncing.** The brake stops a round that would
  remove more than 20 tracks, or 5 and a tenth; a library that "went
  back" is noticed; a full device keeps what a round removed for 36
  hours.
- **Roll back and Bring back** ask first, save a new version (nothing
  of History is removed), and refuse when the library changed
  meanwhile.
- **Library cleanup's deletions** take only recordings no track names,
  none kept for Undo, none an import is bringing in.
- **A details write itself**, alone: what it writes is the library's
  current details (`effectiveTagMeta`), the sound is copied and never
  decoded, a file used in place or too big is left, and since 2.17.001
  the writer and the comparison take the sound's place from one rule.

## The answer on 2.17.003 to .007

Read with every device on the new page, I found nothing in these five
versions that loses or damages a recording. The sound comparison errs
towards "different", which costs a download and never a recording. The
shared library's copy of a revision is never rewritten. The upload's
pieces can no longer be joined from two copies. And one thing is
safer than `main`: today a details write that goes wrong is sent to
every device as the newest revision; with 2.17.005 it stays on the
device that made it.

Against that: 2.17.006 writes into files on every folder device,
unasked and unattended, which is where F1, F4 and F6 gain ground; and
the time when devices differ (F2) is the one place the plan's "old and
new pages share a library safely" doesn't hold.

So, plainly: **not yet, and after three things, yes.**

1. **Fix F1 first** (fixes 1 and 2 below). It is on `main` too, so it
   is owed either way, and it is the fault that the unattended writes
   make more likely.
2. **Decide F2** (fixes 4 to 6): either the new page never sends a
   copy of another size than it lists (fix 4, small, and then old
   pages meet nothing new), or the release is timed so that a Center's
   devices all take it together, and no device joins with its own
   files meanwhile.
3. **Try the rest for real.** Renames between two apps in a Drive
   library went well for kr37 on 30 Dec; what the findings turn on
   hasn't been tried:
   - the full test suite, once, on `dev` (for kr37 to allow);
   - two apps and a browser in one library on test.pujaplayer.com,
     with recordings over 32 MB (so they are read where they lie): a
     title and a picture changed on one, the files looked at on the
     others; the same while one of them plays, sends, and makes a
     backup;
   - the same once against a Drive library, whose ranged reads the
     sound comparison leans on;
   - a browser kept on the released page in that library: joins with
     its own files, and presses Check library (F2);
   - a first join of a large library by its files (the USB-stick join
     the comparison was built for), for the cost on a slow line that
     2.17.004 names.

If kr37 would rather not wait for all of it: 2.17.003 to .005 (the
size kept apart, the comparison by sound, no revision for a details
write) are the safe part, and .005 is the one that stops a spoiled
write from spreading. It is 2.17.006 (the writes that come by
themselves) that I would hold until F1 is fixed.

## Where this differs from the plan and from 2.17.md

- **"Old and new pages share a library safely" / "Nothing new is in
  the shared document"** (the plan, "While devices run different
  versions"; 2.17.003, .005, .006). The document's shape is unchanged;
  what `fileSize` means is not. The old page's case 3 and its size
  step read it the old way (F2). The plan names the size step as "the
  known side effect, as now"; it becomes the usual case, not the odd
  one. Case 3 was fixed in the new page and not thought of in the old.
- **"A faulty write reaching everyone: … a device's copy that a write
  spoiled is fetched again as it was"** (the plan, "What it removes").
  The first half holds and is the best thing in the change. The second
  doesn't happen: nothing notices a spoiled copy (F1's has the right
  size), so nothing fetches it. And a spoiled copy can still become
  the shared one, when it is the copy that goes up first under a new
  revision's name, or goes up again after the shared library lost it.
- **Stability 6, "a write and an upload never hold one file
  together"** (2.17.005), and the plan's "a details write waits while
  the file is being read to be sent or given". True of the shared
  upload, which alone sets `trackFileReaders`. Not of a backup, an
  export, a copy, a publish, the Splitter or the converter (F4), nor
  of Nearby's giving, which has its own check of what arrived.
- **"One at a time"** (2.17.006, of `detailsCameRun`). One at a time
  among themselves; not against the twenty other places that call
  `rewriteFileTagsIfPossible` (F1).
- **The folder search** "no longer [offers] one another track's record
  points at" (2.17.004): the entry itself adds "where it has been read
  already". That is F8, and reading the list first would end it.
- Where I agree and it matters: the middle sample is a real gain over
  whole-file matching; leaving FLAC, WAV and the rest with no rule
  costs a download at worst; "each stored recording records the
  revision it is" was rightly left out of these steps. Fix 15 is a
  different thing (the revision's sound named in the document, not a
  mark beside each file).

## Added: after reading the conversation that built it

Read on 31 Dec, after everything above was written. It is the
builder's account to kr37 as each step went in, and kr37's three
worries of 30 Dec: that a check "misses that files are different",
that details end up "back and forth", and that it "somehow damages
someone's library".

- **Missing that files are different.** The builder: the risk went
  down. I agree for joining and the folder search (F9). It didn't go
  down in the three places of F11, which the builder listed and I had
  passed over.
- **Details going back and forth.** The builder: it can't happen as
  built. I read it again for this and agree. A write of details that
  came changes the stored file and two fields the document never
  carries (`sizeHere`, `tagsHere`; stripped where the document is
  made, lines 65481 and 76869), so nothing goes out for another
  device to answer; and the writer reads the file first and leaves it
  when it already says what the library says. One field that does
  travel can be set by a write, `filename`, and only where a track
  had none. kr37's two logs of 30 Dec show one write for each rename.
- **Damaging a library.** The builder: "the place a bug would hurt",
  and "the old file is replaced only after the new one is complete".
  Both true. F1 is such a bug, older than the build, in the writer
  the build now calls unattended; and "complete" has been judged by
  size alone.
- **What the conversation knew that the plan and 2.17.md don't say:**
  the device that goes back (now in F2); and that 2.15.026, on `main`
  since #94, lets the apps write details into recordings of any size
  under the old rule, each one a new revision sent whole. So on
  `main` today F1's cut file, or the wrong sound of F1's second part,
  travels to every device, for the longest recordings too. That is a
  reason to put fixes 1 to 3 on `main` soon, whatever is decided
  about 2.17.003 to .007.
- **Following up kr37's own case from it** (the album changed on
  several hundred teachings on the Surface: "48 GB of local disk
  copying, one file at a time") is what found F1's second part.
  Before he does that for real, I'd want fix 1 in, or the result
  looked at: the files' own details, after the round.
- **Do the devices' files end up the same?** kr37 asked, on reading
  this. Measured (`tests/safety/samebytes.js`): the same details, and
  the same sound, yes; the same bytes, not always. The writer gives
  the same bytes each time for the same change to the same file. But
  it adds a new field after those the file has, and leaves a field
  that didn't change as it was first written. So a device that got
  the picture before the album, and one that got them together, hold
  files of one size and other bytes (MP3 and M4A); an MP3 whose title
  was changed and put back is one byte shorter than one whose title
  never changed. A FLAC came out the same on every road. And the
  shared library's copy keeps the details it was sent with. So since
  2.17.003 neither the bytes nor the size say "the same recording",
  at rest as much as in mid-sync: only the revision and the sound do.
- Nothing in it changes the answer on 2.17.003 to .007.

## The measurements

All under `tests/safety/`, run with tests/serve.sh's page server and
`CHROME` set. They are not in `topics.txt` or `run-all.sh`: each ends
with FAIL lines while its fault is there, and would pass after a fix,
so each can become a test then.

- `rewritetwice.js` (F1): an MP3 and an M4A through the tests'
  stand-in shell, a picture, two details writes one after the other,
  then both at once. Run on `dev` (ce7d0b1) and on `main` (1d4ff97):
  the same on both. About 40 s.
- `arrivewindow.js` (F3; since 2.17.015 the test tests/received.js): a picture and a recording put on one track
  while another track's recording is being stored. The arrival is the
  tests' own stand-in (`window.__arrive`), which holds the flag as
  `sharedFetchFileOnce` does; the real one also awaits the file's
  typing first. About 10 s.

- `renamequeued.js` (F1, added): through the stand-in shell, a details
  write begun and the rename pass asked for at once (`GAP=0`, the
  default; with `GAP=300` the write is first and all is sound). An
  album's name changed, and two tracks of one title with their
  numbers exchanged. Run on `dev` and on `main`: the same on both.
  About 15 s.
- `samebytes.js` (added; no pass or fail): one file brought to the
  same details by five roads, each file's size and hash printed. An
  MP3 and an M4A of 3 MB, a FLAC of 0.5 MB. About 2 minutes.

Nothing was measured on a real device. How long a details write of a
long recording takes on the Mac, the iPad and the Pixel (which is how
wide F1's and F4's openings are) is a question for part 2, or for the
trial above.

## The fixes, for kr37 to choose from

"Stores" says whether the fault is in the page a store build would get
today (`main`), and whether a reviewer could meet it.

**Before 2.17.003 to .007 go to main**

1. **Built, 2.17.010.** **One details write per track at a time** (F1). A second write of a
   track waits for the first and then reads the file afresh:
   `detailsWritingNow` already holds the promise to wait for. Added:
   and the rename pass leaves a track alone while a write of it is
   under way (`canMove` asks `detailsWritingNow` too), or the write
   reads the file again once it holds the lock. Small, the page's
   alone. *Stores: in main. A reviewer would have to choose
   a picture twice within a second or two for a recording over 32 MB.*
2. **Built, 2.17.012.** **A details write checks the sound it wrote** (F1, and any fault in
   a tag writer). Before the write, `soundMark` of the old file; after
   it, of the new: not the same, then the old file is kept (write
   aside, compare, then rename) and the log says so. 200 KB read per
   write, MP3 and M4A. This is the check that would have caught F1
   whatever its cause, and it suits writes nobody is watching.
   *Stores: in main; not a reviewer's.*
3. **Built, 2.17.011** (a read of 1 MB or more, and every copy on
   the disk; smaller reads don't ask). **A file read where it lies knows the file it was** (F1, F4). The
   `DiskBlob` keeps the file's size and modified time as found (its
   `lastModified` is the record's, not the disk's, where a name is
   kept, so a field of its own); a read or an on-disk copy first asks
   `fs_stat` and refuses with "the file changed while it was read".
   The page's alone. With 1 it closes F1 twice over; alone it turns
   F1's and F4's silent damage into a failed write or a failed backup
   that says so. *Stores: in main; not a reviewer's.*
4. **Built, 2.17.014** (in the sender, a round before the file
   goes). **The copy sent under a new revision's name is the size the
   document lists** (F2). When the device that made a revision sends
   it for the first time and its own copy has since had details
   written in, it says so first (`trackCopyIsRevision`), so what the
   shared library holds and what the document says agree, as old pages
   expect. Small.
5. **Built, 2.17.019** (the check; the number isn't raised. tests/newerdoc.js).
   **Or: a shared library says what its pages must understand** (F2,
   and every later change of meaning). `SYNC_DOC_FORMAT` is written
   and never read: a page that meets a higher number than its own
   says "update PujaPlayer on this device" and doesn't sync. It only
   protects against pages that already have the check, so it has to
   be released one release ahead of the first change that needs it.
   Worth having whatever is chosen for 4.
6. **Or: time the release** (F2): say in the release's words that a
   library's devices should all be opened once online that day, and
   that nobody should join with their own files or press Check
   library on a device that hasn't updated.
7. **The trial on real devices and one full run of the suite** (the
   answer above, 3).

**Small and worth doing whenever**

8. **Built, 2.17.015** (`idbPutReceived`; tests/received.js).
   **`syncWritingFiles` only around the call** (F3), in
   `sharedFetchFileOnce` and the copy from another library, as
   `fillTrackAudio` does it. A few lines. *Stores: in main; not a
   reviewer's.*
9. **Built, 2.17.016** (shorter than the track's own length by over
   2 s or 1%: `convertedCutShort`; tests/convshort.js).
   **A conversion is refused when its length isn't its source's**
   (F5): the two lengths compared (half a second, or 1%), the original
   kept and the track marked as one that couldn't be converted.
   *Stores: in main; not a reviewer's.*
10. **Built, 2.17.017** (tests/foundonce.js). **`findRecording` reads the list of records first** (F8), instead
    of using it only if something else has.
11. **Done with 2.17.017** (and `arrivewindow.js` is the test
    received.js since 2.17.015). **The tests' "plays" check reads ffmpeg's errors** (F10), in
    tagdisk.js and splittags.js; and the two measurements become tests
    once 1 and 8 are in.
12. **A backup or an export holds its files against a details write**
    (F4), as the shared upload does (`trackFileReading`), if 3 isn't
    chosen.

**Bigger, for kr37 to weigh**

13. **Big writes flushed before they replace** (F6): `sync_all` on the
    aside file in `fs_rename`'s replace, `append`'s last piece and
    `fs_copy`. The shell's, so a new build of every app; it costs a
    little time per big write. *Stores: in the shell the stores would
    get; not a reviewer's.*
14. **Built, 2.17.021** (`bringInBeside`, `idbClearAllBut`;
    tests/replacefirst.js); with no room for both, the old way, logged.
    **Replace brings the new library in before it clears the old**
    (F7), as a shared library's Replace did (`idbPruneAllExcept`).
    It needs room for both for a while, which a phone may not have:
    then as now, and said. *Stores: in main. A reviewer who imports a
    file and chooses Replace meets the dialog, not the fault.*
15. **Built, 2.17.020, for recordings made from now on**
    (`soundPrintOf`, `printSays`; tests/soundprint.js): at import, and
    for one replaced, converted, split or stitched. Joining, the
    folder search, the import's fill and a fill from another library
    go by it where a track has one. Not built: filling in the
    recordings there are today, and what a disagreement between
    devices does (below); those wait until no device is on a page
    that takes the new field for a person's change (TODO.md).
    **A revision names its sound** (F9, and the cost 2.17.004 names).
    The device that makes a revision hashes the sound once (it has the
    file) and the document carries it with the recording. "The same
    recording?" is then exact, costs no read of the shared library
    (128 KB a file today, 360 MB for a library of 2,790), and serves
    an import that knows a recording already here by its sound.
    Old revisions have none until something makes one. A change to
    the document, so after 5.
    Added, from talking it through with kr37 on 31 Dec (a design, not
    built): a device that joins and downloads makes none, they come in
    the tracks' entries; one is made from a device's own file only
    when it makes a revision or joins holding files of its own. For
    the recordings there are today, a computer that holds one could
    fill its fingerprint in while idle (never a phone or tablet, and
    not counted as a person's change). kr37: "different devices would
    validly come up with different fingerprints, indicating past
    errors." So a device that finds another fingerprint than the entry
    has doesn't overwrite it: it says so (the log, Library cleanup),
    and the shared library's own copy of that revision, read once,
    settles which is wrong. The filling in is then a check of the
    whole library across its devices.

**Added after reading the builder's conversation**

16. **Built, 2.17.018 and 2.17.020:** the import's fill compares with
    the shared library's copy (`fillTrackAudio`; tests/importfill.js;
    since 2.17.020 a track never replaced too, which .018 had left to
    its size), and a details write that fails has said so in the log
    since 2.17.010. The copy between two libraries here goes by the
    prints where both tracks have one (2.17.020), else by the listed
    size as before. **An import's fill, and a copy between two libraries here, know a
    recording as joining does** (F11): by the revision where both
    have one, else by `sharedSameAsServer` or `sameSound`, not by the
    listed size. And a details write that fails says so in the log
    (`bgLog`), not only in the console (F1's second part: today
    nothing tells kr37 that a file kept its old details). *Stores: in
    main; not a reviewer's.*
