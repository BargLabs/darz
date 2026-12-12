#!/usr/bin/env bash
#
# WHAT THIS CHECKS, exactly: `pnpm run typecheck`, the fast step of CI (.github/workflows/ci.yml).
# This repository has no lint script; the tests and the build run in CI, not here.
# A package.json without a typecheck script FAILS: a check with nothing to run is not a pass.
#
# Exit codes: 0 passed; 1 failed; 99 could not enter the repository root.
set -uo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)" || exit 99
cd "$ROOT" || exit 99
node -e "process.exit(require('./package.json').scripts?.typecheck ? 0 : 1)" \
  || { echo "preflight_fast: package.json has no 'typecheck' script; refusing to pass with nothing run" >&2; exit 1; }
pnpm run typecheck
