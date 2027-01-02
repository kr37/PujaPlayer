#!/usr/bin/env python3
"""check-server.py <home folder> <library name>: is every sound in the library on the sync server, byte for byte?"""
import hashlib, os, sys
def md(p):
    m = hashlib.md5()
    with open(p, "rb") as o:
        for b in iter(lambda: o.read(1 << 22), b""): m.update(b)
    return m.hexdigest()
def files(top, ok): return [os.path.join(d, n) for d, _, fs in os.walk(top) for n in fs if ok(d, n)]
L = files(sys.argv[1] + "/Music", lambda d, n: n.lower().endswith((".wav", ".mp3")))
S = files("/tmp/pp-stab/syncdata/" + sys.argv[2] + "/audio", lambda d, n: True); s = {}
for p in S: s.setdefault(md(p), []).append(p)
miss = [os.path.getsize(p) for p in L if md(p) not in s]
print("library", len(L), "sounds,", sum(map(os.path.getsize, L)), "bytes | server", len(S), "files,", sum(map(os.path.getsize, S)), "bytes | not on the server:", miss or "none")
