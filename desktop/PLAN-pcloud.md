# pCloud for shared libraries, in the apps

A plan, written up on 28 Dec 2026 with kr37's yes. **Building it is
decided, if step 1 passes** (kr37, 28 Dec, to the conversation that builds
it: "The plan says building isn't decided. This is my yes, provided its
step 1 passes."). **Step 1 passed on 28 Dec** (its results below): a file
comes back, whole and in stretches. kr37 was told what was found and what
it changes ("That's great news!"). **Built on 28 Dec, steps 2 to 4:** the
shell's part as shell 2.15.0 on `desktop` (written, not built into an app
yet), token.php and the page's adapter as page 2.15.001 on `dev`. How it
works as built is docs/notes/pcloud.md, which is the one to keep true;
this file stays as the plan and the test's record. Steps 5 and 6 are to
come. On TODO.md since 24 Dec (kr37: "Let's just put pCloud on the
TODO.md list").

**What it is:** a third place to keep a shared library, beside the droplet
and Google Drive: a folder in someone's own pCloud. A library like any
other, with one limit: **only the apps can use it** (Mac, Windows, Linux,
iPhone, iPad, Android), never a browser, and so not a copy installed from
the website or put on the Home Screen either. **kr37 is fine with that**
(28 Dec: "pCloud is functionality for apps."): once the stores approve
them, the apps become the main way of using PujaPlayer, and a browser no
place for a lasting library (desktop/PLAN-stores.md, "The home page").

**What it's for:** people who already have pCloud, kr37 and friends of his
among them. And kr37's own library: NOTES.md has him meaning to move it to
pCloud (1 Nov), so that the droplet holds only Centers'. Google Drive stays
the place offered first (TODO.md, "Droplet shares behind a switch").

**Best built in Claude Code on kr37's MacBook,** with the iPad and the
Pixel attached (28 Dec): it needs builds put on both, and a cloud session
can't reach pCloud (its network settings refuse the address).

## Why only the apps

- **pCloud won't give a file back to a web page.** Its page on
  `getfilelink` says the method can't be used from web applications, and
  that the referrer is restricted to pcloud.com. kr37's two runs of
  `pcloud-test.html` (3 and 4 Nov) agree: "Invalid link referer", with and
  without a Referer header. Signing in, listing and sending worked from
  the page. [docs/history/1.x.md, "1 Nov 2026 · pCloud"]
- **Programs that aren't web pages do it this way.** Read in their code on
  28 Dec: rclone (`backend/pcloud/pcloud.go`) signs in with OAuth, asks
  `getfilelink` for a link and downloads from it; pCloud's own Swift SDK
  for apps has the same call with the same kind of token. So the shell
  should manage too. **Tried with our own pCloud app on 28 Dec: it does**
  (step 1's results).
- docs/DRAFT-pcloud-request.md asks pCloud to allow it from web pages. If
  they ever do, the page's part of this plan serves browsers as well.

## Step 1: the test, before anything is built

On the MacBook, outside any browser. Nothing in the repository changes
but this file, which gets the results.

**With rclone, no code** (`brew install rclone`):

1. kr37, at docs.pcloud.com/my_apps: add `http://localhost:53682/` to the
   app's redirect URIs (rclone's address for signing in).
2. kr37 runs `rclone config` himself and types in the app's own Client ID
   and secret, not rclone's (which pCloud refused for some hours on 5 Oct
   2026). The secret and the token stay on the Mac, in rclone's settings
   file: never in the conversation, the repository or a log.
3. Send a 30 MB file, bring it back and compare; bring back a piece of it
   (`rclone cat --offset 1000 --count 1000`).

**If that fails, stop:** pCloud is out for the apps too. Say so in
docs/notes/google-drive.md ("Other storage looked at") and TODO.md.

**Then what rclone doesn't show,** by a small script (it reads the token
from rclone's settings file and never prints it):

