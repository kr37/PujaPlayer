#!/bin/bash
# W1, W2: mono 16-bit 44.1 kHz WAVs of 255:47; M1: an MP3 at 192 kbps. A tone, noise, and a level that changes.
cd /tmp/pp-stab/rec; D=15347
gen(){ f=$1; n=$2; shift 2; ffmpeg -v error -y -f lavfi -i "sine=f=${f}:r=44100:d=${D}" -f lavfi -i "anoisesrc=r=44100:d=${D}:a=0.05:seed=${n}" -filter_complex "[0][1]amix=inputs=2,volume='0.6+0.4*sin(t/${n})':eval=frame" -ac 1 -ar 44100 "$@"; }
gen 220 37 -c:a pcm_s16le W1.wav & gen 262 41 -c:a libmp3lame -b:a 192k M1.mp3 & wait
for f in W1.wav M1.mp3; do echo $f $(ffprobe -v error -show_entries format=duration,size -of csv=p=0 $f); done
