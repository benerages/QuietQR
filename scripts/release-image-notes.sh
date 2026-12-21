#!/usr/bin/env bash
# Liest Release-Notes von stdin und gibt sie mit aktuellem Abschnitt «Container Image (GHCR)» aus.
# Ein vorhandener Abschnitt (Überschrift und Aufzählung darunter) wird ersetzt, damit der Digest nach
# einem erneuten Lauf stimmt; übriger Text bleibt erhalten.
#
# Aufruf: scripts/release-image-notes.sh X.Y.Z sha256:<digest> < alt.md > neu.md
set -Eeuo pipefail

version=${1:?usage: release-image-notes.sh X.Y.Z sha256:<digest>}
digest=${2:?usage: release-image-notes.sh X.Y.Z sha256:<digest>}
if [[ ! $digest =~ ^sha256:[0-9a-f]{64}$ ]]; then
  echo "release-image-notes: invalid digest: $digest" >&2
  exit 1
fi
image=ghcr.io/benerages/quietqr
heading='### Container Image (GHCR)'

# $(…) entfernt Leerzeilen am Ende; CRLF stammt aus der Web-Oberfläche von GitHub.
body=$(tr -d '\r' | awk -v heading="$heading" '
  $0 == heading { skip = 1; next }
  skip && (/^- / || /^[[:space:]]*$/) { next }
  { skip = 0; print }')

printf '%s\n\n' "$body"
cat <<EOF
$heading
- \`docker pull $image:latest\`
- \`docker pull $image:$version\`
- Verified digest: \`$image:$version@$digest\`
- Verify attestation: \`gh attestation verify oci://$image@$digest --owner benerages\`
EOF
