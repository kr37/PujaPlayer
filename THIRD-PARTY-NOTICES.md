# Third-party notices

## Lucide / Feather icon style

A few of 37 Player's small icons (the bars for what's playing now, the clock
for a silence) are inline SVG drawn in the style of the Lucide and Feather
icon sets, adapted for 37 Player. The stop square and the play triangle are
plain shapes. Nothing is loaded from either project.

- Feather (https://feathericons.com/): MIT License,
  Copyright (c) 2013-2023 Cole Bemis.
- Lucide (https://lucide.dev/): ISC License,
  Copyright (c) for portions of Lucide are held by Cole Bemis 2013-2023 as
  part of Feather (MIT); all other copyright (c) for Lucide are held by
  Lucide Contributors 2026.

Both licences allow use, copying, modification and distribution, provided the
copyright notice and permission notice are kept. They are provided "as is",
without warranty of any kind.

## ffmpeg.wasm (the converter)

PujaPlayer converts recordings with ffmpeg.wasm 0.12.10 (`@ffmpeg/core`),
which is FFmpeg (https://ffmpeg.org/) and other libraries, x264, x265 and
LAME among them, compiled to WebAssembly. It is a separate program: a device
downloads it from pujaplayer.com the first time something needs converting,
or finds it beside the app in the apps for Mac, Windows and Linux.

- This build includes GPL parts, so as a whole it is under the GNU General
  Public License, version 2 or later: https://www.gnu.org/licenses/gpl-2.0.html
- Its source is https://github.com/ffmpegwasm/ffmpeg.wasm at commit 71aa99d,
  whose Dockerfile names each library's own source. PujaPlayer's build
  changes only two settings (no WebAssembly SIMD). The changes and the whole
  build are `.github/workflows/ffmpeg-nosimd.yml` on this repository's
  `ffmpeg-nosimd` branch, and the result is its release
  `ffmpeg-core-0.12.10-nosimd`.
