#!/bin/bash
# Quits the audit app this folder started (run/pid), and waits for it to be gone.
A=$(cat /tmp/pp-stab/run/pid); ps -o args= -p $A | grep -q "pp-stab/apps" || exit 0
kill $A; for i in $(seq 1 15); do kill -0 $A 2>/dev/null || exit 0; sleep 1; done; echo "still there: $A"; exit 1
