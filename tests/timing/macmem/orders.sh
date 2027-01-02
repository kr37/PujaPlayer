#!/bin/bash
# The order server started afresh (else an order can go to a page that has just quit).
cd /tmp/pp-stab; P=$(lsof -tiTCP:8899 -sTCP:LISTEN); [ -n "$P" ] && kill $P; sleep 0.5
nohup python3 scripts/orders.py >/dev/null 2>&1 &
sleep 0.7
