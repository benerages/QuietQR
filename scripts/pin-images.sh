#!/usr/bin/env bash
# Ersetzt in einem Dockerfile jede FROM-Zeile «image:tag@sha256:…» durch den
# aktuellen Digest des Tags (normalerweise erledigt das Renovate).
#
# Aufruf (auf dem Docker-Host, Debian 13):
#   ./scripts/pin-images.sh            # bearbeitet ./Dockerfile
#   ./scripts/pin-images.sh pfad/zum/Dockerfile
#
# Voraussetzung: docker mit buildx-Plugin (Paket docker-buildx-plugin bzw.
# docker-buildx). Der Digest ist der des Multi-Arch-Index, passt also für
# amd64 und arm64.

set -euo pipefail

dockerfile="${1:-Dockerfile}"

if [[ ! -f "$dockerfile" ]]; then
  echo "Datei nicht gefunden: $dockerfile" >&2
  exit 1
fi

if ! docker buildx version >/dev/null 2>&1; then
  echo "docker buildx fehlt (apt install docker-buildx-plugin bzw. docker-buildx)." >&2
  exit 1
fi

tmp="$(mktemp)"
trap 'rm -f "$tmp"' EXIT
cp "$dockerfile" "$tmp"

# Alle Image-Referenzen aus FROM-Zeilen: erstes Feld, das keine Option
# («--platform=…») ist; «AS name» wird ignoriert.
mapfile -t refs < <(awk 'toupper($1) == "FROM" { for (i = 2; i <= NF; i++) if ($i !~ /^--/) { print $i; break } }' "$dockerfile")

for ref in "${refs[@]}"; do
  image="${ref%@*}"            # Tag-Anteil ohne Digest
  if [[ "$image" != *:* ]]; then
    echo "Übersprungen (kein Tag): $ref" >&2
    continue
  fi

  digest="$(docker buildx imagetools inspect "$image" | awk '/^Digest:/ { print $2; exit }')"
  if [[ ! "$digest" =~ ^sha256:[0-9a-f]{64}$ ]]; then
    echo "Kein gültiger Digest für $image erhalten." >&2
    exit 1
  fi

  # Exakte Zeichenkettenersetzung ohne Regex-Sonderzeichen-Probleme.
  REF="$ref" NEW="${image}@${digest}" perl -pi -e 's/\Q$ENV{REF}\E/$ENV{NEW}/g' "$tmp"
  echo "Gepinnt: ${image} -> ${digest}"
done

mv "$tmp" "$dockerfile"
trap - EXIT
echo "Fertig. Änderungen prüfen mit: git diff -- $dockerfile"
