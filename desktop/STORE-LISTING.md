# The App Store listing: drafts (TODO.md #1)

What goes into App Store Connect for PujaPlayer, drafted 29 Dec 2026 for
kr37 to change or approve. Nothing here has been sent. Google Play's texts
can start from the same words. Limits are Apple's, in characters.

**The tagline is kr37's own** (29 Dec 2026), and the texts follow it:
"Music player for meditation centers - excellent playlist editing, and
special features for pujas and retreats. Free, with no ads."

## Names and texts

- **Name** (30): PujaPlayer
- **Subtitle** (30): Music player & playlist maker (kr37's own, 29 Dec 2026)
- **Category:** Music. **Price:** free. **Copyright:** kr37's to give.
- **Support URL:** https://pujaplayer.com/support.html
- **Marketing URL:** https://pujaplayer.com/
- **Privacy policy URL:** https://pujaplayer.com/privacy.html
- **Keywords** (100): `puja,retreat,meditation,center,chanting,prayers,mantra,editor,audio,offline,waveform,buddhist,temple`
  (Apple already searches the name's and subtitle's words)
- **Promotional text** (170): Music player for meditation centers - excellent playlist editing, and special features for pujas and retreats. Free, with no ads.

**Description** (4000), kr37's own version of 30 Dec 2026. Suggested to kr37,
not yet answered: "Imports and exports to Music.app" would be read on an
iPhone as its Music app, which PujaPlayer can't reach; instead "Bring in music
and playlists exported from Music on a Mac, and export them to take back."

> PujaPlayer is a music player for meditation centers, with excellent playlist editing and special features for pujas and retreats. It plays your own recordings, in the order you set. It was made for the person at the back of the meditation room who needs the next track to be the right one.
>
> EXCELLENT PLAYLIST EDITING
> • Side-by-side interface.
> • A lossless track splitter is built in.
> • Drag tracks, whole albums or other playlists into place.
> • Add any length silences, stops, and bells on the fly.
> • Keep playlists in folders, and duplicate one to make the next.
> • Extensive undo and redo capability.
>
> FOR PUJAS AND RETREATS
> • A waveform seekbar lets you see and move around silences in the middle of a track
> • Put a stop between tracks, and the playlist waits there until you press play.
> • See the whole session at a glance, with what's playing and what comes next.
> • A track that can't be played is never skipped: PujaPlayer waits and tells you why.
> • Playing goes on with the screen locked, with controls on the lock screen.
>
> YOUR OWN RECORDINGS
> • Import files or whole folders from the Files app. Your library works without the internet.
> • Imports and exports to Music.app.
> • A waveform for every track, so you can go straight to the right place.
> • Edit names, artists, albums and artwork.
> • Even out loud and quiet recordings.
>
> ON SEVERAL DEVICES
> • Keep one library alike on several devices with a shared library, in your own Google Drive or pCloud.
> • Give a playlist to someone else by a link, or straight from your device over local Wi-Fi.
> • PujaPlayer is also free for computers, and runs in a web browser.
>
> Free, with no ads, no tracking and no account. PujaPlayer comes without recordings, apart from one short track to start with: you bring your own.

Don't name Android or its store in these texts: Apple's guideline 2.3.10
bars other mobile platforms from them.

## Review notes (App Review Information)

> PujaPlayer is a music player for meditation centers. It plays people's own recordings, with playlist editing and special features for pujas (prayer services) and retreats, and is for personal listening too. It needs no account, and everything can be tried without signing in.
>
> To try it: [the demo library's join code, or the offering's link: to be filled in]. Its sounds were made for this demo and belong to us.
>
> What is native: the app has its own audio player (AVAudioEngine), which keeps playing with the screen locked, with lock-screen controls. Libraries are ordinary files in the app's Documents folder, shown in the Files app. Folders are imported with the system's folder picker.
>
> Background audio: used only for playing the person's playlist. A playlist may contain timed silences and stops.
>
> Local network: used only to copy recordings straight between two devices on the same Wi-Fi, when one gives a playlist to another ("offering"). The system's question comes before the first such connection.
>
> Camera, microphone and photos: only when the person picks them in the system's own file chooser, for example to take a picture for an album's cover.
>
> Google Drive and pCloud are optional places a person can keep a shared library, in their own account. An offering is a playlist of the person's own files that they choose to share by a link.
>
> Updates: the app's screens are HTML and JavaScript shown in WKWebView. Fixes to them are fetched from the project's releases on GitHub, signed, and checked before use. They don't change what the app is for. The app follows only our released version. A converter for audio formats iOS can't play (ffmpeg, as WebAssembly, run inside WebKit) is fetched from pujaplayer.com the first time one is needed.

## App Privacy answers

"Collect", to Apple, is sending something off the device and keeping it
longer than it takes to answer the request. The app's privacy manifest
(`PrivacyInfo.xcprivacy`) says the same; keep the two alike.

- **Tracking:** none. **Advertising, analytics:** none.
- **Collected, for App Functionality only:**

  | Apple's kind | What | Linked to the person |
  |---|---|---|
  | Email Address | Send feedback, if one is given | yes |
  | Customer Support | the feedback message | yes |
  | Other Diagnostic Data | the logs chosen with feedback; a shared library's device logs on pujaplayer.com | yes |
  | Audio Data | a shared library's recordings on pujaplayer.com | no |
  | Other User Content | its playlists, names and artwork | no |

- **Not collected by us:** Google Drive and pCloud (between the device and
  the person's own account; pCloud's account email is asked for to show whose
  pCloud it is, and stays on the device); local Wi-Fi offerings (the meeting
  place keeps a device's name and a scrambled address for seven minutes at
  most, to join the two); imports; the pages' and the converter's downloads.

## Screenshots

One set for iPhone and one for the 13-inch iPad (Apple's page of sizes,
read 29 Dec 2026: 1320 × 2868 or 1290 × 2796 for the largest iPhone, 2064 ×
2752 or 2048 × 2732 for the iPad, either way up; PNG or JPEG, no
transparency; up to ten each).

**Taken 30 Dec 2026** in the Simulator, with the store build (shell 2.15.3,
page 2.15.012) and the demo library, approved by kr37 that day: iPhone 18 Pro Max,
1320 × 2868, four; iPad Pro 13-inch, 2752 × 2064, five. Playing with a stop
ahead, a silence counting, Edit Playlists, the Library, and on the iPad the
dark colors. They replace the set of 29 Dec, which showed bowls and bells.

App Store Connect's first iPhone box ("medium display", 6.1" or 6.3") refused
1320 × 2868 on 30 Dec: it takes 1206 × 2622 or 1179 × 2556. The four were
resized to 1206 × 2622.

The demo library is kr37's (30 Dec): a "Retreat day" of Sessions 1 to 4, with
the names of Buddhist prayers and made-up music, ours, with no bowls or bells.

## Only kr37 can answer

- **Encryption,** at the first upload. With shell 2.15.2 the iOS app uses
  only Apple's own encryption for its connections, besides checking
  signatures on its pages.
- **Content rights:** answered No, 29 Dec: the starter track, the only
  recording in the app, is our own (Morning Light, made by computer for
  PujaPlayer; before it, a recording of a tune that isn't ours). Any other
  starter has to be ours too, tune and recording.
- **Age rating, EU trader status, price and countries:** answered 29 Dec.
  4+; free; everywhere but mainland China, which asks for declarations of
  its own. The iPad app off on Macs.
