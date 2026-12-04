#!/usr/bin/env bash
# Keeps the newest companion installers in the bot server's downloads folder and removes the older ones.
#
#   prune-downloads.sh [DIR] [KEEP]     defaults: /var/lib/guilded/downloads 3
#
# Kept: the KEEP newest versioned installers (Guilded.Companion.Setup.X.Y.Z.exe) and the KEEP newest
# rollback copies (Guilded.Companion.Setup.exe.prev-X.Y.Z), newest by version number, not by date.
# Never touched: the fixed-name Guilded.Companion.Setup.exe (the self-update download) and any other file.
# Old versions stay on their GitHub releases, and the website Worker redirects there when a file is missing.
#
# Run by guilded-prune-downloads.path whenever the folder changes (deploy/update.sh installs it), so every
# release upload prunes by itself.
set -euo pipefail

DIR="${1:-/var/lib/guilded/downloads}"
KEEP="${2:-3}"
case "$KEEP" in
  '' | *[!0-9]*) echo "KEEP must be a whole number, got: $KEEP" >&2; exit 2 ;;
esac
if [ "$KEEP" -lt 1 ]; then echo "KEEP must be at least 1" >&2; exit 2; fi
if [ ! -d "$DIR" ]; then echo "No downloads folder at $DIR: nothing to prune."; exit 0; fi

# $1: an extended regular expression for the whole file name.
prune() {
  local pattern="$1" name count=0
  local -a files=()
  while IFS= read -r name; do files+=("$name"); done < <(
    find "$DIR" -maxdepth 1 -type f -printf '%f\n' | grep -E "^${pattern}\$" | sort -V || true
  )
  local total=${#files[@]}
  if [ "$total" -le "$KEEP" ]; then return 0; fi
  for name in "${files[@]:0:total-KEEP}"; do
    if rm -f -- "$DIR/$name"; then
      echo "Removed $DIR/$name"
      count=$((count + 1))
    fi
  done
  echo "Kept the $KEEP newest of $total; removed $count."
}

prune 'Guilded\.Companion\.Setup\.[0-9]+\.[0-9]+\.[0-9]+\.exe'
prune 'Guilded\.Companion\.Setup\.exe\.prev-[0-9]+\.[0-9]+\.[0-9]+'
