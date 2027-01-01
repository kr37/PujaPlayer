#!/bin/bash
# ways.sh <new|old> <way…>: each of resend.py's ways in an app started afresh, then five minutes of rest.
cd /tmp/pp-stab; APP=$1; shift
for w in "$@"; do scripts/stop.sh || exit 1; sleep 2; scripts/start.sh $APP | tail -1 | cut -c1-120; echo; sleep 25; python3 -u scripts/resend.py $w; sleep 300; done; echo ALL DONE
