# Details travel alone: a recording is sent only when its sound changes

A plan, 9 Dec 2026 ("Cleanup 9k"). Read again against the code on 30 Dec
2026 (page 2.16.002): "How it works now" is as of that day, before any of
this, and what the reading found is marked "found 30 Dec". **Decided the
same day:** kr37, on the question "Build 'details travel alone', so a
rename never sends a whole recording?", chose "Build it as recommended",
which settles the four questions at the end as recommended there. Being
built on `dev` in the order below; what is done is in docs/history/.

## Why

kr37, 9 Dec 2026, after his race test of 2.9.018 (reports
2026-12-09-162534-b63fc3, -162551-f09a6e: one title edited three times on
two devices, each edit a new 129 MB revision of the recording, sent and
received):

> I'm wondering about the whole "download your files for tiny meta
> changes" scenario. I wonder if it'd make more sense for text and meta
> changes to be sent in their smallest ways, and the local devices make
> their own changes? It's tricky - on one hand, I'd wish for the visible
> libraries on disk that a user can themselves copy in Finder/Explorer -
> that those would be up to date with meta changes in 37 Player, but
> syncing whole audio tracks for a few bytes of meta change seems
> wasteful too. I'm not sure what's best.

This plan keeps both: the files on disk stay current on every device, and
nothing big is sent for a few bytes of details.

## How it works now

- A track's **details** (title, artist, album, track number) are fields in
  the library, and travel in each version of the shared library at once.
  Its **picture** is a file of its own (`artRev`), sent on its own.
- The device where they're edited also **writes them into the recording**
  (`rewriteFileTagsIfPossible` → `blobWithCurrentTags`), unless it's in
  Playing's player (2.9.004: written once it has left it, after a close
  too since 2.15.028), used in place, or too big. The picture goes in too.
- **Every write of a recording is a new revision** (`idbPut` gives the
  track a new `audioRev`, with this device as `audioFrom`), and a new
  revision is sent whole and received whole by every device. A title
  edit on a 129 MB teaching is 129 MB up from the editing device and
  129 MB down to each of the others.
- **Since 2.15.026 the apps write a recording of any size** (kr37, 30 Dec:
  the files people take from the library's folder kept up to date), so
  there a title on a 1 GB recording is 1 GB up and 1 GB down to every
  device. Only in WebKit's browser storage is one over 256 MB still left
  alone (1.4.187; an Ogg or WebM that big in the apps too,
  `tooBigForDetails`): for those only the details travel already.
- **The earlier revision stays in the shared library:** on the droplet
  until `cleanup` no longer keeps a version that names it (30 days), on
  Drive and pCloud until someone runs Free up space. Three titles tried on
  a 1 GB recording are 4 GB there.
- **The same day's other writes go the same way:** Check library's
  eleventh step (2.15.020, .024) writes details into the files that lack
  them, each one sent whole. A split's pieces and a stitched track have
  theirs from the start (2.15.018, .027), so they go up once.
- **The files are what people take:** a drag out of Library gives the
  recording where it lies (2.16.000), as Finder or Explorer does.
- When two devices edit the same track at once, each makes its own
  revision; one wins and the other is downloaded again (2.9.018 and
  2.9.019 made this safe, not cheap).
- **The readable names already work the way this plan proposes:** after
  every save, a folder library renames its own files to follow the
  details (`scheduleRecordingRenames` → `renameRecordings`), whichever
  device changed them. Nothing about a name is sent.

## The proposal

1. **A recording's revision means its sound.** It changes when the sound
   changes: an import, Replace file, converting, the Splitter, a recording
   repaired. Writing details or a picture into the file makes no new
   revision: a write of its own kind, like sync's own writes today
   (`syncWritingFiles`), that `idbPut` doesn't count as a new recording.
2. **Each device writes the details into its own copy,** the editing
   device and every device receiving the change alike: when a version
   brings new details or a new picture for a track whose sound it already
   has, the track is put on the list to write (`retagWaiting`, which
   already waits while the track is in Playing's player, and
   `retagWhenFreeSoon`), as the readable names are renamed now. 2.9.019's
   `tagMetaInFile` leaves a file alone that already says it.
3. **Only where someone can see the files** (to decide, below): a library
   kept as a folder (the desktop app, Chrome and Edge's folder libraries).
   In a browser's own storage nobody can see the files, and exports and
   backups already write the current details into what they give out, so
   those devices would skip the write: no reading a big recording into
   an iPad's memory for a title.
4. **What the shared library holds:** each recording as it was first sent,
   with the details it had then. A device receiving it writes the current
   ones in on arrival (folder libraries). The shared library is a
   transport, not a place people open; its recordings are still complete,
   playable files.
5. **Sizes:** a recording's `fileSize` in the library stays the size of
   the shared library's file (the sound's revision as sent). The size of
   this device's own copy, which its details change, is kept apart as a
   field of this device's (with the waveforms, `SYNC_LOCAL_TRACK_FIELDS`),
   and so is `fileTags` (what this device's file holds).

## What has to change with it

Everything that knows "the same recording" by its size or its bytes, since
two devices' copies of one sound would differ in their details:

- `sharedSameAudio` compares revision and `fileSize`: the revision alone,
  with the shared size, is right again once (5) holds.
- Check library's size step sets `fileSize` from the stored file: it sets
  this device's own size instead (and stops making other devices download
  again, the known side effect, sync.md "What this touches").
- A folder library's search for recordings it already has
  (`sharedLinkKeptRecordings`, exact size) and joining's comparisons
  (`sharedAdoptSameFiles`, `sharedReconcileAudio`'s case 1: the first and
  last 64 KB) compare **the sound's bytes**, past the details: for MP3,
  after the ID3v2 tag and before an ID3v1 or APE tag at the end; for M4A,
  inside `mdat`; FLAC, WAV, AIFF, Ogg and WebM by their own blocks. The
  tag writers already know where the sound lies (they copy it as it is);
  one helper, the sound's byte range, would serve them all. Without it,
  a device given the music by USB stick would download the whole library
  again (sync.md, "Joining with plain files keeps this device's copies").
- The TODO's folder-link fix (link only when the shared library's copy
  matches) uses the same helper.
