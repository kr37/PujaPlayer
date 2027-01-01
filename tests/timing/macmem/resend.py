#!/usr/bin/env python3
"""resend.py <variant…>: the long WAV and the MP3 (1.7 GB) sent again at once under new names by the page's own sharedSendInPieces,
with the page's functions as they were or changed: see V.
Before each, a wait until the page and Networking are at rest. The server's files are then compared by size and removed."""
import json, os, subprocess, sys, time, uuid
R = "/tmp/pp-stab/"; LIB = os.environ.get("LIB", "auditlib")
def run(js, t=100): return json.loads(subprocess.run([R + "scripts/run.sh", js], capture_output=True, text=True, env={"T": str(t), "PATH": "/usr/bin:/bin"}).stdout or "null")
def mark(n, at): open(R + "results/steps.jsonl", "a").write(json.dumps({"t": round(time.time(), 2), "step": n, "at": at}) + "\n")
def mems(): return [json.loads(l) for l in open(R + "results/mem.jsonl").readlines()[-400:]]
KEEP = "window.__sf = window.__sf || sharedFetch.toString(); window.__fw = window.__fw || fetchWithLimits.toString(); const swap = (s, a, b)=>{ const n = s.replace(a, b); if(n === s) throw new Error('nothing changed'); return n; };"
BLOBS = "sharedFetch = eval('(' + swap(__sf, 'if(WEBKIT_ENGINE && init && init.body && (isDiskBlob', 'if(false && (isDiskBlob') + ')');"
ORIG = "fetchWithLimits = eval('(' + __fw + ')');"
def fwl(a, b): return "fetchWithLimits = eval('(' + swap(__fw, %s, %s) + ')');" % (json.dumps(a), json.dumps(b))
SENDLINE = "if(WEBKIT_ENGINE && init && init.body && (isDiskBlob(init.body) || init.body instanceof Blob) && init.body.size > 0 && init.body.size <= WEBKIT_BODY_BYTES_MAX) init = Object.assign({}, init, {body: await init.body.arrayBuffer()});"
# one 16 MB buffer for each request at a time, filled 8 MB at a time and used again: fetch copies what it is given
REUSE = """window.__bufs = []; window.__reuse = async (cfg, params, init)=>{ const b = init.body, u = __bufs.pop() || new Uint8Array(16777216);
  try{ for(let at = 0; at < b.size; at += 8388608) u.set(new Uint8Array(await b.slice(at, Math.min(b.size, at + 8388608)).arrayBuffer()), at);
    return await __plain(cfg, params, Object.assign({}, init, {body: u.subarray(0, b.size)})); } finally { __bufs.push(u); } };
  window.__plain = eval('(' + swap(__sf, 'if(WEBKIT_ENGINE && init && init.body && (isDiskBlob', 'if(false && (isDiskBlob') + ')');
  sharedFetch = async (cfg, params, init)=> init && init.body && (isDiskBlob(init.body) || init.body instanceof Blob) && init.body.size > 1048576 && init.body.size <= 16777216 ? __reuse(cfg, params, init) : __plain(cfg, params, init);"""
V = {"026": "sharedFetch = eval('(' + __sf + ')');" + ORIG,
     "027": BLOBS + ORIG,
     "A-own-answer": BLOBS + fwl("const reader = res.body.getReader();", "if(sending) return res; const reader = res.body.getReader();"),
     "B-cancel-after": BLOBS + fwl("if(r.done) c.close();", "if(r.done){ c.close(); reader.cancel().catch(()=>{}); }"),
     "B2-release-lock": BLOBS + fwl("if(r.done) c.close();", "if(r.done){ c.close(); reader.releaseLock(); }"),
     "C-one-buffer": REUSE + ORIG,
     "D-text-first": BLOBS + fwl("const reader = res.body.getReader();", "if(sending){ const txt = await res.text(); return new Response(txt, {status: res.status, statusText: res.statusText, headers: res.headers}); } const reader = res.body.getReader();")}
SEND = "const cfg = sharedConfig(); return await Promise.all([[__w1, '%s'], [__m1, '%s']].map(async ([id, name])=> sharedSendInPieces(cfg, {kind: 'audio', name, id}, (await idbGet('audio', id)).blob)));"
for k in sys.argv[1:]:
    t0 = time.time()
    while mems()[-1]["WebContent"] > 300 and time.time() - t0 < 100: time.sleep(1)
    a = run(KEEP + V[k] + "return 1"); assert a["ok"], a
    names = [str(uuid.uuid4()) + ".0" for _ in "12"]; b = mems()[-1]; n = "R-" + k + " 1.7 GB sent again, functions of " + k
    mark(n, "start"); t = time.time(); a = run(SEND % tuple(names), 99); s = time.time() - t; mark(n, "end"); time.sleep(8)
    m = [x for x in mems() if x["t"] >= t]; d = R + "syncdata/" + LIB + "/audio/"
    sizes = [os.path.getsize(d + x) if os.path.exists(d + x) else None for x in names]
    print("%s | page %d / %d / %d | Networking %d / %d / %d (before, highest, 8 s after) | %.0f s | %s | server has %s" % (n, b["WebContent"], max(x["WebContent"] for x in m), m[-1]["WebContent"], b["Networking"], max(x["Networking"] for x in m), m[-1]["Networking"], s, (a or {}).get("v"), sizes), flush=True)
    for x in names:
        if os.path.exists(d + x): os.remove(d + x)