| Question | Why it matters |
|---|---|
| Does a link asked for on one connection work on another, on Wi-Fi with IPv6, and with a VPN on? | Our notes say a link is tied to the address that asked for it |
| How long does a link last (`expires`)? | A long recording comes in pieces |
| Do `upload_create`, `upload_write`, `upload_save` work without `upload_info`? | `upload_info` gave HTTP 400 on 4 Nov; pCloud's SDK has all four. Without pieces, a broken connection starts a big recording again |
| A 1.5 GB file in one request, if pieces don't work? | The biggest recordings are over 2 GB |
| Two saves of the same version at once, `renameifexists`: still one winner? | It worked from the page; the whole of saving rests on it |
| Is a file just saved in the list at once, from another device? | Drive's list was sometimes behind (`sharedDriveSettleBase`) |
| What is answered once the app is unlinked in pCloud's settings? | It has to become "sign in again", not a failed sync |
| Does the token really not run out? | Our notes say only that it appears not to. rclone keeps no expiry date for it |
| Do deleted files still count in the space used, and for how long? | Free up space, below |
| An account in Europe (`eapi.pcloud.com`), if someone has one | Every call has to go to the account's own host |

### Results (28 Dec 2026, kr37's MacBook, his own pCloud, an account in the United States)

**It passes.** A 30 MB file sent, brought back and compared: the same;
a stretch of it (HTTP 206) the same. All of it with our own pCloud app's
token, from a program that isn't a web page.

**How it was signed in, which wasn't the plan's way.** pCloud's my_apps
page seemed not to keep `http://localhost:53682/` as a redirect address:
it said "Changes saved" each time and the address was gone (kr37, twice),
so rclone wasn't used. (It had kept it: the page shows what it had when it
was opened, until it's opened afresh. Seen an hour later.) Instead: pCloud's `authorize` with no redirect
address shows the code on its own page (its notes say so, and it did); a
small script, run by kr37 in his own Terminal, asked him for the Client ID
and secret there, took the code and changed it at `oauth2_token` (a POST,
the secret in the body). The secret and the token never came into the
conversation or the repository. The address the app already had,
`https://test.37player.com/pcloud-test.html`, shows that an https address
is kept.

**The app at pCloud** (kr37's screenshots of my_apps): access "Specific
folder only", all permissions; still named "37 Player", publisher and
website as of 1 Nov. So a token reaches only the app's own folder in that
person's pCloud. To the token that folder is folder 0, with no name and no
path; `listfolder` with `path=/` is the same folder.

**pCloud's approval page** (kr37's screenshot, 28 Dec): "Connect 37 Player
to your account", the app's icon, "This app is published by:" and the
publisher's name as given on my_apps, and "Specific app folder - A
dedicated folder named after your app is created within the Apps folder of
a user's pCloud." So the libraries lie in `Apps/<the app's name>`, and the
name and publisher there are what every person sees. **Renamed by kr37
the same day:** PujaPlayer, publisher kr37, website pujaplayer.com. The
token went on working and folder 0 was the same folder, its files in it. Of its two buttons, Deny is the coloured one
and Allow the grey one: Help has to say which to press.

| Question | Found |
|---|---|
| A link on another connection, IPv6, a VPN | Asked over IPv4 and fetched over IPv6, and the other three ways round: all HTTP 206. Both of a link's hosts answer. So a link isn't tied to the address that asked. **A VPN: not tried** |
| How long a link lasts | `expires` is 6 hours after it was asked for. Fetched again some minutes later: fine. Not tried: near its end |
| Pieces | They work, `upload_info` too (size, md5, sha1; HTTP 200). 25 MB in four pieces of 8 MB came back the same. **A piece sent a second time is refused** (result 2068, "Error writing to upload."), and so is a write that leaves a gap; the save then holds only what was written in order. So after a lost answer: ask `upload_info` for the size and go on from there, never send the piece again blindly |
| 1.5 GB in one request | Not tried: pieces work |
| Two saves of the same version at once | Six times, `renameifexists`: one got the name and the other "<name> (2).json", every time, and each was told which it got |
| In the list at once | Ten times, saved and then listed on a new connection a quarter of a second later: there every time |
| The app unlinked | **Not tried yet** (it ends the token; kr37 does it last). A made-up token is answered result 2094 ("Invalid 'access_token' provided."), HTTP 200, on `userinfo`, `listfolder` and `getfilelink` alike; a call an app's token may not make, result 1000 ("Log in required.") |
| Does the token run out | The answer that brought it has no expiry and no second token (`access_token`, `token_type`, `userid`, `locationid`). Only time shows more; the build treats 2094 and 1000 as "sign in again" whenever they come |
| Deleted files and the space used | `usedquota` went up by a 30 MB file's size and was back where it was straight after `deletefile`, and still 30 s later: what is deleted doesn't count. `trash_list` and `trash_clear`: result 1000, not for an app's token |
| An account in Europe | Not tried: nobody has one. The sign-in's answer names the host; `oauth2_token` is asked there |

Also seen: no such file is result 2009, no such folder 2005, both HTTP 200;
`createfolderifnotexists` says `created` true or false; a name with ":",
"?" and letters from other scripts is kept as it is; `listtokens`,
`listshares` and `sharefolder` are refused (1000, 2076), so nothing is
shared with another account through the app. Sending is as fast as the
line (1.4 MB/s here, the same as to another service).

**What the results change in this plan** (told to kr37, 28 Dec; the
sections below say it as it now is):

- Pieces are used for a big recording, 8 MB each as to Drive, and
  `upload_info` says where to go on.
- Free up space frees the space at once. Nothing has to be said about
  pCloud's Trash, which the app can't see or empty.
- No wait for a list to catch up (Drive's `sharedDriveSettleBase`).
- A library is a folder inside the app's own folder, in the pCloud of
  whoever signed in. Nobody chooses where, and the app can't see or touch
  anything else there. The folder is named by pCloud after the app.
- The token: kept where Drive's refresh token is, as planned. The
  conversation's worry (a token that never runs out, travelling with a
  copied library folder) is small now that it reaches only PujaPlayer's
  own folder; unlinking the app in pCloud's settings ends it.
- The sign-in's redirect addresses are exactly
  `https://pujaplayer.com/token.php` and
  `https://test.pujaplayer.com/token.php`, the same addresses Google comes
  back to, so token.php tells the two apart by its own `state`. The two
  from before (rclone's, and pcloud-test.html's) come out, and "Allow
  implicit grant" is set to Disallow: nothing of ours uses the token flow,
  and it gives a token with no secret asked (kr37 asked, 28 Dec; told so).

