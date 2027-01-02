#!/usr/bin/env python3
"""rest.py: for every step whose name begins with R- or m: both processes before, highest (to 10 s after its end), a minute after, five minutes after."""
import json
R = "/tmp/pp-stab/results/"; M = [json.loads(l) for l in open(R + "mem.jsonl")]; S = [json.loads(l) for l in open(R + "steps.jsonl")]; st = {}
for s in S:
    if s["at"] == "start": st[s["step"]] = s["t"]; continue
    a, b = st.get(s["step"]), s["t"]
    if not a or s["step"][:2] not in ("R-", "m ", "i "): continue
    pid = min(M, key=lambda m: abs(m["t"] - b)).get("app_pid"); N = [m for m in M if m["app_pid"] == pid]
    def near(t): m = min(N, key=lambda m: abs(m["t"] - t)); return m if abs(m["t"] - t) < 5 else {}
    print("%-50s %4.0f s" % (s["step"][:50], b - a), *["| %s %s" % (k, " / ".join(str(round(x)) if x is not None else "-" for x in (near(a - 1).get(k), max(m[k] for m in N if a <= m["t"] <= b + 10), near(b + 60).get(k), near(b + 298).get(k)))) for k in ("WebContent", "Networking")])
