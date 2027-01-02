#!/usr/bin/env python3
"""While the steps run: each time a process of the audit app passes a new 300 MB mark within a step, keeps the
system's own account of its memory (footprint, and vmmap --summary for the page) in results/snap-*."""
import json, subprocess, time
R = "/tmp/pp-stab/results/"; top = {}; last = None
while True:
    try: m = json.loads(open(R + "mem.jsonl").readlines()[-1]); s = json.loads(open(R + "steps.jsonl").readlines()[-1])
    except Exception: time.sleep(1); continue
    if time.time() - m["t"] > 30: break
    k = s["step"][:1]
    if k != last: top, last = {}, k
    for p in ("WebContent", "Networking", "app", "GPU"):
        lvl = int(m.get(p, 0) // 300)
        if lvl > top.get(p, 0):
            top[p] = lvl; f = R + "snap-%s-%s-%d.txt" % (k, p, m[p]); pid = str(m[p + "_pid"])
            with open(f, "w") as o:
                subprocess.run(["footprint", pid], stdout=o, stderr=o)
                subprocess.run(["vmmap", "--summary", pid], stdout=o, stderr=o)
    time.sleep(1)
