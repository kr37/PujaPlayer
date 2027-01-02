// The iOS app's own player (shell 2.10.3).
//
// Why: a page in WKWebView is suspended once the app is off screen with
// nothing of WebKit's playing, so the page's clocks (a silence's time, the
// move to the next item, a stop's lock-screen Play) can't be relied on with
// the screen locked. A first try handed the session over as the page left
// the screen; iOS refused to start this player's sound once the app was in
// the background (kr37's iPad, 16 Dec 2026). So on iOS this is the page's
// main player all the time (kr37: "#1 priority is playback reliability";
// the page's `iosNativeElement` stands in for its audio element): it holds
// the playing playlist and is the only thing that moves from one item to
// the next. The page gives it the playlist and the item to play (`play`),
// keeps it up to date (`update`), presses its buttons (`pause`, `resume`,
// `seek`, `next`, `previous`) and follows it (`state`).
//
//  - The app's audio session is .playback (Background Modes → Audio in
//    Info.plist), started while the app is in front.
//  - AVAudioEngine: a player node reads each track's file into a mixer
//    node (`conv`), which takes any file's format, then an EQ unit with no
//    bands, only its overall gain (−96…+24 dB): the page's loudness
//    and slider together, so a quiet track is turned up as well as down.
//    No limit at the peak: loud moments clip, as the page's do (kr37, 29 Nov
//    2026). Only the player node's connection changes with a file's format
//    (rate, channels); the EQ's never do: reconnecting it with the engine
//    running threw in AVAudioEngineGraph::UpdateGraphAfterReconfig and the
//    app ended (kr37's iPad, 16 Dec 2026, at the start and end of a track
//    whose format differed from its neighbours'). A mixer's input can be
//    reconnected while it runs.
//  - The engine keeps running through silences, stops and pauses, which
//    keeps the app awake with the screen locked and the lock screen ready:
//    without limit at a stop, 30 minutes after a pause or the playlist's end
//    (as the page's stop and pause holds).
//  - A silence is timed in real time while the engine runs; its end moves on.
//  - A stop waits; the lock screen's Play goes on past it. Play only plays
//    and pause only pauses (the headset's toggle toggles).
//  - Lock screen: ±10 s (in a silence, its own time; forward past its end
//    ends it), next and previous (keeping playing or paused; previous first
//    goes back to the start of an item past its first half second), and the
//    position slider.
//  - An interruption (a call, an alarm, another app's sound) pauses. What
//    happens at its end is the page's Use of this device (`waits`, with
//    `play` and by itself; shell 2.14.9, kr37, 27 Dec 2026). A Center's
//    device, and any device the page hasn't spoken for: when it ends with
//    "should resume", playing goes on. A Personal device: it stays paused,
//    "should resume" or not, and only a person starts it again (what took
//    the sound can't be known, and a voice message is often followed by
//    another). Headphones pulled out pause. A change of the sound's route
//    restarts the engine where it was.
//  - A player of the page's own (a preview, on Edit Playlists or the
//    Library, the Splitter's) never stops this one (`over`, shell 2.17.8;
//    kr37, 2 Jan 2027). iOS takes WebKit's sound for another app's: started
//    over this one it "interrupted" it, with a fade, and its own first tap
//    didn't play (kr37's iPad, 16 Dec 2026). A session that mixes isn't
//    interrupted by one that doesn't, so the page says 1 before its player
//    starts and the session mixes while it plays, and 0 once none has played
//    for a second. Only meanwhile: a session that mixes isn't on the lock
//    screen. Play here, the lock screen's Play and leaving the screen take
//    the sound back too, which stops the page's player. With nothing playing
//    here the session is given up instead, the place kept (`letGo`).
//    `release` does that always: a page from before 2.17.038 asks for it.
//  - Speed (shell 2.14.6; `rate`, and with `play`): 0.25 to 4×, tracks
//    only (a silence keeps its length), the pitch kept by Apple's time-pitch
//    unit between the mixer and the EQ. The unit is in the sound's path only
//    while the speed isn't 1, so at 1× the sound is what it always was; it
//    goes in and comes out with the engine stopped (see above: connections
//    aren't changed while it runs) and the track started again where it was.
//    The node's place counts the file's frames, so the place and the track's
//    end follow the speed by themselves (tried offline on a Mac, 27 Dec 2026:
//    3.1 s of a file in 2 s at 1.5×; the unit holds about a tenth of a second).
//  - A track whose end the node never tells (its callback) is moved on from
//    by the clock, two seconds after its last frame.
//  - What happened is kept in numbered lines for the page's playback log.
//
// Also here, for the shell: `chooseFolder` (a folder from the Files app,
// for Import → A folder: the app may read it until it ends, which is long
// enough to copy its recordings into the library; files still in iCloud are
// asked for and waited on a little), `openUrl` (a web page in Safari) and `signin`
// / `signinClose` (Google's sign-in in Apple's sheet for it,
// ASWebAuthenticationSession: the app stays in front, so the shell's
// one-time 127.0.0.1 address can hear the answer, as on a computer).
import AuthenticationServices
import AVFoundation
import MediaPlayer
import Network
import Tauri
import UIKit
import UniformTypeIdentifiers
import WebKit

struct NativeItem: Decodable {
  let id: String
  let kind: String  // "track", "silence" or "stop"
  let file: String?  // a track's file (absolute)
  let title: String?
  let artist: String?
  let album: String?
  let seconds: Double?  // a silence's length
  let db: Double?  // a track's gain in dB
}

struct PlayArgs: Decodable {
  let items: [NativeItem]
  let index: Int
  let position: Double
  let playing: Bool
  let rate: Double?  // the playlist's speed (none: 1)
  let waits: Bool?  // after an interruption, wait for a press of play (none: carry on)
}

struct UpdateArgs: Decodable {
  let items: [NativeItem]
  let index: Int  // the item playing, in the new list (−1: not there)
}

struct ValueArgs: Decodable { let value: Double? }

struct NativeState: Encodable {
  let has: Bool  // given a playlist
  let id: String?  // the item it's at
  let kind: String?
  let index: Int
  let position: Double  // seconds into the track or silence
  let duration: Double
  let playing: Bool
  let atEnd: Bool  // past the playlist's last item
  let failed: String?  // the last track that wouldn't play
  let held: Int  // waiting at a track that can't be played: a number, new for each wait; 0: not waiting
  let heldWhy: String?  // "missing" (no recording here) or "failed" (it won't open)
  let heldPlay: Bool  // it was to play
  let heldFor: Double  // seconds
  let active: Bool  // holds the app's audio session
  let over: Bool  // shares the sound with a player of the page's own
  let rate: Double  // the speed tracks play at
  let events: Bool  // it tells its changes (tellChanges)
  let logTo: Int  // the number of the last log line
  let log: [String]  // the lines after the number asked for
}

