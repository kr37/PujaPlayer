#!/usr/bin/env python3
"""A server on this Mac that takes a PUT and throws it away (127.0.0.1:8898), for sending alone."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
class H(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    def log_message(self, *a): pass
    def cors(self, code):
        self.send_response(code); self.send_header("Access-Control-Allow-Origin", "*"); self.send_header("Access-Control-Allow-Methods", "*"); self.send_header("Access-Control-Allow-Headers", "*"); self.send_header("Content-Length", "0")
        if "close" in self.path: self.send_header("Connection", "close"); self.close_connection = True
        self.end_headers()
    def do_OPTIONS(self): self.cors(204)
    def do_PUT(self):
        n = int(self.headers.get("Content-Length") or 0)
        while n > 0: n -= len(self.rfile.read(min(n, 1 << 20))) or n
        if "stall" in self.path:  # an answer that begins and never ends
            self.send_response(200); self.send_header("Access-Control-Allow-Origin", "*"); self.send_header("Content-Length", "100"); self.end_headers(); self.wfile.write(b"{"); self.wfile.flush()
            import time; time.sleep(90); self.close_connection = True; return
        self.cors(200)
ThreadingHTTPServer(("127.0.0.1", 8898), H).serve_forever()
