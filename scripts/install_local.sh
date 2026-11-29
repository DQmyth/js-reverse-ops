#!/usr/bin/env bash
# Install this skill into CODEX_HOME (defaults to ~/.codex) for local use.

# `--help` on the line: the usage on stdout, exit 0, and nothing else runs — as every script
# of this collection answers (scripts/lib/usage.js for the JavaScript ones)
case "${1:-}" in
  --help|-h) echo "Usage: bash scripts/install_local.sh [destination-dir]   (default: \$CODEX_HOME/skills/js-reverse-ops, or ~/.codex/skills/js-reverse-ops)"; exit 0 ;;
esac

set -euo pipefail

repo_root="$(cd "$(dirname "$0")/.." && pwd)"
codex_home="${CODEX_HOME:-$HOME/.codex}"
dest="${1:-$codex_home/skills/js-reverse-ops}"

mkdir -p "$(dirname "$dest")"

if command -v rsync >/dev/null 2>&1; then
  rsync -a \
    --exclude '.git' \
    --exclude 'tmp' \
    --exclude 'runs' \
    --exclude 'node_modules' \
    "$repo_root"/ "$dest"/
else
  mkdir -p "$dest"
  (
    cd "$repo_root"
    find . \
      -path './.git' -prune -o \
      -path './tmp' -prune -o \
      -path './runs' -prune -o \
      -path './node_modules' -prune -o \
      -path "./${dest#$repo_root/}" -prune -o \
      -type d -exec mkdir -p "$dest/{}" \; -o \
      -type f -exec cp "{}" "$dest/{}" \;
  )
fi

echo "Installed js-reverse-ops to $dest"
echo "Run: node $dest/scripts/run_public_benchmarks.js"