class NativeAudioPlugin: Plugin {
  private let engine = AVAudioEngine()
  private let node = AVAudioPlayerNode()
  private let eq = AVAudioUnitEQ(numberOfBands: 0)
  private let conv = AVAudioMixerNode()  // any file's format in, the EQ's fixed format out
  private let pitch = AVAudioUnitTimePitch()  // the speed, pitch kept: between conv and the EQ while the speed isn't 1
  private var pitchAttached = false
  private var pitchIn = false
  private var speed: Float = 1
  private var fixed = AVAudioFormat(standardFormatWithSampleRate: 48000, channels: 2)!  // conv's output, the unit's and the EQ's
  private var pastEnd: Date?  // since when the node has been past the track's last frame
  private var format: AVAudioFormat?
  private var file: AVAudioFile?
  private var segStart: AVAudioFramePosition = 0  // where the scheduled part of the file begins
  private var scheduled = false  // the node holds the track's rest
  private var gen = 0  // each start or stop of the node; a completion from an older one is ignored
  private var items: [NativeItem] = []
  private var index = 0
  private var cur: NativeItem? { didSet { if cur?.id != oldValue?.id { changed() } } }
  private var has = false { didSet { if has != oldValue { changed() } } }
  private var playing = false { didSet { if playing != oldValue { changed() } } }
  private var atEnd = false { didSet { if atEnd != oldValue { changed() } } }
  private var lastPos: Double = 0  // the track's place, kept by the clock (for a restart of the engine)
  private var silenceDone: Double = 0
  private var silenceSince: Date?
  private var holdUntil: Date?  // the engine runs until then while nothing plays (distantFuture: a stop)
  private var clock: Timer?
  private var failedId: String? { didSet { if failedId != oldValue { changed() } } }
  // Waiting at a track that can't be played: never passed by (kr37, 27 Dec 2026: "Never messing with the
  // order of prayers"). The page fetches it or says why (its iosNativeHeld).
  private var held = 0 { didSet { if held != oldValue { changed() } } }
  private var holds = 0
  private var heldWhy: String?
  private var heldPlay = false
  private var heldAt = Date()
  private var interruptedPlaying = false
  private var waitsForPress = false  // a Personal device (the page's Use of this device)
  private var log: [(Int, String)] = []
  private var logSeq = 0
  private var logTaken = 0  // the last line a page has had
  private var commandsOn = false
  private var sessionActive = false
  private var sharing = false { didSet { if sharing != oldValue { changed() } } }  // the session mixes: a player of the page's own plays over this one (`over`)
  // Told when something other than the clock changes (shell 2.17.4), once for
  // all that changes at one go: the shell passes it to the page, which looks.
  private var tellPage: Channel?
  private var telling = false
  private weak var web: WKWebView?
  private var edge: UIColor?  // the page's top bar's color, for the strips above and below it
  private var deviceLook: DeviceLook?  // in the window: hears the device turn light or dark

