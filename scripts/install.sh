#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

for tool in node cargo; do
  if ! command -v "$tool" >/dev/null; then
    echo "Install Node.js 24 and stable Rust with Cargo first. Missing $tool." >&2
    exit 1
  fi
done

if command -v pnpm >/dev/null; then
  runner=(pnpm)
else
  runner=(npx --yes "$(node -p "require('./package.json').packageManager")")
fi

"${runner[@]}" install --frozen-lockfile
"${runner[@]}" build:mcp
if [[ "${1:-}" != --no-launch ]]; then
  exec "${runner[@]}" playground
fi
