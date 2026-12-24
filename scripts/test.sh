#!/usr/bin/env bash
# Runs AppleGeese Blood tests inside the staged workspace.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

if [ "$#" -gt 0 ]; then
    exec "${ROOT}/scripts/stage.sh" blood --db db test "$@"
else
    exec "${ROOT}/scripts/stage.sh" blood --db db test applegeese
fi
