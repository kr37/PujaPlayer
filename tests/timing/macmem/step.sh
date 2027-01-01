#!/bin/bash
# step.sh <name> start|end : a line with the time, for table.py
echo "{\"t\": $(python3 -c 'import time;print(round(time.time(),2))'), \"step\": \"$1\", \"at\": \"$2\"}" >> /tmp/pp-stab/results/steps.jsonl
