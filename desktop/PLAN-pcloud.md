# pCloud for shared libraries, in the apps

A plan, written up on 28 Dec 2026 with kr37's yes. **Building it is
decided, if step 1 passes** (kr37, 28 Dec, to the conversation that builds
it: "The plan says building isn't decided. This is my yes, provided its
step 1 passes."). If fetching a file fails there, pCloud is out. Nothing is
built yet. On TODO.md since 24 Dec (kr37: "Let's just put pCloud on the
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
  should manage too. **Not yet tried with our own pCloud app:** step 1.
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

## The shape (proposed)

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
  by rclone's notes), in pieces if step 1 says they work.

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
- Afterwards the droplet isn't needed: there's nothing to renew, if step 1
  agrees. The token is kept where Drive's refresh token is.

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
  own trouble: both tried again later.
- **Free up space:** deleted files go to pCloud's Trash, and rclone's notes
  say its Trash can't be emptied with an app's sign-in. So it may not free
  anything at once, and has to say so.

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

1. The test, above. Results written here.
2. `pcloud.rs`, with `cargo test` against a stand-in on 127.0.0.1, as
   offering.rs has. token.php's part, with a stand-in for pCloud.
3. The page's adapter, on a test library, on the Mac.
4. The words, Help, privacy.html.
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