- History and Bring back: a track changed only in its details no longer
  has a recording to bring back, which is smaller and simpler.
- Backups (`audioChangedSinceBackup`) already notice a rewrite by the
  stored file's own revision mark: unchanged.

Found 30 Dec, reading the code:

- **What goes up under a revision's name is whichever copy gets there
  first,** with the details that device's copy has by then: any device
  holding the revision sends it (13 Nov), again when the shared library
  has lost it. So the document's `fileSize` and `fileTags` say what the
  recording was when its revision was made, and the shared copy may
  differ by its details. Receiving already goes by the size the shared
  library itself gives (`sharedReceive`). What must stop trusting the
  document's size to the byte: joining's "the server's copy is damaged"
  (`sharedReconcileAudio`, case 3: another size there, so this device's is
  kept and sent).
- **`fileTags` is needed twice:** the document's, with the recording (as
  now, `SYNC_AUDIO_FIELDS`), is where a device that receives it starts;
  this device's own says what its file holds since. `effectiveTagMeta`
  then writes just the details changed since the recording was made, and
  `tagMetaInFile` leaves a copy alone that has them already.
- **Copies between libraries and from an offering** are told apart by
  size where both give one (`bringInFill`, `copyToLibraryNow`): by the
  revision, or the sound.
- **Nearby needs nothing:** it already gives this device's own copy at
  its own size (`nearbyFillFiles`) and checks what arrived against the
  giver's bytes (`nearbyCheckArrived`). A details write waits while the
  file is being read to be sent or given (`trackFileReaders`), as a
  rename does.
- **Check library's eleventh step becomes each device's own:** nothing it
  writes is sent, so "on one device is enough" ends, and it can take a
  file whose details differ, by this device's `fileTags`
  (`detailsBehind`).
- **Room on the disk on every device:** a big recording is written beside
  the old one (2.15.026: its size and 500 MB free), now on each device
  that receives the change. One without room leaves it and says so in its
  log, as the editing device does.

## While devices run different versions

The library document doesn't change shape, so old and new pages share a
library during the update:
- an old page still makes a new revision for a title edit; new pages
  receive it as a new recording, as now;
- a new page's title edit reaches old pages as details only: their
  library shows it at once, their files keep the old details until their
  page is updated and writes them. Nothing is lost.
- an old page's Check library could still set `fileSize` from its own
  file: the known side effect, as now.

No conversion of existing libraries: every file already has its details
in it, and from the change on each device keeps its own current.

## Costs and risks

- **The sound's byte range for every kind** is the one real piece of new
  code, and it's where a mistake would cost a big download (a USB-stick
  join) rather than a wrong recording. MP3 and M4A first (nearly every
  shared library holds only these), the rest may fall back to downloading.
- **Writing on every device:** in the desktop app an in-place write is
  small (the details, then the sound copied on disk). In a Chrome or Edge
  folder library a rewrite reads the file whole through the page, as an
  edit there does now; once per change per device.
- **The 2.9.004 rule holds everywhere:** a track in Playing's player
  keeps its file until it has left it, on each device.
- **Files in the shared library carry old details.** Only a person
  opening the server's folder or Drive's folder directly would see that.

## What it removes

- Sending and receiving a whole recording for a title, artist, album,
  number or picture: the 129 MB race above becomes a few hundred bytes.
- The earlier revisions kept in the shared library for each such edit.
- A faulty write reaching everyone: the shared library's copy is never
  rewritten for details, so a device's copy that a write spoiled is
  fetched again as it was.
- Two devices' rewrites racing to be the shared recording.
- A phone or iPad uploading a big recording because someone tidied a
  title on it.