**Found later the same day, while designing the adapter** (the same
test sign-in and folder):

- `listfolder` with `recursive=1`, `nofiles=1` and `filtermeta` gave one
  level only, so libraries are found by listing each top folder.
  `filtermeta` trims the top `metadata` too, which keeps `contents`;
  `timeformat=timestamp` gives numbers.
- A stretch asked for at or past a file's end is answered 206 with
  nothing and `Content-Range: bytes N-(N-1)/N`, not 416. The shell makes
  it 416 for the page.
- `uploadfile` with `renameifexists=1`, the name taken: "000001.json.gz"
  becomes "000001.json (2).gz". Without it, the same name keeps its
  fileid and the content is replaced. This is what saving without a lock
  stands on.
- `upload_write` of a piece again, or leaving a gap: result 2068.
  `upload_info` has `size`. `upload_save` returns one `metadata`;
  `uploadfile` a list of them, and `fileids`.
- A name like `000001.c.<base64url>.json` is kept as it is, and names up
  to 1000 characters; "/" and "." are refused as folder names, 2001;
  folder names are case-sensitive.
- `deletefolder` on a folder that isn't empty: 2006. A deleted folder's
  `listfolder`: 2005. `deletefolderrecursive` is allowed to the app's
  token; the shell doesn't ask it. A full account: 2008.
- `userinfo` has `email`, `quota`, `usedquota`.

**The app's folder keeps its first name** (kr37's screenshots, 28 Dec):
after the app was renamed PujaPlayer at pCloud, the folder in his account
is still My pCloud/Applications/37 Player, and a library made after the
rename went there. Guessed, not tried: an account approving the app for
the first time gets Applications/PujaPlayer, and the folder can be
renamed in pCloud's file manager. **To find out in the unlink test:**
whether signing in again after unlinking gives the same folder back, or
a new one with the libraries left behind in the old (which
"Sign in to pCloud again" would then have to say). The redirect URIs
and "Disallow" are set (his screenshot).

