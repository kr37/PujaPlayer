#!/usr/bin/env python3
"""Drives the audit app's page step by step through orders.py: driver.py <step> [<step> ...]
Each: a line at its start, the script, the named buttons pressed as their dialogs come, a wait until the page
is quiet (nothing importing, converting, writing, sending, no print due) for 6 s, a line at its end, 65 s of rest."""
import glob, json, os, sys, time, urllib.request
R = "/tmp/pp-stab/"
def run(code, nowait=False, t=120):
    q = urllib.request.Request("http://127.0.0.1:8899/run" + ("?nowait" if nowait else ""), code.encode(), method="POST")
    return json.loads(urllib.request.urlopen(q, timeout=t).read())
def val(code):
    a = run(code)
    if not a["ok"]: raise SystemExit("page error: " + str(a["v"])[:600])
    return a["v"]
def mark(name, at): open(R + "results/steps.jsonl", "a").write(json.dumps({"t": round(time.time(), 2), "step": name, "at": at}) + "\n")
def say(*a): print(time.strftime("%H:%M:%S"), *a, flush=True)
def pick(f): open(R + "run/pick", "w").write("\n".join(sorted(glob.glob(R + "rec/" + f))))
LIB = os.environ.get("LIB", "auditlib")  # the test library on the local sync server
def ev(js): open(R + "run/eval.tmp", "w").write(js); os.rename(R + "run/eval.tmp", R + "run/eval.js")
BUSY = "const q = __quiet(); return q"
def quiet(presses, secs=6, limit=1500):
    t0 = last = time.time(); seen = None
    while time.time() - t0 < limit:
        q = val(BUSY)
        for p in presses:
            if val("return __press(%s)" % json.dumps(p)): say("pressed", p); last = time.time()
        b = bool(q["ops"] or q["conv"] or q["convRun"] or q["imp"] or q["writing"] or q["up"] or q["due"] or q["sync"] == "syncing" or val("return !!window.__going"))
        if (q["ops"], q["modal"]) != seen: seen = (q["ops"], q["modal"]); say(q)
        if b: last = time.time()
        if time.time() - last >= secs: return
        time.sleep(0.7)
    say("NOT QUIET after", limit, "s")
def step(name, js=None, presses=(), before=None, press=False, rest=65):
    if before: before()
    time.sleep(10); mark(name, "start"); say("==", name)
    if js and press: ev(js)
    elif js: run("window.__going = true; (async()=>{ try{ %s }catch(e){ window.__err = String(e && e.stack || e); } finally{ window.__going = false; } })()" % js)
    time.sleep(2); quiet(presses); mark(name, "end"); say("-- done", name, val("const e = window.__err; window.__err = null; return e || null"))
    time.sleep(rest)
T = "const tr = root.library.find(t=> /%s/.test(t.filename || ''));"
IMPORT = ["^Copy", "^Import", "^Continue$", "^Done$", "^OK$", "^Close$", "^Leave as they are$"]
STEPS = {
 "first": lambda: [(time.sleep(2), run("return __press(%s)" % json.dumps(b))) for b in ("^Use this place", "^English$", "^Use this place", "^No, just start")],
 "a": lambda: step("a empty library", rest=30),
 "b": lambda: step("b import M1 (MP3)", "await desktopImportFiles();", IMPORT, lambda: pick("M1.mp3")),
 "c": lambda: step("c import W1 (WAV)", "await desktopImportFiles();", IMPORT, lambda: pick("W1.wav")),
 "set": lambda: say(val("""root.formatPolicy = Object.assign({}, formatPolicy(), {when: "untouched"}); await saveState();
   Object.defineProperty(document, "visibilityState", {configurable: true, get: ()=> "visible"}); Object.defineProperty(document, "hidden", {configurable: true, get: ()=> false}); return formatPolicy().when""")),
 "ids": lambda: say(val("window.__w1 = (root.library.find(t=> /W1/.test(t.filename || t.name)) || {}).id; window.__m1 = (root.library.find(t=> /M1/.test(t.filename || t.name)) || {}).id; return [window.__w1, window.__m1]")),
 "d": lambda: step("d play W1, seek, play, stop", """const W = ms=> new Promise(r=> setTimeout(r, ms)); audioEl.muted = true;
   const pl = {id: uid(), kind: "playlist", name: "Audit", items: [{id: uid(), kind: "track", refId: __w1, order: 0}]}; root.tree.push(pl); await saveState();
   await playItem(pl.items[0].id); audioEl.muted = true; await W(30000); window.__played = [audioEl.currentTime, audioEl.paused];
   audioEl.currentTime = audioEl.duration / 2; await W(30000); window.__played.push(audioEl.currentTime, audioEl.paused, audioEl.src.slice(0, 40)); togglePlay(); await W(1500); window.__played.push(audioEl.paused);"""),
 "e": lambda: step("e W1's title and album changed", """if(currentItemId) { try{ audioEl.pause(); }catch(e){} }
   openEditLibraryTrack(findLibraryTrack(__w1)); await new Promise(r=> setTimeout(r, 1200));
   document.getElementById("editName").value = "A long teaching, retitled"; document.getElementById("editAlbum").value = "Audit album"; document.getElementById("editSaveGo").click(); await new Promise(r=> setTimeout(r, 3000));"""),
 "e2": lambda: step("e2 those details into its file", """const o = root.library.find(t=> t.id !== __w1 && t.id !== __m1), pl = {id: uid(), kind: "playlist", name: "Other", items: [{id: uid(), kind: "track", refId: o.id, order: 0}]};
   root.tree.push(pl); await saveState(); await playItem(pl.items[0].id); audioEl.muted = true; await new Promise(r=> setTimeout(r, 2000)); togglePlay(); retagWhenFreeSoon(); await new Promise(r=> setTimeout(r, 9000));"""),
 "f": lambda: step("f W1's recording replaced by W2", "window.__ev(`window.__going = true; replaceLibraryTrackFile(findLibraryTrack(window.__w1)).catch(e=> window.__err = String(e)).finally(()=> window.__going = false)`);", ["^Replace"], lambda: pick("W2.wav"), press=True),
 "g": lambda: step("g that track converted to MP3", "await convertTracks([__w1], {asked: true});", ["^Convert", "^Download"]),
 "m": lambda: step("m 30 MP3s of 20 MB added, sent whole", "await desktopImportFiles();", IMPORT, lambda: pick("many/F*.mp3"), rest=75),
 "h": lambda: step("h Back up now", "await performUserBackup();", ["^New full backup", "^Back up", "^Save a full", "^OK$"]),
 "i": lambda: step("i made shared, everything sent", "window.__join = await joinSharedLibrary('http://127.0.0.1:8877/sync.php', '%s test passphrase number auditlib', 'Audit Mac');" % LIB, ["^Do it now$", "^Join$", "^Share as they are$"]),
}
if __name__ == "__main__":
    for s in sys.argv[1:]: STEPS[s]()
