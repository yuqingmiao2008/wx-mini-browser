#!/data/data/com.termux/files/usr/bin/bash
set -e
cd "$(dirname "$0")/.."
if [ -f server.pid ] && kill -0 "$(cat server.pid)" 2>/dev/null; then
  kill "$(cat server.pid)" 2>/dev/null || true
  sleep 0.4
fi
nohup node server/index.js >> server.log 2>&1 &
echo $! > server.pid
sleep 1
curl -s "http://127.0.0.1:${PORT:-8088}/api/health" || echo "health failed"