**Approving afresh ends the sign-ins before it** (28 Dec, build 125d on
kr37's Pixel and iPad): with `force_reapprove=1` in the approval
request, the iPad's sign-in left the Pixel's token, and the test's,
answered 2095 "Revoked". token.php no longer asks for it (2.15.003),
and two sign-ins then both last (the same evening, both devices' logs). New sign-ins
since the rename have their folder at Applications/PujaPlayer, the same
one for both devices.

## The shape (proposed)

As built, with what changed from the proposal: docs/notes/pcloud.md. In
short: no marker file (a folder with the four folders is a library);
versions in folders of a thousand; who saved a version and what it
changed in the name of a small file beside it; a save uploads with
`renameifexists`, looks again and gives way to any other version above
its base; the shell holds the list of what may be asked of pCloud.

### Everything through the shell

Listing and sending worked from a web page, but only the test site's, in
Firefox; the apps' page has another address (`tauri://localhost`), and
WebKit can't send a gigabyte in one request. One way for all of it is
simpler than two, so the page makes no request to pCloud itself.

A new module, `pcloud.rs`, beside `offering.rs` and with its habits: an
end to every wait (30 s to connect, 30 s to an answer, 60 s with nothing
arriving), the token and the links kept out of every error handed back,
recordings never through the page. offering.rs itself stays as it is: it
asks Google only, and only reads. Three commands:

- **Ask:** one of a short list of methods (`listfolder`,
  `createfolderifnotexists`, `deletefile`, `userinfo` …), its answer
  handed to the page. Not any method the page likes to name.
- **Get:** `getfilelink`, then the file or a stretch of it, onto the end of
  a file in the library's folder, or to the page if small. A link that is
  refused is asked for once more, then given up.
- **Put:** from a file in the library's folder or from bytes of the
  page's, always with its length said (pCloud takes no chunked encoding,
  by rclone's notes). A big recording goes in pieces of 8 MB
  (`upload_create`, `upload_write`, `upload_save`); after an answer that
  didn't come, `upload_info` says how much is there, since a piece sent
  twice is refused (step 1).

Only `api.pcloud.com` and `eapi.pcloud.com` are asked, and only hosts under
pcloud.com downloaded from. `p37_shell_info` gets a `pcloud` flag, so a page
knows which apps can. The page's middle number and the shell's go up
together (2.15, if nothing has taken it first).

### Signing in: token.php, no shell change

`p37_google_signin` takes any `token.php` address, on every platform, so
pCloud's sign-in goes the way Google's does:

- **pCloud's code flow, not its token flow.** The token flow's answer
  comes after the `#`, which never reaches token.php. The code flow comes
  back to it with `code`, `state` and `hostname`; token.php trades the code
  at that host's `oauth2_token` with the app's secret, and sends the token
  and the host back to the app as it does Google's.
- **`hostname` is checked before it's asked** (only pCloud's two API
  hosts): the secret is sent there.
- The Client ID and secret go in the settings file outside the web root,
  beside Google's; `op=status` says whether they are there. Both sites'
  `token.php` addresses go into the pCloud app's redirect URIs. kr37 does
  both, and deploys.
- Afterwards the droplet isn't needed: there's nothing to renew, as far as
  step 1 could show (the token comes with no expiry). The token is kept
  where Drive's refresh token is. It reaches only the app's own folder in
  that pCloud ("Specific folder only").

### The page: an adapter like `driveFetch`

`pcloudFetch` answers sync.php's requests from the pCloud folder, behind
`sharedFetch`, with "pcloud" added to `SHARED_WHERE_KINDS`. The merging,
the rounds and History stay as they are. About sixty lines of the page
name `gdrive`; each needs a look, since many mean "not the droplet"
rather than "Google".

What Drive has and pCloud hasn't, or does differently:

- **No notes of our own on a file** (Drive's `appProperties`). What marks a
  folder as a library, and its name, go in a small file in it; who saved a
  version and what it did, in that version's `.changes.json`.
- **Saving a version:** `uploadfile` with `renameifexists`. The one that
  comes back renamed ("000002 (2).json") lost: it deletes its own and
  answers 409, and the merge goes on as today. Two files never have the
  same name, so there's no "earliest one counts".
- **Errors come as HTTP 200 with a `result` number:** 2008 is a full
  account (treated as `driveFull`), 4xxx too many requests, 5xxx pCloud's
  own trouble: both tried again later. 2094 and 1000 are "sign in again";
  2009 and 2005, not there.
- **Free up space:** what is deleted stops counting at once (step 1). The
  app can't see or empty pCloud's Trash, and needn't.
- **Where a library is:** a folder in the app's own folder, by its id. No
  folder is chosen, and no list has to settle.

### Not in it

- **Offerings by a link** from a pCloud library. One given over the same
  Wi-Fi works from any library already.
- **Several pCloud accounts on one library.** One account on every device,
  as with Drive's simple setup.

## Saying that it's for the apps only

- **Where a library is made or joined,** in an app: pCloud as a third
  choice, with "Every device that uses this library needs the PujaPlayer
  app. It can't be opened in a browser." **One device that can't have the
  app rules pCloud out for that library** (the apps need iOS 15,
  Android 7, macOS 10.15.4 or Windows 10).
- **In a browser:** see "For kr37", 2.
- **In an app whose shell is too old:** "Update the app to use pCloud",
  with the way to do it there, never a failed sync.
- Help 125 and 135, the home page, and privacy.html (what goes where), in
  the same commit as the page. All new words in nine languages.
- The stores' privacy answers (desktop/PLAN-stores.md) looked at again.
- NOTES.md, where it says what keeps a shared library and that individuals
  use their own Google Drive.

The apps and the browser would differ here on purpose, which NOTES.md's
"The apps keep step with the page" otherwise rules out: kr37's word of
28 Dec, above, is the exception.

## Steps

The shell's part goes on `desktop` (its log, docs/history/shell.md), the
page's on `dev`.

1. The test, above. Results written here. **Done, 28 Dec.**
2. `pcloud.rs`, with `cargo test` against a stand-in on 127.0.0.1, as
   offering.rs has. token.php's part, with a stand-in for pCloud.
   **Done, 28 Dec** (shell 2.15.0; `real_pcloud` passes at api.pcloud.com).
3. The page's adapter, on a test library, on the Mac. **Written and
   tested against stand-ins, 28 Dec** (tests/pcloud.js, page 2.15.001).
   The same day the page was tried at real pCloud through a proxy
   standing where the shell's requests go (one new trial library,
   removed again): all passed (docs/history/2.15.md, 2.15.001). In the
   Mac app itself: waits for the first build and for token.php with
   pCloud's settings on the test site.
4. The words, Help, privacy.html. **Done, 28 Dec**, in nine languages.
5. A d build on the Mac, the Surface, the iPad and the Pixel: join, a
   change each way, two devices saving at once, a recording over 1 GB,
   the connection cut halfway, the app unlinked at pCloud. Then the Linux
   app, which has to be installed again by hand.
6. A real library, by copying one to pCloud and leaving the old one where
   it is until the new one has been used for a while.

**The stability questions** (NOTES.md) it touches: 1 (transfers wait while
something plays, as now), 3 (a new crossing: every call has an end, on
the page's side too, since `desktopInvoke` has no limit of its own), 4 (no
clock of its own: what failed waits for the next round), 6
(transfers off the shell's main thread), 8 (one way for all of it).

## Decided (kr37, 28 Dec 2026)

His answers to what this plan asked, given with the yes:

1. **In the first store versions,** "if it's solid by then". It goes out
   in one new app build with the other shell changes that are due: a .37p
   double-clicked opening the app (Mac, Windows, Linux), file names with
   ":" allowed where the system allows them. The newer wry stays out
   until a release has the fix our patch is for. What else needs the
   shell is asked of him once, in one list, the in-place limit in the
   shell itself among it.
2. **In a browser, pCloud is shown in the list,** saying it needs the app.
3. **Google Drive stays the one offered first.**
4. **The name on pCloud's approval page:** he is to be reminded to look
   at it (the app was approved on 1 Nov, before the change to PujaPlayer).

And how it's built: only a new test library, never his real ones (so
step 6 isn't part of this work); an app with an older shell says "Update
the app to use pCloud" and otherwise works as before; the droplet is his
(token.php and its pCloud settings: exact steps for him); he is asked
after the test, before the first build with all of this in it, and before
anything goes to `main`.

## Read on 28 Dec 2026

- pCloud: docs.pcloud.com, `getfilelink`, `authorize`, `oauth2_token`,
  `uploadfile`; its SDK, github.com/pCloud/pcloud-sdk-swift.
- rclone: `backend/pcloud/pcloud.go` (26 Dec 2026) and rclone.org/pcloud;
  its forum, "pCloud remote client_id seems invalid or expired?" (5 Oct).