  override func load(webview: WKWebView) {
    web = webview
    let content = webview.configuration.userContentController
    content.add(EdgeColor { [weak self] c in self?.edge = c; self?.matchEdges() }, name: "p37edge")
    content.addUserScript(WKUserScript(source: EdgeColor.script, injectionTime: .atDocumentEnd, forMainFrameOnly: true))
    engine.attach(node)
    engine.attach(conv)
    engine.attach(eq)
    eq.bypass = false
    eq.globalGain = 0
    let rate = engine.outputNode.outputFormat(forBus: 0).sampleRate
    fixed = AVAudioFormat(standardFormatWithSampleRate: rate > 0 ? rate : 48000, channels: 2)!
    engine.connect(conv, to: eq, format: fixed)
    engine.connect(eq, to: engine.mainMixerNode, format: fixed)
    connect(AVAudioFormat(standardFormatWithSampleRate: 44100, channels: 2)!)
    let nc = NotificationCenter.default
    let session = AVAudioSession.sharedInstance()
    nc.addObserver(self, selector: #selector(interrupted(_:)), name: AVAudioSession.interruptionNotification, object: session)
    nc.addObserver(self, selector: #selector(routeChanged(_:)), name: AVAudioSession.routeChangeNotification, object: session)
    nc.addObserver(self, selector: #selector(engineChanged(_:)), name: .AVAudioEngineConfigurationChange, object: engine)
    nc.addObserver(self, selector: #selector(servicesReset(_:)), name: AVAudioSession.mediaServicesWereResetNotification, object: session)
    nc.addObserver(self, selector: #selector(leaving(_:)), name: UIApplication.willResignActiveNotification, object: nil)
    nc.addObserver(self, selector: #selector(comingBack(_:)), name: UIApplication.willEnterForegroundNotification, object: nil)
    nc.addObserver(self, selector: #selector(becameActive(_:)), name: UIApplication.didBecomeActiveNotification, object: nil)
  }

  // MARK: the strips above and below the page
  // The page stops short of the status bar and the home indicator. What
  // shows there is the view's own background, which followed the iPad's
  // light or dark, not PujaPlayer's: white strips around the dark colors,
  // black ones around the light. They now have the top bar's color
  // (EdgeColor, below). WebKit's underPageBackgroundColor would have been
  // the plain way, but on iOS it only gives this same background back.
  // The clock and battery go by the controller's light or dark. The page
  // must not (its Auto theme asks for the device's), so the web view is
  // given the device's own, read from the window, which nothing here sets.
  private func matchEdges() {
    guard let web = web, let edge = edge else { return }
    web.backgroundColor = edge
    web.superview?.backgroundColor = edge
    guard let window = web.window, let top = window.rootViewController else { return }
    var r: CGFloat = 0, g: CGFloat = 0, b: CGFloat = 0
    edge.getRed(&r, green: &g, blue: &b, alpha: nil)
    if deviceLook?.window !== window {
      deviceLook?.removeFromSuperview()
      let look = DeviceLook(frame: .zero)
      look.isHidden = true
      look.changed = { [weak self] in self?.matchEdges() }
      window.addSubview(look)
      deviceLook = look
    }
    web.overrideUserInterfaceStyle = window.traitCollection.userInterfaceStyle
    top.overrideUserInterfaceStyle = 0.299 * r + 0.587 * g + 0.114 * b < 0.5 ? .dark : .light
    top.setNeedsStatusBarAppearanceUpdate()
  }

  // MARK: the page's view, drawn again
  // Leaving the screen, the app is resized to the other orientation and back
  // within a second (iOS's snapshots for the app switcher). The page's
  // layout follows (its log said full width each time), but WebKit kept
  // drawing it at the snapshot's width: the page squashed into the left part
  // until the iPad was turned (kr37, 16-17 Dec 2026). Back on screen, and
  // after a resize the page reports (`relayout`), the view is made a point
  // smaller and then put back to fill its window, which has it laid out and
  // drawn afresh.

  // Just before the app is on screen again, at once (kr37, 17 Dec 2026: with
  // only the redraw once active, "for a split second I see it squashed as
  // the page arises"); once active, again, in case the size changed late.
  @objc func comingBack(_ n: Notification) {
    if Thread.isMainThread { redraw("coming back") } else { DispatchQueue.main.async { self.redraw("coming back") } }
  }

  @objc func becameActive(_ n: Notification) {
    DispatchQueue.main.async { self.matchEdges() }  // the device's light or dark may have changed meanwhile
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) { self.redraw("back on screen") }
  }

  @objc public func relayout(_ invoke: Invoke) throws {
    DispatchQueue.main.async { self.redraw(nil); invoke.resolve() }
  }

  private func redraw(_ why: String?) {
    guard let w = web, let box = w.superview?.bounds, box.width > 1, box.height > 1 else { return }
    let was = w.frame.size
    w.frame = CGRect(x: box.minX, y: box.minY, width: box.width, height: box.height - 1)
    w.layoutIfNeeded()
    DispatchQueue.main.async {
      w.frame = box
      w.setNeedsLayout()
      w.layoutIfNeeded()
      w.scrollView.setNeedsLayout()
      if was != box.size { self.note("the page's view was \(Int(was.width))×\(Int(was.height)), not its window's \(Int(box.width))×\(Int(box.height)): put right\(why.map { " (" + $0 + ")" } ?? "")") }
    }
  }

  // MARK: the page's calls (through the shell)

  @objc public func play(_ invoke: Invoke) throws {
    let args = try invoke.parseArgs(PlayArgs.self)
    DispatchQueue.main.async {
      if let e = self.sessionOn() { invoke.reject("the app's audio session wouldn't start: \(e)"); return }
      self.items = args.items
      self.has = true
      self.commands(on: true)
      let it = args.index >= 0 && args.index < args.items.count ? args.items[args.index] : nil
      self.note("given \(args.items.count) items: \(args.playing ? "play" : "queue") \(self.name(it))\(args.position > 0.5 ? " at \(Int(args.position)) s" : "")")
      self.setSpeed(args.rate ?? 1, restart: false)  // (go starts the engine again)
      self.setWaits(args.waits ?? false)
      self.go(args.index, at: args.position, play: args.playing)
      invoke.resolve()
    }
  }

  // Where the player's changes are told (the plugin's Rust half, at the start).
  @objc public func tellChanges(_ invoke: Invoke) throws {
    struct Args: Decodable { let handler: Channel }
    let args = try invoke.parseArgs(Args.self)
    DispatchQueue.main.async { self.tellPage = args.handler }
    invoke.resolve()
  }

  private func changed() {
    guard tellPage != nil, !telling else { return }
    telling = true
    DispatchQueue.main.async {
      self.telling = false
      let nothing: JsonObject = [:]
      self.tellPage?.send(nothing)
    }
  }

  @objc public func update(_ invoke: Invoke) throws {
    let args = try invoke.parseArgs(UpdateArgs.self)
    DispatchQueue.main.async {
      guard self.has else { invoke.resolve(); return }
      let was = self.cur
      self.items = args.items
      if let c = was, args.index >= 0, args.index < args.items.count, args.items[args.index].id == c.id {
        self.index = args.index
        let n = args.items[args.index]
        if c.kind == "track", n.db != c.db { self.eq.globalGain = self.gain(n.db) }
        // Its title, length and gain as they are now; and its file, for one waited for or moved.
        if n.kind == c.kind, self.held > 0 || n.file == c.file || !FileManager.default.fileExists(atPath: c.file ?? "") { self.cur = n }
        if c.kind == "silence", n.kind == "silence" { self.cur = n }
      } else if let c = was, let j = args.items.firstIndex(where: { $0.id == c.id }) {
        self.index = j
      } else {
        // What plays isn't on the list any more: it finishes, then the list goes on from where it was.
        self.index = min(max(self.index, 0), args.items.count) - 1
      }
      self.nowPlaying()
      invoke.resolve()
    }
  }

  @objc public func state(_ invoke: Invoke) throws {
    let since = Int((try? invoke.parseArgs(ValueArgs.self))?.value ?? 0)
    DispatchQueue.main.async { invoke.resolve(self.stateNow(since: since)) }
  }

  // A line of the shell's for the log (shell 2.17.3: the page's process ended).
  @objc public func say(_ invoke: Invoke) throws {
    struct Args: Decodable { let text: String }
    let args = try invoke.parseArgs(Args.self)
    DispatchQueue.main.async { self.note(args.text); invoke.resolve() }
  }

  @objc public func pause(_ invoke: Invoke) throws {
    DispatchQueue.main.async { self.pause(); invoke.resolve(self.stateNow(since: Int.max)) }
  }

  @objc public func resume(_ invoke: Invoke) throws {
    DispatchQueue.main.async {
      if let e = self.sessionOn() { invoke.reject("the app's audio session wouldn't start: \(e)"); return }
      self.resume()
      invoke.resolve(self.stateNow(since: Int.max))
    }
  }

  @objc public func seek(_ invoke: Invoke) throws {
    let to = (try? invoke.parseArgs(ValueArgs.self))?.value ?? 0
    DispatchQueue.main.async { self.seek(to); invoke.resolve(self.stateNow(since: Int.max)) }
  }

  // The speed tracks play at, from now on (the playlist's, or the person changed it).
  @objc public func rate(_ invoke: Invoke) throws {
    let v = (try? invoke.parseArgs(ValueArgs.self))?.value ?? 1
    DispatchQueue.main.async { self.setSpeed(v, restart: true); invoke.resolve(self.stateNow(since: Int.max)) }
  }

  // Whether an interruption's end waits for a press of play (the page's Use of this device, changed).
  @objc public func waits(_ invoke: Invoke) throws {
    let v = (try? invoke.parseArgs(ValueArgs.self))?.value ?? 0
    DispatchQueue.main.async { self.setWaits(v != 0); invoke.resolve(self.stateNow(since: Int.max)) }
  }

  private func setWaits(_ on: Bool) {
    if on != waitsForPress { note(on ? "after an interruption: waits for a press of play" : "after an interruption: carries on by itself") }
    waitsForPress = on
  }

  @objc public func next(_ invoke: Invoke) throws {
    DispatchQueue.main.async { self.step(1); invoke.resolve(self.stateNow(since: Int.max)) }
  }

  @objc public func previous(_ invoke: Invoke) throws {
    DispatchQueue.main.async { self.step(-1); invoke.resolve(self.stateNow(since: Int.max)) }
  }

  // A player of the page's own is about to play over this one (1), or none has for a second (0).
  @objc public func over(_ invoke: Invoke) throws {
    let on = ((try? invoke.parseArgs(ValueArgs.self))?.value ?? 0) != 0
    DispatchQueue.main.async {
      if on { self.share() } else { self.alone() }
      invoke.resolve(self.stateNow(since: Int.max))
    }
  }

  @objc public func release(_ invoke: Invoke) throws {
    DispatchQueue.main.async {
      if self.has, self.playing { self.note("paused for a player of the page's own") }
      if self.has { self.pause() }
      self.letGo()
      invoke.resolve(self.stateNow(since: Int.max))
    }
  }

  @objc public func halt(_ invoke: Invoke) throws {
    DispatchQueue.main.async {
      self.stopNode()
      self.sharing = false  // (the session mixes until the next play sets it, sessionOn)
      self.has = false
      self.held = 0
      self.playing = false
      self.cur = nil
      self.items = []
      self.commands(on: false)
      MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
      self.engine.pause()
      invoke.resolve(self.stateNow(since: Int.max))
    }
  }

  // MARK: playing

  private func stateNow(since: Int) -> NativeState {
    // A page made again asks from the first line: it gets those the page before it hadn't had (shell 2.17.5; the
    // same lines came into the playback log again at each start of the page).
    let from = since == 0 ? logTaken : since
    let lines = since == Int.max ? [] : log.filter { $0.0 > from }.map { $0.1 }
    if since != Int.max { logTaken = logSeq }
    let c = cur
    return NativeState(
      has: has, id: c?.id, kind: c?.kind, index: index, position: position(), duration: duration(),
      playing: playing, atEnd: atEnd, failed: failedId, held: held, heldWhy: heldWhy, heldPlay: heldPlay,
      heldFor: held > 0 ? Date().timeIntervalSince(heldAt) : 0, active: sessionActive, over: sharing, rate: Double(speed), events: tellPage != nil, logTo: logSeq, log: lines)
  }

  private func name(_ it: NativeItem?) -> String {
    guard let it = it else { return "nothing" }
    switch it.kind {
    case "track": return "“\(it.title ?? "?")”"
    case "silence": return "a silence of \(Int(it.seconds ?? 0)) s"
    default: return "the stop “\(it.title ?? "Stop")”"
    }
  }

  private func gain(_ db: Double?) -> Float { Float(max(-96, min(24, db ?? 0))) }

  private func position() -> Double {
    guard let c = cur, !atEnd else { return 0 }
    switch c.kind {
    case "track": return trackPos()
    case "silence": return min(silenceElapsed(), c.seconds ?? 0)
    default: return 0
    }
  }

  private func duration() -> Double {
    guard let c = cur else { return 0 }
    if c.kind == "track", let f = file { return Double(f.length) / f.processingFormat.sampleRate }
    if c.kind == "silence" { return c.seconds ?? 0 }
    return 0
  }

  private func trackPos() -> Double {
    guard let f = file else { return lastPos }
    // With the engine stopped (an interruption, `release`) the node has lost its place: the clock's last.
    if !engine.isRunning || !scheduled { return lastPos }
    return min(Double(f.length), Double(nodeFrames())) / f.processingFormat.sampleRate
  }

  // The node's place in the file's frames; it counts on past the last one.
  private func nodeFrames() -> AVAudioFramePosition {
    var frames = segStart
    if scheduled, let nt = node.lastRenderTime, nt.isSampleTimeValid, let pt = node.playerTime(forNodeTime: nt) {
      frames += max(0, pt.sampleTime)
    }
    return frames
  }

  // The speed: the unit's, when it's in the sound's path already and stays
  // there; otherwise the path is changed with the engine stopped, and
  // (`restart`) what played is started again where it was.
  private func setSpeed(_ v: Double, restart: Bool) {
    let s = Float(max(0.25, min(4, v.isFinite && v > 0 ? v : 1)))
    if s == speed { return }
    speed = s
    note(String(format: "speed %.2f×", s))
    if (s != 1) == pitchIn {
      pitch.rate = s
      nowPlaying()
      return
    }
    let wasRunning = engine.isRunning
    if let c = cur, c.kind == "track", file != nil { lastPos = trackPos() }
    gen += 1
    node.stop()
    scheduled = false
    engine.stop()
    if !pitchAttached { engine.attach(pitch); pitchAttached = true }
    engine.disconnectNodeOutput(conv)
    engine.disconnectNodeOutput(pitch)
    if s != 1 {
      pitch.rate = s
      engine.connect(conv, to: pitch, format: fixed)
      engine.connect(pitch, to: eq, format: fixed)
    } else {
      engine.connect(conv, to: eq, format: fixed)
    }
    pitchIn = s != 1
    if restart, wasRunning { restartWhereItWas() }
  }

  private func silenceElapsed() -> Double {
    silenceDone + (silenceSince.map { Date().timeIntervalSince($0) } ?? 0)
  }

  private func connect(_ f: AVAudioFormat) {
    if let o = format, o.sampleRate == f.sampleRate, o.channelCount == f.channelCount { return }
    engine.disconnectNodeOutput(node)
    engine.connect(node, to: conv, format: f)
    format = f
  }

  private func ensureEngine() {
    if engine.isRunning { return }
    do {
      engine.prepare()
      try engine.start()
    } catch {
      note("the sound engine wouldn't start: \(describe(error))")
    }
  }

  private func stopNode() {
    gen += 1
    node.stop()
    scheduled = false
    if let s = silenceSince {
      silenceDone += Date().timeIntervalSince(s)
      silenceSince = nil
    }
  }

  // Item i, `at` seconds in, playing or waiting.
  private func go(_ i: Int, at: Double = 0, play: Bool) {
    stopNode()
    file = nil
    lastPos = 0
    silenceDone = 0
    held = 0
    guard i < items.count else {
      atEnd = true
      playing = false
      index = max(0, items.count - 1)
      cur = items.last
      note("end of the playlist")
      hold(minutes: 30)
      nowPlaying()
      return
    }
    atEnd = false
    index = max(0, i)
    let it = items[index]
    cur = it
    switch it.kind {
    case "track":
      startTrack(it, at: at, play: play)
    case "silence":
      silenceDone = max(0, at)
      playing = play
      if play {
        ensureEngine()
        silenceSince = Date()
        holdUntil = nil
      } else {
        hold(minutes: 30)
      }
      note("\(play ? "start" : "queued") a silence of \(Int(it.seconds ?? 0)) s")
    default:
      playing = false
      ensureEngine()
      holdUntil = .distantFuture  // the lock screen's Play goes on past it
      note("at the stop “\(it.title ?? "Stop")”: waits for Play")
    }
    runClock()
    nowPlaying()
  }

  private func startTrack(_ it: NativeItem, at: Double, play: Bool) {
    guard let path = it.file, FileManager.default.fileExists(atPath: path) else {
      holdAt(it, "missing", "has no recording here", play)
      return
    }
    let f: AVAudioFile
    do {
      f = try AVAudioFile(forReading: URL(fileURLWithPath: path))
    } catch {
      holdAt(it, "failed", "wouldn't open (\(describe(error)))", play)
      return
    }
    connect(f.processingFormat)
    file = f
    eq.globalGain = gain(it.db)
    playing = play
    schedule(from: at)
    if play {
      ensureEngine()
      node.play()
      holdUntil = nil
    } else {
      hold(minutes: 30)
    }
    note("\(play ? "start" : "queued") “\(it.title ?? "?")”\(at > 0.5 ? " at \(Int(at)) s" : "")\(abs(it.db ?? 0) > 0.05 ? String(format: ", %+.1f dB", it.db ?? 0) : "")")
  }

  // Waits at a track that can't be played, as at a stop: the lock screen's Play tries it again.
  private func holdAt(_ it: NativeItem, _ why: String, _ words: String, _ play: Bool) {
    stopNode()
    file = nil
    playing = false
    holds += 1
    held = holds
    heldWhy = why
    heldPlay = play
    heldAt = Date()
    failedId = it.id
    if sessionActive { ensureEngine() }
    holdUntil = .distantFuture
    note("“\(it.title ?? "?")” \(words): waits here")
  }

  // The track's rest from `at` seconds, in the node (stopped first).
  private func schedule(from at: Double) {
    guard let f = file else { return }
    gen += 1
    node.stop()
    let g = gen
    pastEnd = nil
    let sr = f.processingFormat.sampleRate
    let start = min(f.length, AVAudioFramePosition(max(0, at) * sr))
    segStart = start
    lastPos = Double(start) / sr
    let count = AVAudioFrameCount(max(0, f.length - start))
    scheduled = true
    if count == 0 {
      DispatchQueue.main.async { if self.gen == g { self.trackDone() } }
      return
    }
    node.scheduleSegment(f, startingFrame: start, frameCount: count, at: nil, completionCallbackType: .dataPlayedBack) { [weak self] _ in
      DispatchQueue.main.async {
        guard let self = self, self.gen == g else { return }
        self.trackDone()
      }
    }
  }

  private func trackDone() {
    go(index + 1, play: true)
  }

  private func hold(minutes: Double) {
    holdUntil = Date().addingTimeInterval(minutes * 60)
    if has, sessionActive { ensureEngine() }
  }

  // The engine stopped and the session given up (the place kept: play starts the track again there).
  // Paused just before, the place is the one `pause` noted: asked again in that moment, the node gave
  // where its scheduled part began, and the track went back to where it had last been started or moved to
  // (kr37's iPad, 16 Dec 2026, twice: eight and eleven seconds into it, back at 0:43; report
  // 2026-12-17-152044-cf914e).
  private func letGo() {
    if playing, let c = cur, c.kind == "track", file != nil { lastPos = trackPos() }
    sharing = false
    gen += 1
    node.stop()
    scheduled = false
    engine.stop()
    holdUntil = nil
    if sessionActive {
      do { try AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation) } catch { note("letting the audio session go: \(describe(error))") }
      sessionActive = false
    }
    nowPlaying()
  }

  // The sound shared with a player of the page's own, which starts once this is answered. Playing, or
  // waiting at a stop or a track (whose lock-screen Play needs the session): it mixes, and nothing here
  // stops. Otherwise nothing of this one's can be interrupted, and the session is given up, so that
  // taking it back (`alone`) can't cut off another app's sound begun meanwhile.
  private func share() {
    guard has, sessionActive, !sharing else { return }
    guard !atEnd, playing || held > 0 || cur?.kind == "stop" else { letGo(); return }
    do {
      try AVAudioSession.sharedInstance().setCategory(.playback, mode: .default, options: [.mixWithOthers])
      sharing = true
      note("plays on under a player of the page's own")
    } catch {
      note("sharing the sound: \(describe(error)); paused for the page's player")
      pause()
      letGo()
    }
  }

  // The sound its own again. Refused (the app is no longer in front, say), it goes on mixing, and the page asks again.
  private func alone() {
    guard has, sharing, sessionOn() == nil else { return }
    note("has the sound to itself again")
    nowPlaying()
  }

  // Leaving the screen, while iOS still allows it: off screen the page sleeps and wouldn't say so, and the
  // lock screen needs the session to be this player's alone.
  @objc private func leaving(_ n: Notification) {
    if Thread.isMainThread { alone() } else { DispatchQueue.main.async { self.alone() } }
  }

  // Every quarter second while there's a playlist: a silence's end, the
  // track's place, the end of a hold.
  private func runClock() {
    if clock != nil { return }
    clock = Timer.scheduledTimer(withTimeInterval: 0.25, repeats: true) { [weak self] _ in self?.tick() }
  }

  private func tick() {
    guard has, let c = cur, !atEnd || holdUntil != nil else { return }
    if c.kind == "track", file != nil, scheduled { lastPos = trackPos() }
    // Past the track's last frame for two seconds with its end not told: moved on (nothing waits for good).
    if c.kind == "track", let f = file, scheduled, playing, engine.isRunning, nodeFrames() >= f.length {
      if let p = pastEnd {
        if Date().timeIntervalSince(p) >= 2 + AVAudioSession.sharedInstance().outputLatency {  // (a far speaker hears it late)
          pastEnd = nil
          note("the track's end wasn't told: moved on")
          trackDone()
          return
        }
      } else { pastEnd = Date() }
    } else { pastEnd = nil }
    if c.kind == "silence", silenceSince != nil, silenceElapsed() >= (c.seconds ?? 0) {
      note("silence over")
      go(index + 1, play: true)
      return
    }
    if !playing, let h = holdUntil, h < Date(), engine.isRunning {
      engine.pause()
      holdUntil = nil
      note("nothing played for 30 minutes: the sound engine rests")
    }
  }

  private func resume() {
    guard has, let c = cur else { return }
    if atEnd { return }
    if held > 0 { go(index, play: true); return }  // the track waited at: tried again, never passed by
    switch c.kind {
    case "stop":
      go(index + 1, play: true)  // Play goes on past a stop
      return
    case "silence":
      if silenceSince == nil {
        ensureEngine()
        silenceSince = Date()
      }
    default:
      let wasRunning = engine.isRunning  // stopped meanwhile (an interruption, `release`): the node's schedule is gone
      ensureEngine()
      if !wasRunning || !scheduled || file == nil {
        startTrack(c, at: lastPos, play: true)
        if held > 0 { nowPlaying(); return }  // (its recording gone meanwhile)
      } else {
        node.play()
      }
    }
    playing = true
    holdUntil = nil
    runClock()
    nowPlaying()
  }

  private func pause() {
    guard has, let c = cur, held == 0 else { return }
    if c.kind == "track" {
      lastPos = trackPos()
      if engine.isRunning { node.pause() } else { scheduled = false }
    } else if c.kind == "silence", let s = silenceSince {
      silenceDone += Date().timeIntervalSince(s)
      silenceSince = nil
    }
    playing = false
    hold(minutes: 30)
    nowPlaying()
  }

  private func seek(_ to: Double) {
    guard has, let c = cur, !atEnd else { return }
    changed()
    if c.kind == "track", file != nil {
      let d = duration()
      if to >= d - 0.05 { trackDone(); return }
      schedule(from: max(0, to))
      if playing { ensureEngine(); node.play() }
    } else if c.kind == "silence" {
      if to >= (c.seconds ?? 0) { go(index + 1, play: true); return }
      silenceDone = max(0, to)
      if silenceSince != nil { silenceSince = Date() }
    }
    nowPlaying()
  }

  private func step(_ dir: Int) {
    guard has else { return }
    if dir < 0, cur?.kind != "stop", position() > 0.5, !atEnd {
      seek(0)
      return
    }
    let keep = playing
    if atEnd { go(items.count - 1, play: false); return }
    go(max(0, index + dir), play: keep)
  }

  private func describe(_ error: Error) -> String {
    let code = (error as NSError).code
    let u = UInt32(truncatingIfNeeded: code)
    let four = String(bytes: [UInt8(u >> 24 & 255), UInt8(u >> 16 & 255), UInt8(u >> 8 & 255), UInt8(u & 255)], encoding: .ascii)
    let fourOk = four.map { $0.allSatisfy { $0.isLetter || $0.isNumber || $0 == "!" || $0 == " " } } ?? false
    return "\(error.localizedDescription) (\(code)\(fourOk ? ", '\(four!)'" : ""))"
  }

  // Nil when the session is on, and this player's alone (not mixing); otherwise what went wrong.
  private func sessionOn() -> String? {
    do {
      try AVAudioSession.sharedInstance().setCategory(.playback, mode: .default)
      try AVAudioSession.sharedInstance().setActive(true)
      sessionActive = true
      sharing = false
      return nil
    } catch {
      let e = describe(error)
      note("audio session: \(e)")
      return e
    }
  }

  @objc private func interrupted(_ n: Notification) {
    guard let raw = n.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt,
      let type = AVAudioSession.InterruptionType(rawValue: raw)
    else { return }
    DispatchQueue.main.async {
      guard self.has else { return }
      if type == .began {
        if self.engine.isRunning == false { self.scheduled = false }  // the system stopped it: the node's place is gone
        self.sessionActive = false
        self.sharing = false
        self.interruptedPlaying = self.playing
        if self.playing { self.pause() }
        // The node emptied, not only paused (shell 2.14.8): `pause` leaves it be when the system has
        // already stopped the engine, and it then played on by itself when the engine started again
        // at the interruption's end, with the player and the page both saying paused (report
        // 2026-12-27-160240-5cdc9b). A press of play schedules the track again at its place.
        if let c = self.cur, c.kind == "track" { self.gen += 1; self.node.stop(); self.scheduled = false }
        self.note("interrupted (a call, an alarm…)")
      } else {
        // A Center's device plays on when the system says "should resume"; a Personal one waits for a
        // person (shell 2.14.9, the page's Use of this device), the system's word logged, not acted on.
        let opts = (n.userInfo?[AVAudioSessionInterruptionOptionKey] as? UInt).map { AVAudioSession.InterruptionOptions(rawValue: $0) }
        let asked = opts?.contains(.shouldResume) == true
        if self.interruptedPlaying, asked, !self.waitsForPress {
          self.note("interruption over: playing on")
          _ = self.sessionOn()
          self.resume()
        } else {
          self.note("interruption over\(self.interruptedPlaying ? ": stays paused\(self.waitsForPress ? ", for a press of play\(asked ? " (the system would have played on)" : "")" : "")" : "")")
          if self.has { self.ensureEngine() }
        }
        self.interruptedPlaying = false
      }
    }
  }

  @objc private func routeChanged(_ n: Notification) {
    guard let raw = n.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt,
      let reason = AVAudioSession.RouteChangeReason(rawValue: raw), reason == .oldDeviceUnavailable
    else { return }
    DispatchQueue.main.async {
      guard self.has, self.playing else { return }
      self.note("headphones or speaker gone: paused")
      self.pause()
    }
  }

  // The engine stops by itself when the sound's route or format changes: started again where it was.
  @objc private func engineChanged(_ n: Notification) {
    DispatchQueue.main.async {
      guard self.has else { return }
      self.note("the sound's route changed: the engine starts again")
      self.restartWhereItWas()
    }
  }

  @objc private func servicesReset(_ n: Notification) {
    DispatchQueue.main.async {
      guard self.has else { return }
      self.note("the system's sound restarted: started again")
      _ = self.sessionOn()
      self.restartWhereItWas()
    }
  }

  private func restartWhereItWas() {
    guard let c = cur, !atEnd, held == 0 else { if has { ensureEngine() }; return }
    let was = playing
    if c.kind == "track" {
      let at = lastPos
      scheduled = false
      ensureEngine()
      startTrack(c, at: at, play: was)
    } else {
      ensureEngine()
    }
    nowPlaying()
  }

  // MARK: web pages and Google's sign-in, for the shell

  private var auth: ASWebAuthenticationSession?

  @objc public func openUrl(_ invoke: Invoke) throws {
    struct Args: Decodable { let url: String }
    let args = try invoke.parseArgs(Args.self)
    guard let u = URL(string: args.url), u.scheme == "https" else { invoke.reject("only https addresses"); return }
    DispatchQueue.main.async { UIApplication.shared.open(u); invoke.resolve() }
  }

  // A folder of the app's own (its Documents, shown in the Files app) opened
  // there: Settings → Library → Library folder → Show (files::root_show).
  @objc public func showFolder(_ invoke: Invoke) throws {
    struct Args: Decodable { let path: String }
    let args = try invoke.parseArgs(Args.self)
    let docs = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].resolvingSymlinksInPath().path
    let p = URL(fileURLWithPath: args.path).resolvingSymlinksInPath().path
    guard p == docs || p.hasPrefix(docs + "/") else { invoke.reject("only the app's own folders"); return }
    var c = URLComponents(); c.scheme = "shareddocuments"; c.host = ""; c.path = p  // shareddocuments:///…
    guard let u = c.url else { invoke.reject("no address for that folder"); return }
    DispatchQueue.main.async {
      UIApplication.shared.open(u) { ok in if ok { invoke.resolve() } else { invoke.reject("the Files app didn't open it") } }
    }
  }

  // Answers once the sheet has gone (signed in and closed by signinClose,
  // or cancelled by the person).
  @objc public func signin(_ invoke: Invoke) throws {
    struct Args: Decodable { let url: String }
    let args = try invoke.parseArgs(Args.self)
    guard let u = URL(string: args.url), u.scheme == "https" else { invoke.reject("only https addresses"); return }
    DispatchQueue.main.async {
      self.auth?.cancel()
      // The scheme is never reached: the answer comes to the shell's 127.0.0.1 address.
      let s = ASWebAuthenticationSession(url: u, callbackURLScheme: "p37player") { _, _ in
        self.auth = nil
        invoke.resolve()
      }
      s.presentationContextProvider = self
      s.prefersEphemeralWebBrowserSession = false
      self.auth = s
      if !s.start() { self.auth = nil; invoke.reject("the sign-in sheet wouldn't open") }
    }
  }

  @objc public func signinClose(_ invoke: Invoke) throws {
    DispatchQueue.main.async { self.auth?.cancel(); invoke.resolve() }
  }

  // MARK: a folder from the Files app, for the shell

  private var folderPick: FolderPick?
  private var openFolders: [URL] = []  // read access kept while the app runs

  struct PickedFolder: Encodable {
    let path: String?
    let cloud: Int  // its files still in iCloud after the wait
  }

  @objc public func chooseFolder(_ invoke: Invoke) throws {
    DispatchQueue.main.async {
      let p: UIDocumentPickerViewController
      if #available(iOS 14.0, *) {
        p = UIDocumentPickerViewController(forOpeningContentTypes: [UTType.folder])
      } else {
        p = UIDocumentPickerViewController(documentTypes: ["public.folder"], in: .open)
      }
      let d = FolderPick { [weak self] url in
        guard let self = self else { return }
        self.folderPick = nil
        guard let url = url else { invoke.resolve(PickedFolder(path: nil, cloud: 0)); return }
        if url.startAccessingSecurityScopedResource() { self.openFolders.append(url) }
        DispatchQueue.global(qos: .userInitiated).async {
          let left = NativeAudioPlugin.fetchFromCloud(url)
          invoke.resolve(PickedFolder(path: url.path, cloud: left))
        }
      }
      p.delegate = d
      p.allowsMultipleSelection = false
      self.folderPick = d
      guard let top = self.topController() else { self.folderPick = nil; invoke.reject("no window to show the folder picker in"); return }
      top.present(p, animated: true)
    }
  }

  // The local network (shell 2.13.2). A WKWebView's own traffic needs no
  // permission (Apple's TN3179), but its WebRTC can neither announce this
  // device's `.local` name nor look up another's until the person has allowed
  // the app the local network, and iPadOS never asks for a web view's sake:
  // kr37's iPad app gathered no address of its own and never reached a Mac,
  // which offers names (report 2026-12-25-045753-677ef7; 37 Player wasn't in
  // Settings > Privacy & Security > Local Network at all). So the app asks
  // itself, the one way there is: by using Bonjour once (a service announced
  // and looked for, `_p37player._tcp` in NSBonjourServices), which puts the
  // system's question the first time. There is no call that reads the
  // answer: announced or found means allowed, and Bonjour's "policy denied"
  // means refused. Answers {state} as Android's does: "ask" (never put, with
  // `ask` false), "granted", "denied", or "ask" again when neither came in
  // time (the question still on screen). Allowed is remembered while the
  // app runs, so only its first look of a run announces anything.
  private var netListener: NWListener?
  private var netBrowser: NWBrowser?
  private var netWaiters: [(String) -> Void] = []
  private var netGranted = false
  private var netLook = 0  // each look; a signal or a time limit from an older one is ignored
  private static let netAskedKey = "p37LocalNetworkAsked"
  private static let netTry: Double = 4  // one try's seconds: a try begun before the answer never hears of it
  struct NetState: Encodable { let state: String }

  @objc public func localNetwork(_ invoke: Invoke) throws {
    struct Args: Decodable { let ask: Bool? }
    let ask = (try? invoke.parseArgs(Args.self))?.ask ?? false
    DispatchQueue.main.async {
      if self.netGranted { invoke.resolve(NetState(state: "granted")); return }
      let asked = UserDefaults.standard.bool(forKey: NativeAudioPlugin.netAskedKey)
      if !asked && !ask { invoke.resolve(NetState(state: "ask")); return }
      // (Once the question has been put, looking again shows nothing: one short try says how it stands now.)
      self.netProbe(seconds: asked ? NativeAudioPlugin.netTry : 60) { st in invoke.resolve(NetState(state: st)) }
    }
  }

  private func netProbe(seconds: Double, _ done: @escaping (String) -> Void) {
    netWaiters.append(done)
    if netWaiters.count > 1 { return }  // one look at a time: its answer goes to everyone waiting
    UserDefaults.standard.set(true, forKey: NativeAudioPlugin.netAskedKey)
    netLook += 1
    note("localNetwork: looking (" + String(Int(seconds)) + " s)")
    netTryOnce(netLook, until: Date().addingTimeInterval(seconds))
  }

  private func netFinish(_ look: Int, _ st: String) {
    DispatchQueue.main.async {
      guard look == self.netLook, !self.netWaiters.isEmpty else { return }
      self.netLook += 1
      self.netListener?.cancel(); self.netListener = nil
      self.netBrowser?.cancel(); self.netBrowser = nil
      if st == "granted" { self.netGranted = true }
      let w = self.netWaiters; self.netWaiters = []
      self.note("localNetwork: " + st)
      w.forEach { $0(st) }
    }
  }

  // One try: the service announced and looked for. With no answer in netTry
  // seconds it is made again until `until` (the first time, the person is
  // reading the system's question meanwhile).
  private func netTryOnce(_ look: Int, until: Date) {
    guard look == netLook else { return }
    netListener?.cancel(); netListener = nil
    netBrowser?.cancel(); netBrowser = nil
    let refused: (NWError) -> Bool = { e in if case .dns(let c) = e { return c == -65570 }; return false }  // kDNSServiceErr_PolicyDenied
    do {
      let l = try NWListener(using: .tcp)
      l.service = NWListener.Service(name: UUID().uuidString, type: "_p37player._tcp")
      l.newConnectionHandler = { $0.cancel() }
      l.stateUpdateHandler = { [weak self] st in
        switch st {
        case .waiting(let e): self?.note("localNetwork: announcing, waiting (\(e))"); if refused(e) { self?.netFinish(look, "denied") }
        case .failed(let e): self?.note("localNetwork: announcing, failed (\(e))"); if refused(e) { self?.netFinish(look, "denied") }
        default: break
        }
      }
      l.serviceRegistrationUpdateHandler = { [weak self] change in if case .add = change { self?.netFinish(look, "granted") } }
      let b = NWBrowser(for: .bonjour(type: "_p37player._tcp", domain: nil), using: .tcp)
      b.stateUpdateHandler = { [weak self] st in
        switch st {
        case .waiting(let e), .failed(let e): self?.note("localNetwork: looking for it, \(e)"); if refused(e) { self?.netFinish(look, "denied") }
        default: break
        }
      }
      b.browseResultsChangedHandler = { [weak self] results, _ in if !results.isEmpty { self?.netFinish(look, "granted") } }
      netListener = l; netBrowser = b
      l.start(queue: .main); b.start(queue: .main)
    } catch {
      note("localNetwork: couldn't look: " + error.localizedDescription)
      netFinish(look, "ask"); return
    }
    DispatchQueue.main.asyncAfter(deadline: .now() + NativeAudioPlugin.netTry) { [weak self] in
      guard let self = self, look == self.netLook else { return }
      if Date().addingTimeInterval(1) < until { self.netTryOnce(look, until: until) } else { self.netFinish(look, "ask") }
    }
  }

  private func topController() -> UIViewController? {
    let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
    let w = scenes.flatMap { $0.windows }.first { $0.isKeyWindow } ?? scenes.first?.windows.first
    var c = w?.rootViewController
    while let p = c?.presentedViewController { c = p }
    return c
  }

  // The folder's files that are only in iCloud (a ".name.icloud" stand-in, or not downloaded).
  static func cloudPending(_ dir: URL) -> [URL] {
    let keys: [URLResourceKey] = [.isUbiquitousItemKey, .ubiquitousItemDownloadingStatusKey, .isDirectoryKey]
    guard let e = FileManager.default.enumerator(at: dir, includingPropertiesForKeys: keys) else { return [] }
    var out: [URL] = []
    for case let u as URL in e {
      let name = u.lastPathComponent
      if name.hasPrefix("."), name.hasSuffix(".icloud") {
        out.append(u.deletingLastPathComponent().appendingPathComponent(String(name.dropFirst().dropLast(7))))
        continue
      }
      if let v = try? u.resourceValues(forKeys: Set(keys)), v.isUbiquitousItem == true, v.isDirectory != true,
        v.ubiquitousItemDownloadingStatus == .notDownloaded
      {
        out.append(u)
      }
    }
    return out
  }

  // Asks iCloud for them and waits up to 20 s; how many are still to come.
  static func fetchFromCloud(_ dir: URL) -> Int {
    var pending = cloudPending(dir)
    if pending.isEmpty { return 0 }
    for u in pending { try? FileManager.default.startDownloadingUbiquitousItem(at: u) }
    let until = Date().addingTimeInterval(20)
    while Date() < until {
      Thread.sleep(forTimeInterval: 1)
      pending = cloudPending(dir)
      if pending.isEmpty { return 0 }
    }
    return pending.count
  }

  // MARK: the lock screen

  private func commands(on: Bool) {
    let c = MPRemoteCommandCenter.shared()
    if on == commandsOn { return }
    commandsOn = on
    let all: [MPRemoteCommand] = [
      c.playCommand, c.pauseCommand, c.togglePlayPauseCommand, c.nextTrackCommand, c.previousTrackCommand,
      c.changePlaybackPositionCommand, c.skipForwardCommand, c.skipBackwardCommand,
    ]
    for cmd in all { cmd.removeTarget(nil) }
    guard on else {
      for cmd in all { cmd.isEnabled = false }
      return
    }
    c.skipForwardCommand.preferredIntervals = [10]
    c.skipBackwardCommand.preferredIntervals = [10]
    c.playCommand.addTarget { [weak self] _ in
      guard let self = self else { return .commandFailed }
      self.note("lock screen: play\(self.playing ? " (already playing: ignored)" : "")")
      if !self.playing { _ = self.sessionOn(); self.resume() }
      return .success
    }
    c.pauseCommand.addTarget { [weak self] _ in self?.note("lock screen: pause"); self?.pause(); return .success }
    c.togglePlayPauseCommand.addTarget { [weak self] _ in
      guard let self = self else { return .commandFailed }
      self.note("headset: play/pause")
      if self.playing { self.pause() } else { _ = self.sessionOn(); self.resume() }
      return .success
    }
    c.nextTrackCommand.addTarget { [weak self] _ in self?.note("lock screen: next"); self?.step(1); return .success }
    c.previousTrackCommand.addTarget { [weak self] _ in self?.note("lock screen: previous"); self?.step(-1); return .success }
    c.skipForwardCommand.addTarget { [weak self] _ in
      guard let self = self else { return .commandFailed }
      self.note("lock screen: forward 10 s")
      self.seek(self.position() + 10)
      return .success
    }
    c.skipBackwardCommand.addTarget { [weak self] _ in
      guard let self = self else { return .commandFailed }
      self.note("lock screen: back 10 s")
      self.seek(max(0, self.position() - 10))
      return .success
    }
    c.changePlaybackPositionCommand.addTarget { [weak self] e in
      guard let self = self, let e = e as? MPChangePlaybackPositionCommandEvent else { return .commandFailed }
      self.note("lock screen: moved to \(Int(e.positionTime)) s")
      self.seek(e.positionTime)
      return .success
    }
    for cmd in all { cmd.isEnabled = true }
  }

  private func nowPlaying() {
    guard has else { return }
    guard let it = cur, !atEnd else {
      MPNowPlayingInfoCenter.default().nowPlayingInfo = [MPMediaItemPropertyTitle: "PujaPlayer", MPNowPlayingInfoPropertyPlaybackRate: 0.0]
      return
    }
    var info: [String: Any] = [:]
    switch it.kind {
    case "track":
      info[MPMediaItemPropertyTitle] = it.title ?? "?"
      if let a = it.artist, !a.isEmpty { info[MPMediaItemPropertyArtist] = a }
      if let a = it.album, !a.isEmpty { info[MPMediaItemPropertyAlbumTitle] = a }
    case "silence":
      info[MPMediaItemPropertyTitle] = it.title ?? "Silence"
    default:
      info[MPMediaItemPropertyTitle] = it.title ?? "Stop"
    }
    let d = duration()
    if d > 0 { info[MPMediaItemPropertyPlaybackDuration] = d }
    info[MPNowPlayingInfoPropertyElapsedPlaybackTime] = position()
    info[MPNowPlayingInfoPropertyPlaybackRate] = playing ? (it.kind == "track" ? Double(speed) : 1.0) : 0.0
    MPNowPlayingInfoCenter.default().nowPlayingInfo = info
  }

  private func note(_ s: String) {
    let f = DateFormatter()
    f.dateFormat = "HH:mm:ss"
    logSeq += 1
    log.append((logSeq, f.string(from: Date()) + " " + s))
    if log.count > 300 { log.removeFirst(log.count - 300) }
  }
}

extension NativeAudioPlugin: ASWebAuthenticationPresentationContextProviding {
  func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
    let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
    return scenes.flatMap { $0.windows }.first { $0.isKeyWindow } ?? scenes.first?.windows.first ?? ASPresentationAnchor()
  }
}

class FolderPick: NSObject, UIDocumentPickerDelegate {
  let done: (URL?) -> Void
  init(_ done: @escaping (URL?) -> Void) { self.done = done }
  func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) { done(urls.first) }
  func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) { done(nil) }
}

