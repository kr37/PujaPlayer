#!/bin/bash
# page.sh <commit, or work for the file as it is> <app folder name>: the app built with the page of that commit, hook.js put in, kept in apps/<name>
cd /tmp/pp-stab; export PATH="/opt/homebrew/opt/rustup/bin:$PATH" CARGO_TARGET_DIR=/tmp/pp-stab/target
if [ "$1" = work ]; then cp page/37-player.html run/page.html; else git -C page show "$1:37-player.html" > run/page.html; fi
python3 - <<'P'
s=open('/tmp/pp-stab/run/page.html',encoding='utf-8').read(); h=open('/tmp/pp-stab/scripts/hook.js').read(); m='(async function init(){'
assert s.count(m)==1; open('/tmp/pp-stab/shell/desktop/dist/index.html','w',encoding='utf-8').write(s.replace(m,h+m))
P
touch shell/desktop/src-tauri/src/lib.rs shell/desktop/src-tauri/build.rs
cd shell/desktop && npx tauri build --bundles app --config /tmp/pp-stab/audit.conf.json || exit 1
mkdir -p "/tmp/pp-stab/apps/$2"; rm -rf "/tmp/pp-stab/apps/$2/PujaPlayer Audit.app"; cp -Rp "$CARGO_TARGET_DIR/release/bundle/macos/PujaPlayer Audit.app" "/tmp/pp-stab/apps/$2/"; echo "BUILT $2"
