#!/usr/bin/env python3
"""Puts the bells in this folder into 37-player.html, at its end, between the
BELLS markers, so that the page has them offline (suppliedBells). Run it after
adding or changing one:  python3 bells/embed_bells.py

Each bell is <key>.mp3; BELLS below names it. A key, once shipped, isn't
changed: it's the mark on the track made from it in people's libraries."""
import base64, html, os, re, textwrap

HERE = os.path.dirname(os.path.abspath(__file__))
PAGE = os.path.join(HERE, "..", "37-player.html")
BELLS = [("bell-1", "Bell")]

with open(PAGE, encoding="utf-8", newline="") as f:
    page = f.read()
parts = []
for key, name in BELLS:
    with open(os.path.join(HERE, key + ".mp3"), "rb") as f:
        data = base64.b64encode(f.read()).decode("ascii")
    parts.append('<script type="application/x-bell" id="%s" data-name="%s">\n%s\n</script>\n'
                 % (key, html.escape(name, quote=True), "\n".join(textwrap.wrap(data, 1000))))
new, n = re.subn(r"(<!-- BELLS:BEGIN[^\n]*-->\n).*?(<!-- BELLS:END -->)", lambda m: m.group(1) + "".join(parts) + m.group(2), page, flags=re.S)
if n != 1:
    raise SystemExit("The BELLS markers weren't found once in the page")
with open(PAGE, "w", encoding="utf-8", newline="") as f:
    f.write(new)
print("%d bell(s) in the page, %d KB" % (len(parts), sum(map(len, parts)) // 1024))
