# pCloud

How a shared library is kept in a pCloud: in the apps only, every request
made by the shell; the folder and its files, signing in through
token.php, saving without a lock, sending and receiving, what the page
says in a browser and in an older app, and what can go wrong there. As of
2.15.001 (28 Dec 2026). What a shared library is, merging, joining and
the guards that apply to every kind are sync.md; what the page shares
with Google Drive (the chooser, one account per library, Free up space)
is google-drive.md; the shell's side is desktop-app.md and, on the
`desktop` branch, `desktop/src-tauri/src/pcloud.rs` and
docs/history/shell.md. What was tested at pCloud before building, and
every number in it, is desktop/PLAN-pcloud.md. The words in brackets say
where the full entry is.

<!-- names not in the page: safe_rel, real_pcloud -->

## What this touches

A change here can reach these; read the other file's part first.

- **Sync** (sync.md): `pcloudFetch` answers the same requests as sync.php
  and `driveFetch` (state, stateid, changes, history, list, file, peaks,
  logs, log) with the same kind of answers, and `sharedFetch` sends a
  library whose `kind` is "pcloud" to it. A change to what sync asks of
  sync.php must be answered here too. What says "a cloud, not our
  server" asks `sharedInCloud`, which is true of both clouds.
- **Google Drive** (google-drive.md): pCloud goes through Drive's screens
  (`driveBeginSignIn`, `driveTakeSignInResult`, `driveHandleSignIn`,
  `openDriveChooser`, Free up space, the space line, the wrong-account
  dialog) with a `pc` case in each, and through Drive's words by `cloudT`,
  which takes pCloud's string of the same name where there is one
  ("driveChooseTitle" → "pcloudChooseTitle"). A new Drive string that
  names Google needs its pCloud twin, or pCloud's screen says "Google".
  `driveNeedsSignIn` is one flag for whichever cloud the open library is
  in.
- **The desktop app** (desktop-app.md): three commands of the shell,
  `p37_pcloud_ask`, `p37_pcloud_get`, `p37_pcloud_put`, and the sign-in's
  `p37_google_signin`, which pCloud uses unchanged. The shell says it has
  them by `pcloud: true` in its info (shell 2.15.0). `p37_pcloud_get`
  with a root writes into a library's folder, so it is on
  `desktopChangedRoots`' list and under the shell's in-place rule.
- **token.php**: one script and one config file for Google's sign-in and
  pCloud's. `op=status` says each by itself (`configured`, `pcloud`).
- **Offerings** (google-drive.md, "Offerings"): none from the cloud
  (`offeringCantWhy`); given from this device over local Wi-Fi still
  works, as from any library.
- **Screens** (screens.md): the words are in nine languages; Help's
  "Shared library" has "On pCloud"; privacy.html has its section.

## How it works now

### Why the apps only

pCloud's `getfilelink` refuses a web page: the link works only from the
address that asked for it, and a page isn't allowed to ask (the plan,
"Why not in a browser"; 1.x · 1 Nov, "pCloud"). The shell asks and
fetches instead, so the page never holds a download link, and pCloud's
API never sees a browser. kr37, 28 Dec 2026: build it for the apps, in
the first store versions if solid; in a browser pCloud is shown in the
list, not to be chosen, saying it needs the app; Google Drive stays the
one offered first.

- **In a browser**: `pcloudCantWhy` gives "pcloudNeedsApp"; the radio is
  there, disabled, with that line. A pCloud library met in a browser (a
  restore note, say) says the same, never "wrong join code".
