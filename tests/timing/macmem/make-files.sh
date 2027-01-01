#!/bin/bash
# F01..F30.mp3: 30 MP3s of about 20 MB, a tone and noise, each different (for the files sent whole)
mkdir -p /tmp/pp-stab/rec/many; cd /tmp/pp-stab/rec/many
one(){ n=$1; ffmpeg -v error -y -f lavfi -i "sine=f=$((200+n*17)):r=44100:d=500" -f lavfi -i "anoisesrc=r=44100:d=500:a=0.05:seed=$((1000+n))" -filter_complex "[0][1]amix=inputs=2,volume='0.6+0.4*sin(t/$((n+5)))':eval=frame" -ac 2 -c:a libmp3lame -b:a 320k -metadata title="Audit $n" F$(printf %02d $n).mp3; }
export -f one; seq 1 30 | xargs -P 4 -I{} bash -c 'one {}'; ls -l | awk '{print $5}' | sort | uniq -c
