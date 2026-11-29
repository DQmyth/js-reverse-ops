#!/usr/bin/env bash
# Start the local JSReverser-MCP server against the debug browser at BROWSER_URL, logging to LOG_FILE.

# `--help` on the line: the usage on stdout, exit 0, and nothing else runs — as every script
# of this collection answers (scripts/lib/usage.js for the JavaScript ones)
case "${1:-}" in
  --help|-h) echo "Usage: bash scripts/start_local_js_reverse_mcp.sh   (takes no options; BROWSER_URL and LOG_FILE from the environment)"; exit 0 ;;
esac

set -euo pipefail

BROWSER_URL="${BROWSER_URL:-http://127.0.0.1:9222}"
LOG_FILE="${LOG_FILE:-/tmp/js-reverse-mcp-local.log}"

exec node vendor/JSReverser-MCP/build/src/index.js \
  --browserUrl "$BROWSER_URL" \
  --logFile "$LOG_FILE"
