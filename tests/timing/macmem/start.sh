#!/bin/bash
# start.sh <new|old>: that build of the audit app on folders of its own (home-<new|old>), the page's helpers put in, the sampler started.
cd /tmp/pp-stab; mkdir -p home-$1/Music home-$1/Downloads; rm -f run/eval.js
scripts/orders.sh
open -g -n --env HOME=/tmp/pp-stab/home-$1 --env P37_AUDIT_NO_UPDATES=1 --env P37_AUDIT_PICK=/tmp/pp-stab/run/pick --env P37_AUDIT_EVAL=/tmp/pp-stab/run/eval.js "apps/$1/PujaPlayer Audit.app"
sleep 3; pgrep -f "stab/apps/$1/PujaPlayer Audit.app" | tee run/pid
(nohup python3 scripts/sampler.py $(cat run/pid) results/mem.jsonl >/dev/null 2>&1 &)
T=50 scripts/run.sh "$(cat scripts/prep.js)
Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>'visible'}); Object.defineProperty(document,'hidden',{configurable:true,get:()=>false});
for(let i=0;i<80 && !(root && root.library && root.library.length);i++) await new Promise(r=>setTimeout(r,500));
window.__w1=(root.library.find(t=>t.duration>15000 && t.id!==(root.library.find(x=>/M1/.test(x.filename||''))||{}).id)||{}).id; window.__m1=(root.library.find(t=>/M1/.test(t.filename||''))||{}).id;
return [document.querySelector('meta[name=app-version]').content, root.library.length, sharedStatus.state, location.href]"
