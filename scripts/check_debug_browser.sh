#!/usr/bin/env bash
# Check that the debug browser is up on PORT (tcp listener + CDP /json/version); prints debug_browser_up / _down / _partial and exits non-zero when unusable. Pairs with start_debug_browser.sh.

# `--help` on the line: the usage on stdout, exit 0, and nothing else runs — as every script
# of this collection answers (scripts/lib/usage.js for the JavaScript ones)
case "${1:-}" in
  --help|-h) echo "Usage: bash scripts/check_debug_browser.sh   (takes no options; PORT from the environment, 9222 by default) — prints debug_browser_up / _down / _partial"; exit 0 ;;
esac

set -euo pipefail

PORT="${PORT:-9222}"

listener="$(lsof -nP -iTCP:"$PORT" -sTCP:LISTEN 2>/dev/null || true)"
if [[ -z "$listener" ]]; then
  echo "debug_browser_down port=${PORT}"
  exit 1
fi

python3 - "$PORT" <<'PY'
import json
import sys
import urllib.request

port = sys.argv[1]
url = f"http://127.0.0.1:{port}/json/version"
try:
    with urllib.request.urlopen(url, timeout=1.5) as resp:
        data = json.load(resp)
except Exception as exc:
    print(f"debug_browser_partial port={port} error={exc}")
    raise SystemExit(1)

product = data.get("Browser", "unknown")
websocket_url = data.get("webSocketDebuggerUrl", "")
print(f"debug_browser_up port={port} browser={product} websocket={websocket_url}")
PY
