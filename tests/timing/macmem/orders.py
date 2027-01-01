#!/usr/bin/env python3
"""Passes scripts to the page's hook (hook.js) and its answers back.
GET /next: the page waits here for an order. POST /run {code}: put one in and wait for its answer
(?nowait: only its number). GET /answer?id=N. Local only."""
import json, queue, sys, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs
Q = queue.Queue(); A = {}; C = threading.Condition(); N = [0]
class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def out(self, o, code=200):
        b = json.dumps(o).encode(); self.send_response(code)
        for k, v in (("Content-Type", "application/json"), ("Content-Length", str(len(b))), ("Access-Control-Allow-Origin", "*"), ("Access-Control-Allow-Headers", "*")): self.send_header(k, v)
        self.end_headers(); self.wfile.write(b)
    def do_OPTIONS(self): self.out({})
    def do_GET(self):
        u = urlparse(self.path)
        if u.path == "/next":
            try: o = Q.get(timeout=20)
            except queue.Empty: o = {}
            try: self.out(o)
            except OSError:
                if o: Q.put(o)
        elif u.path == "/answer": self.out(A.get(int(parse_qs(u.query)["id"][0]), {"waiting": True}))
    def do_POST(self):
        u = urlparse(self.path); body = self.rfile.read(int(self.headers.get("Content-Length") or 0)).decode()
        if u.path == "/done":
            a = json.loads(body); a["at"] = time.time()
            with C: A[a["id"]] = a; C.notify_all()
            self.out({})
        elif u.path == "/run":
            with C: N[0] += 1; i = N[0]
            Q.put({"id": i, "code": body})
            if "nowait" in u.query: return self.out({"id": i})
            with C: C.wait_for(lambda: i in A, timeout=3600)
            self.out(A.get(i, {"id": i, "ok": False, "v": "no answer"}))
ThreadingHTTPServer(("127.0.0.1", 8899), H).serve_forever()
