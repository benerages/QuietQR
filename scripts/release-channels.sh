#!/usr/bin/env bash
# Entscheidet, welche beweglichen Image-Tags ein Release setzen darf (GitHub-Output-Format):
#   latest=true  wenn vX.Y.Z die höchste veröffentlichte Version ist,
#   minor=true   wenn vX.Y.Z die höchste Version der Reihe X.Y ist.
# So stellt ein erneuter Lauf für ein altes Release (oder ein Backport) «latest» nicht zurück.
# Alles ausser vX.Y.Z (z. B. v1.0.0-rc.1) wird abgelehnt: Der Pin in compose.yaml kennt nur x.y.z.
#
# Aufruf: scripts/release-channels.sh vX.Y.Z   (Checkout mit allen Tags)
set -Eeuo pipefail

tag=${1:?usage: release-channels.sh vX.Y.Z}
if [[ ! $tag =~ ^v([0-9]+\.[0-9]+)\.[0-9]+$ ]]; then
  echo "release-channels: $tag is not a release tag (vX.Y.Z)" >&2
  exit 1
fi
minor=${BASH_REMATCH[1]}

versions=$(git tag -l 'v*' | grep -E '^v[0-9]+\.[0-9]+\.[0-9]+$' | sort -V || true)
if ! grep -qxF "$tag" <<<"$versions"; then
  echo "release-channels: tag $tag is missing in this checkout" >&2
  exit 1
fi

is_newest() { [[ $(tail -n 1) == "$tag" ]] && echo true || echo false; }

echo "latest=$(is_newest <<<"$versions")"
echo "minor=$(grep -E "^v${minor//./\\.}\." <<<"$versions" | is_newest)"
