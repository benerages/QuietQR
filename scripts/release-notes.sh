#!/usr/bin/env bash
# Schreibt den Anfang der Release-Notes für einen Tag (Markdown, englisch) nach stdout.
# Hat der annotierte Tag eine Nachricht mit Text nach der ersten Zeile (TAG_MESSAGE oder
# aus git), wird dieser Text übernommen; sonst die Commit-Betreffe seit dem vorherigen Tag
# ohne Merge-, Release- und Pin-Commits. ci.yml hängt danach den GHCR-Abschnitt an.
#
# Aufruf: scripts/release-notes.sh vX.Y.Z   (REPO=owner/name für den Changelog-Link)
set -Eeuo pipefail

tag=${1:?usage: release-notes.sh vX.Y.Z}
repo=${REPO:-benerages/QuietQR}

message=${TAG_MESSAGE-$(git tag -l --format='%(contents)' "$tag")}
# Alles nach der ersten Leerzeile ist der Text der Notes.
body=$(awk 'found { print } /^$/ && !found { found = 1 }' <<<"$message" | sed -e '/./,$!d')

prev=$(git describe --tags --abbrev=0 --match 'v[0-9]*.[0-9]*.[0-9]*' "$tag^" 2>/dev/null || true)
range=${prev:+$prev..}$tag

echo "## What's Changed"
echo
if [[ -n ${body//[[:space:]]/} ]]; then
  printf '%s\n' "$body"
else
  git log --no-merges --reverse --format='%s' "$range" |
    grep -Ev '^(Release [0-9]+\.[0-9]+\.[0-9]+|Pin compose\.yaml to verified .*)$' |
    sed 's/^/- /' || echo "- Rebuilt with the current base image packages."
fi
if [[ -n $prev ]]; then
  echo
  echo "**Full Changelog**: https://github.com/$repo/compare/$prev...$tag"
fi
