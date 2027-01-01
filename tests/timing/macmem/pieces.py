#!/usr/bin/env python3
"""pieces.py <letter…>: 16 MB pieces of the long WAV, as the sending makes them, one way at a time; the Networking process is what is watched.
Between two, the page's collector is made to run (small objects made and dropped) until Networking is small again."""
import json, subprocess, sys, time
R = "/tmp/pp-stab/"
def run(js, t=100): return json.loads(subprocess.run([R + "scripts/run.sh", js], capture_output=True, text=True, env={"T": str(t), "PATH": "/usr/bin:/bin"}).stdout or "null")
def mark(n, at): open(R + "results/steps.jsonl", "a").write(json.dumps({"t": round(time.time(), 2), "step": n, "at": at}) + "\n")
def mem(): d = json.loads(open(R + "results/mem.jsonl").readlines()[-1]); return d.get("Networking", 0), d.get("WebContent", 0)
CHURN = "for(let k=0;k<25;k++){ let a=[]; for(let i=0;i<120000;i++) a.push({i, s:'x'+i}); a=null; await new Promise(r=>{ const c=new MessageChannel(); c.port1.onmessage=()=>r(); c.port2.postMessage(0); }); } return 1"
LOOP = "const b = (await idbGet('audio', __w1)).blob; let n = 0; for(let at = 0; at < b.size; at += 16777216){ const p = b.slice(at, Math.min(b.size, at + 16777216)); %s n++; } return n;"
PUT = "await (await fetch('http://127.0.0.1:8898/', {method: 'PUT', cache: 'no-store', body: %s})).text();"
URL = "http://127.0.0.1:8898/?op=file"
def send(f, url, body): return LOOP % ("await (await %s('%s', {method: 'PUT', cache: 'no-store', headers: {'X-Library': 'x'}, body: %s})).text();" % (f, url, body))
CUT = "const src = fetchWithLimits.toString(), cut = src.replace('%s', '%s'); if(cut === src) throw new Error('nothing cut'); window.__fwl = eval('(' + cut + ')'); "
W = {"1": ("Z-1 Blob, plain fetch, connection kept", send("fetch", URL, "await realBlob(p)")),
     "2": ("Z-2 Blob, plain fetch, server closes each connection", send("fetch", URL + "&close", "await realBlob(p)")),
     "3": ("Z-3 Blob, the page's fetchWithLimits, connection kept", send("fetchWithLimits", URL, "await realBlob(p)")),
     "4": ("Z-4 Blob, fetchWithLimits, server closes", send("fetchWithLimits", URL + "&close", "await realBlob(p)")),
     "5": ("Z-5 bytes (arrayBuffer), fetchWithLimits, server closes", send("fetchWithLimits", URL + "&close", "await p.arrayBuffer()")),
     "6": ("Z-6 Blob, plain fetch with an AbortController's signal", LOOP % ("const ctl = new AbortController(); await (await fetch('" + URL + "', {method: 'PUT', cache: 'no-store', signal: ctl.signal, body: await realBlob(p)})).text();")),
     "7": ("Z-7 Blob, plain fetch, the answer read by res.body.getReader()", LOOP % ("const res = await fetch('" + URL + "', {method: 'PUT', cache: 'no-store', body: await realBlob(p)}); const rd = res.body.getReader(); while(!(await rd.read()).done);")),
     "8": ("Z-8 Blob, plain fetch, res.body touched, then text()", LOOP % ("const res = await fetch('" + URL + "', {method: 'PUT', cache: 'no-store', body: await realBlob(p)}); window.__touched = !!res.body; await res.text();")),
     "9": ("Z-9 bytes (arrayBuffer), plain fetch, the answer read by getReader()", LOOP % ("const res = await fetch('" + URL + "', {method: 'PUT', cache: 'no-store', body: await p.arrayBuffer()}); const rd = res.body.getReader(); while(!(await rd.read()).done);")),
     "A": ("Z-A Blob, plain fetch, the answer put in a new Response over a ReadableStream", LOOP % ("const res = await fetch('" + URL + "', {method: 'PUT', cache: 'no-store', body: await realBlob(p)}); const rd = res.body.getReader(); const out = new Response(new ReadableStream({async pull(c){ const r = await rd.read(); if(r.done) c.close(); else c.enqueue(r.value); }}, {highWaterMark: 0}), {status: res.status, headers: res.headers}); await out.text();")),
     "B": ("Z-B Blob, plain fetch with a signal and a timer that is cleared", LOOP % ("const ctl = new AbortController(); const tm = setTimeout(()=> ctl.abort(), 90000); const res = await fetch('" + URL + "', {method: 'PUT', cache: 'no-store', signal: ctl.signal, body: await realBlob(p)}); clearTimeout(tm); await res.text();")),
     "C": ("Z-C fetchWithLimits without init.signal", CUT % ("init.signal = ctl.signal;", "") + send("window.__fwl", URL, "await realBlob(p)")),
     "D": ("Z-D fetchWithLimits without its own text(), json() and the rest put on the answer", CUT % ("out[m] = function(){", "void function(){") + send("window.__fwl", URL, "await realBlob(p)")),
     "E": ("Z-E fetchWithLimits answering with the browser's own answer", CUT % ("const reader = res.body.getReader();", "return res; const reader = null;") + send("window.__fwl", URL, "await realBlob(p)")),
     "F": ("Z-F fetchWithLimits without the 60 s timer in pull()", CUT % ("quiet = setTimeout(", "quiet = ((f, ms)=> 0)(") + send("window.__fwl", URL, "await realBlob(p)")),
     "G": ("Z-G fetchWithLimits without the first timer's giveUp (30 s, no answer)", CUT % ("const timer = setTimeout(", "const timer = ((f, ms)=> 0)(") + send("window.__fwl", URL, "await realBlob(p)")),
     "H": ("Z-H fetchWithLimits with a stream of its own, but fetch given no init of its own making", CUT % ("init = Object.assign({}, init || {});", "") + send("window.__fwl", URL, "await realBlob(p)")),
     "I": ("Z-I fetchWithLimits without cancel() on its stream", CUT % ("cancel(reason){ clearTimeout(quiet); return reader.cancel(reason).catch(()=>{}); },", "") + send("window.__fwl", URL, "await realBlob(p)")),
     "S": ("Y-S each piece made a Blob (realBlob), not sent", LOOP % "await realBlob(p);"),
     "U": ("Y-U each piece made a Blob (realBlob) and sent", LOOP % (PUT % "await realBlob(p)")),
     "V": ("Y-V each piece read as bytes (arrayBuffer) and sent", LOOP % (PUT % "await p.arrayBuffer()"))}
print("before the collector was made to run: Networking %s, page %s" % mem(), flush=True)
for k in sys.argv[1:] + ["end"]:
    for i in range(1):
        run(CHURN); time.sleep(1.5)
        if mem()[0] < 60: break
    print("   collector made to run %d times: Networking %s, page %s" % ((i + 1,) + mem()), flush=True)
    if k == "end": break
    n, js = W[k]; b = mem(); mark(n, "start"); t = time.time(); a = run(js); s = time.time() - t; mark(n, "end"); time.sleep(1)
    if mem()[1] > 1500: print('page past 1.5 GB: stopped'); break
    M = [m for m in map(json.loads, open(R + "results/mem.jsonl")) if t <= m["t"] <= t + s + 1]
    print(n, "| Networking before", b[0], "highest", max(m["Networking"] for m in M), "| page before", b[1], "highest", max(m["WebContent"] for m in M), "| written by Networking", M[-1]["Networking_w"] - M[0]["Networking_w"], "MB | %.1f s |" % s, a and (a["ok"], a["v"]), flush=True)