- **An app whose shell is before 2.15**: "pcloudNeedsNewerApp" ("Update
  the app to use pCloud."), and nothing about pCloud is asked of that
  shell; everything else works as before (`pcloudByShell`).

### The library in pCloud

The app at pCloud has access to "Specific folder only": its token sees
one folder of its own as folder 0 and nothing else of the account. A
library is a folder there named as the library ("/" and what pCloud
refuses made "-", `pcloudFolderName`), holding `state`, `audio`,
`artwork` and `peaks` (`PCLOUD_SUBS`), and `logs` once a device sends
one. There is no marker file: a folder with those four is a library
(`pcloudFindLibraries` lists each top folder's folders, since pCloud's
recursive listing gave one level only).

- **A library's settings here**: `{kind: "pcloud", folderId, token,
  host, account}`; `host` is `api.pcloud.com` or `eapi.pcloud.com`, as
  the sign-in said (`PCLOUD_HOSTS`; the shell refuses any other).
- **Versions**: `state/<three digits, the thousand>/000123.json.gz`
  (`pcloudBucket`), always real gzip (`pcloudGz`; where
  CompressionStream is missing, `gzipStored` wraps the bytes unpacked,
  which every reader's gunzip takes). Who saved a version and what it
  changed are in the *name* of a small file beside it,
  `000123.c.<base64url of {by, w}>.json`, whose content is X-Changed
  (`pcloudNoteName`), so History's rows come from one listing, no
  downloads.
- **Listings are kept** per folder while the page is open
  (`pcloudListNames`), and added to as this device sends. A file not
  found there is looked for again by a new listing where it matters
  (`pcloudFindFile`), unless the list is under 15 s old.

### Every call has an end

`pcloudShell` is the one way to the shell's three commands. It puts the
page's own clock on each (`PCLOUD_ASK_MS`, 45 s; `PCLOUD_LIST_MS`, 2 min
for a listing), on top of the shell's own time limits, and turns what
the shell says about the network into the same kind of failure as a
`fetch` that didn't arrive, so sync's "offline, try again" handles it.
What the shell refuses as not PujaPlayer's to ask (a method off its
lists, a host that isn't pCloud's) is a bug's message, not offline.
pCloud's own refusals come with HTTP 200 and a result number
(`pcloudFail`): 2094, 2095 (revoked), 1000 and 2000 mean sign in
again; 2008, the pCloud
is full; 2005 on the library's folder, or one of its four missing, the
library is gone (`pcloudLibrary`); 4000 and 5001, slow down.

### Saving a version without a lock

As on Drive, there's no lock. `pcloudFetch` (state, POST) answers 409 if
the newest version isn't the base; else it uploads `<next>.json.gz` with
`renameifexists`, so of two devices saving the same number only the
first has the name ("000005.json (2).gz" is the loser's, deleted at
once). Then it lists again: any *other* version above the base means
another device saved meanwhile, under another number; this one deletes
its own and answers 409. Whichever came second always sees the first;
both may give way, and both merge and try again. Only then is the note
file written; failing to write it is let pass.

### Sending and receiving

- **Sending** (`pcloudUpload`): a small file in one `uploadfile`; a
  bigger one in pieces of `PCLOUD_PIECE` (8 MB) by `upload_create`,
  `upload_write` and `upload_save`. A recording kept as a file is read
  where it lies by the shell (`whereItLies`), never through the page.
  Between pieces it waits its turn (`sharedWaitForSending`), so playing
  is never held up. After a piece fails, `upload_info` says how much
  arrived, and sending carries on from there (three failures end it for
  this round); the upload's id is kept in memory by folder, name,
  size and the copy's own mark (`uploadMark`, 2.17.005: a copy with other
  details written in is never added to another's upload). A file already there under that name and size isn't sent again.
- **Receiving** (`sharedReceiveOnDisk`'s pCloud branch): the shell
  fetches a stretch of the file and writes it straight into the
  library's folder at its place, a piece at a time, each piece saying
  the file's size first. A recording not kept as a file comes to the
  page as bytes, as from Drive.
- **At once**: where many small things are read together (what versions
  changed, logs, finding libraries), no more than `PCLOUD_AT_ONCE`.

### Signing in (token.php)

"Use pCloud…" opens pCloud's approval page in the person's browser by
`p37_google_signin`, through `token.php?op=start&for=pcloud`. Back at
token.php with a code, `pcloud_token` changes it for the token at the
host pCloud named, checked against pCloud's two, and hands the app the
token, the host and its nonce. The secret never leaves the server, and
token.php keeps nothing. The token doesn't expire; it ends when the app
is unlinked in the account's settings at pCloud, or when the account
approves the app afresh, which reads here as "sign in again"
(`driveNeedsSignIn`). So token.php never asks pCloud for
`force_reapprove`: with it, each device signing in ended the sign-ins of
the devices before it (2.15.003). On pCloud's page Allow is the grey
button and Deny the coloured one; Help says so. A test build of the app
asks the test site's token.php, any other the main site's
(`pcloudTokenUrl`); both addresses are redirect URIs of the app at
pCloud. The settings `PCLOUD_CLIENT_ID` and `PCLOUD_CLIENT_SECRET` go in
the same config file as Google's.

One account per library, as on Drive: the account's address is kept with
the library, and a sign-in as someone else is refused with both named.

### What pCloud can't do here

- **Offerings from the cloud, and a reading join code**: nobody who
  hasn't signed in can read a file there. Settings shows neither.
- **Devices meeting** (the noticeboard for device-to-device sending) and
  the browser-to-app carry: not for a pCloud library.
- **Trash**: an app's token can't see or empty pCloud's Trash. What Free
  up space deletes stops counting against the space at once.
  `deletefolderrecursive` is allowed to the token but the shell doesn't
  ask it: a cancelled new library is removed folder by folder, only
  while empty (`pcloudRemoveIfUnused`).

### A page older than pCloud meeting a pCloud library

Released page 2.14.039 knows no kind but Google Drive's, so it takes a
library on pCloud for a server's. With no address in its settings, its
requests go to the page's own address, which answers with the page
itself and no version: it says "The shared library has gone back …
version 0" (kr37's Surface, 28 Dec 2026, put on the released version
with All settings' "Version to follow"). Nothing reaches pCloud, and
"put it up" fails. But a press on a track that hasn't arrived kept the
page's own file as that track's recording (found by the Wi-Fi thread on
2.14.039 in Chrome). Back on a page that knows pCloud the library
carries on; the "gone back" state isn't kept across a start. A page
that old can't be changed; `main` has had 2.15 since 28 Dec 2026 (#93),
so only a device that hasn't updated can meet it. What is done for the
pages after it:

- **A kind the page doesn't know is left alone** (`sharedKindUnknown`,
  in `sharedFetch`): nothing is asked of anyone, and the round fails
  with "update PujaPlayer" (`sharedFailText`). For the next kind of
  storage.
- **A web page is never a recording** (`looksLikeWebPage`): not kept
  when it comes (`sharedFetchFileOnce`; it's tried again next round),
  never sent on or exported (`audioLooksWrong`), and Library cleanup's
  Damaged files finds one kept earlier (`storedAudioDamaged`). This
  holds for every kind of shared library: a Wi-Fi's sign-in page is the
  same thing.

Not done: giving a pCloud library an address that never answers, so the
old page would fail as "no connection" (many places read a library's
address to tell a server's library from another's), and a warning in
"Version to follow" (the released page will know pCloud soon after).

### Free up space

`pcloudTidyPlan` gives the same plan as Drive's: every version older
than the days chosen and its note, never the newest, and the files no
kept version names. A version whose note says it exists but whose file
is missing is told apart ("lost"), and a list that looks short (a newer
version known here than listed there) deletes nothing.

## Decisions, and why

- **The shell holds a list of what may be asked** (`ASK` and `PUT` in
  pcloud.rs), so a page that went wrong can't delete a folder whole or
  reach another host with the token.
- **No marker file, no index**: fewer things to go out of step. A
  listing is the truth.
- **Buckets of a thousand** keep a listing small after years of
  versions.
- **Tried at real pCloud** on every kind of device kr37 has: Mac, Windows,
  Linux (.deb and .rpm), iPad and Android (28 Dec 2026). **Not
  tried, and let go** (kr37, 2 Jan 2027): a VPN (pCloud ties a download link to the address that asked;
  the shell asks and fetches in one go, so it should hold), Deny on the
  real page, the app unlinked in the account.

## Tests

- **pcloud** (tests/pcloud.js, against tests/fake-pcloud.js, the real
  token.php under `php -S`, and tests/fake-shell.js's three commands,
  which keep pcloud.rs's lists): token.php there and back, Deny, a host
  that isn't pCloud's; a browser; an older shell; making a library,
  cancelling, a taken name; version 1 and its note; recordings from
  where they lie, in pieces; a second device without CompressionStream;
  both ways; two saves at once, a tie, a fork; History's rows; a piece's
  answer lost; unlinked and signed in again; another account; full; a
  call that never answers; Free up space; the folder deleted.
- **The shell** (on `desktop`): `cargo test --lib pcloud::` against a
  stand-in, and `real_pcloud` (ignored unless asked for) against
  api.pcloud.com with a test token.
