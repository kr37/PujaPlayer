#!/bin/bash
# After ways.sh: plain bytes from a fresh page; then the built change, shared for real and the 30 files; then 2.17.025 and the 30 files.
cd /tmp/pp-stab; W=~/Library/WebKit/com.pujaplayer.audit
fresh(){ scripts/stop.sh || exit 1; sleep 2; [ -d $W ] && mv $W run/webkit-$(date +%s); scripts/start.sh $1 | tail -1; echo; python3 -u scripts/driver.py first set; }
while ! grep -q "ALL DONE" results/ways1.txt; do sleep 2; done
scripts/stop.sh; sleep 2; scripts/start.sh new | tail -1; echo; sleep 25; python3 -u scripts/resend.py 026; sleep 55
fresh fix; python3 -u scripts/driver.py b c ids; LIB=auditfix python3 -u scripts/driver.py i; sleep 236; python3 scripts/check-server.py home-fix auditfix; python3 -u scripts/driver.py m; python3 scripts/check-server.py home-fix auditfix; sleep 226; echo "FIX DONE"
fresh old; LIB=auditold python3 -u scripts/driver.py i m; python3 scripts/check-server.py home-old auditold; sleep 226; echo "OLD DONE"
