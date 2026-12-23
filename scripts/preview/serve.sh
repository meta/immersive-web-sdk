#!/usr/bin/env bash
# Copyright (c) Meta Platforms, Inc. and affiliates.
#
# This source code is licensed under the MIT license found in the
# LICENSE file in the root directory of this source tree.
#
# serve.sh start|stop|status|restart: serves the directory this script is in (the IWSDK preview sets, ~/iwsdk-preview)
# over plain HTTP on $IWSDK_PREVIEW_PORT (default 8765), detached, log in serve.log, pid in serve.pid.
set -euo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PORT="${IWSDK_PREVIEW_PORT:-8765}"
PID_FILE="$DIR/serve.pid"
LOG="$DIR/serve.log"
running() { [ -f "$PID_FILE" ] && kill -0 "$(cat "$PID_FILE")" 2>/dev/null; }
case "${1:-status}" in
  start)
    if running; then echo "already serving $DIR on :$PORT (pid $(cat "$PID_FILE"))"; exit 0; fi
    nohup python3 -m http.server "$PORT" --bind :: --directory "$DIR" >>"$LOG" 2>&1 </dev/null &
    echo $! >"$PID_FILE"
    sleep 1
    if running; then echo "serving $DIR on http://$(hostname -f):$PORT/ (pid $(cat "$PID_FILE"))"; else echo "failed to start; see $LOG"; exit 1; fi
    ;;
  stop)
    if running; then kill "$(cat "$PID_FILE")"; echo "stopped pid $(cat "$PID_FILE")"; else echo "not running"; fi
    rm -f "$PID_FILE"
    ;;
  restart) "$0" stop; "$0" start ;;
  status)
    if running; then echo "serving on http://$(hostname -f):$PORT/ (pid $(cat "$PID_FILE"))"; else echo "not running"; exit 1; fi
    ;;
  *) echo "usage: $0 start|stop|status|restart"; exit 2 ;;
esac
