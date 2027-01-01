#!/usr/bin/env python3
"""The physical footprint of the audit app's processes, twice a second, as JSON lines.
  sampler.py <app pid> <out file>
WebKit's processes are children of launchd, so the app's are told apart by the system's own
"responsible process" (responsibility_get_pid_responsible_for_pid). phys_footprint is what
`footprint` and Activity Monitor show (proc_pid_rusage)."""
import ctypes, json, subprocess, sys, time
app = int(sys.argv[1]); out = open(sys.argv[2], "a", buffering=1)
L = ctypes.CDLL(None)
class RU(ctypes.Structure): _fields_ = [("uuid", ctypes.c_uint8 * 16)] + [(n, ctypes.c_uint64) for n in "user sys idlew intw pageins wired resident phys start exit cu cs ciw cintw cpi cet dr dw".split()] + [("pad", ctypes.c_uint64 * 40)]
def usage(pid):
    r = RU()
    return r if L.proc_pid_rusage(pid, 2, ctypes.byref(r)) == 0 else None
def family():
    d = {"app": app}
    for l in subprocess.run(["ps", "axo", "pid=,comm="], capture_output=True, text=True).stdout.splitlines():
        p, c = l.split(None, 1)
        if "com.apple.WebKit." in c and L.responsibility_get_pid_responsible_for_pid(int(p)) == app: d[c.rsplit(".", 1)[-1]] = int(p)
    return d
fam, n = family(), 0
while usage(app):
    if n % 20 == 0: fam = family()
    n += 1; row = {"t": round(time.time(), 2)}
    for k, p in fam.items():
        r = usage(p)
        if r: row[k] = round(r.phys / 1e6, 1); row[k + "_w"] = round(r.dw / 1e6)
        row[k + "_pid"] = p
    out.write(json.dumps(row) + "\n"); time.sleep(0.5)
