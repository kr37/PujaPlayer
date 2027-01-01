#!/usr/bin/env python3
"""From mem.jsonl and steps.jsonl: for each step, each process's footprint before (median of the 10 s before it),
highest while it ran, and a minute after its end (median of 50-65 s), in MB; and how long it took."""
import json, statistics as st, sys
d = "/tmp/pp-stab/results/"
M = [json.loads(l) for l in open(d + "mem.jsonl")]; S = [json.loads(l) for l in open(d + "steps.jsonl")]
open_ = {}
print("%-34s %6s | %-24s | %-24s | %-18s | %-18s" % ("step", "secs", "WebContent bef/high/after", "Networking", "app", "GPU"))
for s in S:
    if s["at"] == "start": open_[s["step"]] = s["t"]; continue
    a, b = open_.pop(s["step"], None), s["t"]
    if a is None: continue
    cells = []
    for k in ("WebContent", "Networking", "app", "GPU"):
        f = lambda lo, hi: [m[k] for m in M if lo <= m["t"] <= hi and k in m]
        x, y, z = f(a - 10, a), f(a, b), f(b + 50, b + 65)
        cells.append("%5.0f %6.0f %6s" % (st.median(x) if x else 0, max(y) if y else 0, "%.0f" % st.median(z) if z else "-"))
    print("%-34s %6.0f | %-24s | %-24s | %-18s | %-18s" % (s["step"], b - a, *cells))
