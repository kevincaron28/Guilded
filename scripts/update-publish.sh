#!/usr/bin/env bash
# old|new: puts that code on the channel game-rehearsal, which only this rehearsal's own test build reads.
set -euo pipefail
cd "$REHEARSAL_ROOT/$1/mobile"
npx --yes eas-cli@27.11.0 update --channel game-rehearsal --environment production --platform android --non-interactive --input-dir dist --skip-bundler --message "rehearsal $1 $(git rev-parse --short HEAD)" 2>&1 | grep -v "^$" | tail -12