// A hidden view straight in the window, so the device's light or dark reaches
// it whatever the controller and the web view are given (matchEdges).
class DeviceLook: UIView {
  var changed: (() -> Void)?
  override func traitCollectionDidChange(_ before: UITraitCollection?) {
    super.traitCollectionDidChange(before)
    if before != nil, before?.userInterfaceStyle != traitCollection.userInterfaceStyle { changed?() }
  }
}

// The color of the page's top bar (--bg-panel), told at the start and when
// the theme changes, which is a class on the body.
class EdgeColor: NSObject, WKScriptMessageHandler {
  static let script = """
    (function(){
      let last = "";
      function tell(){
        const c = getComputedStyle(document.body).getPropertyValue("--bg-panel").trim();
        if(c && c !== last){ last = c; window.webkit.messageHandlers.p37edge.postMessage(c); }
      }
      try{ new MutationObserver(tell).observe(document.body, { attributes:true, attributeFilter:["class"] }); tell(); }catch(e){}
    })();
    """
  private let told: (UIColor) -> Void
  init(_ told: @escaping (UIColor) -> Void) { self.told = told }
  func userContentController(_ c: WKUserContentController, didReceive message: WKScriptMessage) {
    guard let s = message.body as? String, s.count == 7, s.hasPrefix("#"), let v = Int(s.dropFirst(), radix: 16) else { return }
    told(UIColor(red: CGFloat(v >> 16) / 255, green: CGFloat(v >> 8 & 255) / 255, blue: CGFloat(v & 255) / 255, alpha: 1))
  }
}

@_cdecl("init_plugin_p37_native_audio")
func initPlugin() -> Plugin {
  return NativeAudioPlugin()
}