## Tests

- A title edit on one device: no recording sent; the other device's
  library has it at once and, in a folder library, its file too, after
  leaving Playing's player; in browser storage, the file untouched (if
  decided so).
- Both devices edit at once: one title wins, each writes it, nothing sent.
- A picture: its own file sent; written into each folder library's copy.
- A USB-stick join with files whose details differ: nothing downloaded.
- Check library on a device whose details differ: no download elsewhere.
- An old page and a new page in one library (`old.html`).
- reconcile, share, tagdisk, retagplaying, retagsame, sizecheck, relink,
  folderlib, copied.

## Order of building

1. The sound's byte range, MP3 and M4A, with its own tests. **Built,
   2.17.001** (`soundParts`, `soundMark`, `sameSound`).
2. Joining and the folder search compare sounds; the folder-link fix.
   (After step 3: a copy taken over by its sound needs its own size said.)
   **Built, 2.17.004** (`sharedSameAsServer`: the same file, or the same
   sound read from the shared library a few bytes at a time,
   `sharedServerReader`). The folder search compares with the shared
   library's copy where it has one; with none, a file of exactly the size
   is still taken (TODO.md). Joining's case 3 no longer calls the
   server's copy damaged by its size alone (2.17.005): a copy sent under
   a revision's name may be another size than the revision's.
3. The per-device size and `fileTags`; Check library's size step. **Built,
   2.17.003** (`sizeHere`, `tagsHere`, `trackCopyIs`), as this device's own
   fields on the track, in every library since 2.17.005 (a library with
   no source may gain one, and its files' sizes must not become the
   revisions').
4. Details and pictures written without a new revision, here and on
   receiving. **The first half built, 2.17.005:** a details write on the
   device that edits makes no revision and sends nothing
   (`idbPutDetails`); it waits while its file is being sent, and the
   sender waits for one under way. Since two devices may now hold
   different bytes under one revision's name, a file sent in pieces
   carries a mark of the copy it is (`uploadMark`; sync.php 2.17.005,
   `put_piece`), so two copies' pieces never join in one file.
   **The second half built, 2.17.006:** a folder library writes
   into its own file what another device changed, a recording that
   arrives behind the library, and what Undo put back (`detailsCameNote`,
   `detailsCameRun`): one at a time, while something plays only where the
   device's switch allows background work (2.17.007), the list kept for
   the next start. Not built (kr37, 2 Jan 2027: leave it so): the editing device in a
   browser's storage still writes its own copy (the first question's "to
   consider").
5. The other kinds' byte ranges. **Not built, and not to be** (looked at 31 Dec; kr37, 2 Jan 2027):
   read against the code, nothing would ask. The sound is compared at
   joining and by the folder search, against a shared library's copy,
   and a shared library holds only MP3 and M4A (`trackMatchesPolicy`,
   2.5.060: every other kind is converted before it is sent). A rule
   with no caller is code to keep true for nothing. Where it could
   serve later: an import that knows a file already here by its sound
   (`storedAudioMatches` goes by whole files), in any kind.

## The four questions, as decided

kr37, 30 Dec 2026: "Build it as recommended". What was recommended, by
Claude that day: **build it.** Lifting the limit in
the apps the same day (2.15.026) is what made the 1 GB case real, and the
aim behind it (the files in a library's folder always say what the
library says) is met here on every device, not only the one that edited.
Each question, with the answer that stands:

- Write received details into the files only in folder libraries (the
  ones people can see), or in a browser's storage too?
  *Decided: folder libraries only,* which is every app and Chrome's
  and Edge's folder libraries. In a browser's storage nobody can take a
  file, an export writes the details as it goes, and a rewrite there is
  the costly and risky kind (read whole into memory; WebKit's storage,
  `putRewrittenAudio`). To consider with it: the editing device in a
  browser's storage stops writing too, so there is one rule and no size
  limit left in WebKit.
- The picture written into each device's copy as well, or only the
  details (the picture travels and shows either way)?
  *Decided: the picture too.* It's what iTunes and Music show for a
  dragged file, and the cost is this device's disk only. Written once
  both the recording and the picture are here.
- Version: the third number as usual, or a middle number, since a page
  from before it keeps sending whole recordings for edits?
  *Decided: the third number.* The middle one follows the shell, and
  nothing here needs a new shell; old and new pages share a library
  safely (above).
- Before this or after it: "each stored recording records the revision it
  is" (sync.md, Agreed, not built), which (5) leans towards.
  *Decided: with it; built without it (2.17.003), for kr37 to overrule.*
  The two fields are on the track, not beside the stored file, and
  nothing in these steps would read a stored revision; docs/history/2.17.md
  says why. It stays under Agreed, not built. As first recommended: step 3
  of the order above keeps this device's own size and
  `fileTags` beside each stored recording; the revision it is goes in
  the same record, and the older idea is done.
