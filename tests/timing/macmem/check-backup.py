#!/usr/bin/env python3
"""check-backup.py <home folder>: the newest backup in its Downloads: does the zip open, is every entry's checksum right,
and is each sound in it byte for byte the library's own file?"""
import glob, hashlib, os, sys, zipfile
h = sys.argv[1]; f = max(glob.glob(h + "/Downloads/*.37p"), key=os.path.getmtime); z = zipfile.ZipFile(f)
print("file", os.path.getsize(f), "bytes,", len(z.infolist()), "entries")
bad = z.testzip(); print("every entry's checksum:", "right" if bad is None else "WRONG in " + bad)
def md(o):
    m = hashlib.md5()
    for b in iter(lambda: o.read(1 << 22), b""): m.update(b)
    return m.hexdigest()
lib = {}
for d, _, fs in os.walk(h + "/Music"):
    for n in fs:
        p = os.path.join(d, n)
        if n.lower().endswith((".wav", ".mp3")): lib[md(open(p, "rb"))] = (os.path.getsize(p), n)
for i in z.infolist():
    if i.file_size > 1e6 or i.filename.lower().endswith((".wav", ".mp3")):
        m = md(z.open(i)); print(i.file_size, os.path.splitext(i.filename)[1], "same bytes as the library's file" if m in lib else "NOT any file in the library")
print("the library's own:", sorted(v[0] for v in lib.values()))
