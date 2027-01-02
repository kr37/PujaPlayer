#!/bin/bash
# One script run in the page's scope, its answer printed: run.sh 'return 1+1'
curl -s -m ${T:-100} -X POST --data-binary "$1" http://127.0.0.1:8899/run
