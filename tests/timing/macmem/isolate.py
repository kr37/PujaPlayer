#!/usr/bin/env python3
"""isolate.py <letter…>: the backup's calls one at a time on the long WAV, each from a rested page, each marked in steps.jsonl."""
import json, subprocess, sys, time
R = "/tmp/pp-stab/"
def run(js, t=100): return json.loads(subprocess.run([R + "scripts/run.sh", js], capture_output=True, text=True, env={"T": str(t), "PATH": "/usr/bin:/bin"}).stdout or "null")
def mark(n, at): open(R + "results/steps.jsonl", "a").write(json.dumps({"t": round(time.time(), 2), "step": n, "at": at}) + "\n")
def mem():
    d = json.loads(open(R + "results/mem.jsonl").readlines()[-1]); return d.get("WebContent", 0)
SRC = "const b = (await idbGet('audio', __w1)).blob; if(!isDiskBlob(b)) throw new Error('not read from disk');"
CALLS = {
 "A": ("X-A realBlob alone", SRC + "window.__real = await realBlob(b); return __real.size;"),
 "B": ("X-B blobCrc32 of that Blob alone", "const r = await blobCrc32(__real); return r;"),
 "D": ("X-D the same checksum, the Blob in 8 MB slices", "let c = 0^(-1), n = 0; for(let at = 0; at < __real.size; at += 8388608){ const u = new Uint8Array(await __real.slice(at, at + 8388608).arrayBuffer()); c = crc32Step(c, u); n += u.length; } return {crc:(c^(-1))>>>0, bytes:n};"),
 "C": ("X-C the same checksum read from the disk file", SRC + "return await blobCrc32(b);"),
}
for k in sys.argv[1:]:
    t0 = time.time()
    while mem() > 260 and time.time() - t0 < 90: time.sleep(1)
    n, js = CALLS[k]; b = mem(); mark(n, "start"); t = time.time(); a = run(js); s = time.time() - t; mark(n, "end"); time.sleep(2)
    M = [json.loads(l) for l in open(R + "results/mem.jsonl")]; W = [(m.get("WebContent", 0), round(m["t"] - t, 1)) for m in M if t <= m["t"] <= t + s + 1]
    print(n, "| before", b, "| highest", max(W), "| end", W[-1], "| %.1f s |" % s, json.dumps(a)[:200], "| curve", [int(w[0]) for w in W[::4]], flush=True)
