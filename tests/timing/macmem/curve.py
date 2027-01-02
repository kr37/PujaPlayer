#!/usr/bin/env python3
"""curve.py <step's first letters> [every n s]: every process's footprint through a step, and the highest of each."""
import json, sys
R = "/tmp/pp-stab/results/"; n = float(sys.argv[2]) if len(sys.argv) > 2 else 3
M = [json.loads(l) for l in open(R + "mem.jsonl")]; S = [json.loads(l) for l in open(R + "steps.jsonl")]
a = [s["t"] for s in S if s["step"].startswith(sys.argv[1]) and s["at"] == "start"][-1]
b = next((s["t"] for s in S if s["step"].startswith(sys.argv[1]) and s["at"] == "end" and s["t"] > a), 9e12)
K = ("WebContent", "Networking", "Networking_w", "app", "app_w", "GPU"); last = -99
for m in M:
    t = m["t"] - a
    if 0 <= t and m["t"] <= b + 60 and t - last >= n: last = t; print("%6.1f" % t, "  ".join("%s %s" % (k, m.get(k)) for k in K))
for k in K: print("highest", k, max(m.get(k, 0) for m in M if a <= m["t"] <= b), "at", round(max((m.get(k, 0), m["t"]) for m in M if a <= m["t"] <= b)[1] - a, 1), "s")
