#!/usr/bin/env bash
# Entscheidet, ob main ein automatisches Patch-Release bekommt, und erstellt es
# gegebenenfalls (.github/workflows/patch-release.yml).
#
# Ein Patch-Release entsteht, wenn alle Checks auf dem Kopf-Commit von main grün sind und
#   a) seit dem letzten Tag Renovate-Updates auf main liegen, oder
#   b) das veröffentlichte Image Schwachstellen ab SEVERITY hat, für die es eine Korrektur
#      gibt (ein Neubau holt sie über «apk upgrade», auch ohne Commit).
# Änderungen von Personen (Funktionen, Korrekturen) wählen ihre Version selbst: Liegen
# solche seit dem letzten Tag vor, wird nichts veröffentlicht. Commits, die das Image nicht
# berühren (Doku *.md, Tests, Workflows, renovate.json, Release-Skripte), sowie die Release- und
# Pin-Commits zählen nicht.
#
# Ablauf: package.json/package-lock.json per API-Commit auf main hochzählen («Release x.y.z»),
# annotierten Tag mit den Release-Notes setzen, ci.yml auf dem Tag starten (ein mit
# GITHUB_TOKEN erstellter Tag löst keinen Workflow aus). Keine Git-Zugangsdaten im Runner.
#
# Benötigt: Checkout von main mit voller Historie und Tags, Node/npm, jq, gh,
# GH_TOKEN (contents:write, actions:write, checks:read, statuses:read), REPO=owner/name,
# IMAGE (ohne Tag), GRYPE (Pfad zum Grype-Binary). DRY_RUN=1 zeigt nur die Entscheidung.
set -Eeuo pipefail
trap 'echo "patch-release: failed at line $LINENO" >&2' ERR

: "${REPO:?REPO=owner/name is required}"
: "${IMAGE:?IMAGE is required}"
: "${GRYPE:?GRYPE is required}"
# Check-Run dieses Workflows selbst (läuft noch).
self_check=${SELF_CHECK:-Tag a patch release}
severity=${SEVERITY:-high}

note() {
  echo "$*"
  if [[ -n ${GITHUB_STEP_SUMMARY:-} ]]; then
    echo "$*" >>"$GITHUB_STEP_SUMMARY"
  fi
}

# Ändert der Commit nur Dateien, die auf das Muster passen?
only_files() {
  local commit=$1 pattern=$2 files
  # Zuerst vollständig einlesen: «git … | grep -q» bricht git bei langen Listen per SIGPIPE ab,
  # und mit pipefail und «!» würde daraus fälschlich «ja».
  files=$(git diff-tree --no-commit-id --name-only -r "$commit") || return 1
  [[ -z $files ]] || ! grep -qvE "$pattern" <<<"$files"
}

sha=$(git rev-parse HEAD)
if ! last=$(git describe --tags --abbrev=0 --match 'v[0-9]*.[0-9]*.[0-9]*' HEAD 2>/dev/null); then
  note "No release tag yet; the first release is tagged by hand."
  exit 0
fi
if [[ ! $last =~ ^v([0-9]+)\.([0-9]+)\.([0-9]+)$ ]]; then
  note "Last tag $last is not vX.Y.Z; nothing done."
  exit 0
fi
version=${last#v}
next_version="${BASH_REMATCH[1]}.${BASH_REMATCH[2]}.$((BASH_REMATCH[3] + 1))"
next="v$next_version"

# Ein Tag ohne Release heisst: Die Veröffentlichung ist gescheitert. Das braucht eine Person.
if ! gh release view "$last" --repo "$REPO" >/dev/null 2>&1; then
  note "$last has no GitHub release (its CI run probably failed). Fix it or release by hand first."
  exit 1
fi
pkg_version=$(jq -r .version package.json)
if [[ $pkg_version != "$version" ]]; then
  note "package.json is at $pkg_version but the last tag is $last; release by hand."
  exit 0
fi

# Commits seit dem letzten Tag einordnen.
not_in_image='(\.md$|^(\.github|tests|e2e)/|^renovate\.json$|^scripts/(patch-release|release-[a-z-]+)\.sh$)'
updates=()
docs=()
manual=()
while IFS=$'\t' read -r commit author subject; do
  [[ -z $commit ]] && continue
  if [[ $subject =~ ^Release\ [0-9]+\.[0-9]+\.[0-9]+$ ]] && only_files "$commit" '^package(-lock)?\.json$'; then
    continue
  fi
  if [[ $subject =~ ^Pin\ compose\.yaml\ to\ verified\  ]] && only_files "$commit" '^compose\.yaml$'; then
    continue
  fi
  if [[ $author == 'renovate[bot]' ]]; then
    updates+=("$subject")
  elif only_files "$commit" "$not_in_image"; then
    docs+=("$subject")
  else
    manual+=("$subject")
  fi
done < <(git log --no-merges --reverse --format='%H%x09%an%x09%s' "$last..HEAD")

# Schwachstellen mit Korrektur im veröffentlichten Image (beide Plattformen).
vulns=""
for platform in linux/amd64 linux/arm64; do
  vulns+=$("$GRYPE" "registry:$IMAGE:$version" --platform "$platform" --only-fixed -q -o json |
    jq -r --arg sev "$severity" '
      def rank: {"negligible":0,"low":1,"medium":2,"high":3,"critical":4}[ascii_downcase] // 0;
      .matches[]
      | select((.vulnerability.severity | rank) >= ($sev | rank))
      | "\(.vulnerability.id) (\(.vulnerability.severity)) in \(.artifact.name) \(.artifact.version), fixed in \(.vulnerability.fix.versions | join(", "))"')
  vulns+=$'\n'
done
vulns=$(sort -u <<<"$vulns" | sed '/^$/d')

if [[ ${#manual[@]} -gt 0 ]]; then
  if [[ -n $vulns ]]; then
    # Sicherheitskorrekturen warten auf ein Release von Hand: Lauf fehlschlagen lassen,
    # damit GitHub benachrichtigt.
    note "The published image $IMAGE:$version has fixable vulnerabilities, but main has unreleased changes by a person; release by hand:"
    note "$(sed 's/^/  /' <<<"$vulns")"
    exit 1
  fi
  note "Unreleased changes by a person since $last; release by hand:"
  note "$(printf '  %s\n' "${manual[@]}")"
  exit 0
fi
if [[ ${#updates[@]} -eq 0 && -z $vulns ]]; then
  note "No dependency updates since $last and no fixable vulnerabilities (>= $severity) in $IMAGE:$version; no release."
  exit 0
fi

# Jeder Check-Run auf dem Kopf-Commit muss ohne Fehler beendet sein, und es muss
# ausser diesem Workflow mindestens einen geben. filter=latest: je Name nur der jüngste Lauf.
runs=$(gh api --paginate "repos/$REPO/commits/$sha/check-runs?filter=latest&per_page=100" \
  -q '.check_runs[] | [.name, .status, (.conclusion // "")] | @tsv')
ok=0
bad=""
while IFS=$'\t' read -r name status conclusion; do
  [[ -z $name || $name == "$self_check" ]] && continue
  if [[ $status != completed ]]; then
    bad+="  $name: $status"$'\n'
  elif [[ $conclusion =~ ^(success|skipped|neutral)$ ]]; then
    ok=$((ok + 1))
  else
    bad+="  $name: $conclusion"$'\n'
  fi
done <<<"$runs"
statuses=$(gh api "repos/$REPO/commits/$sha/status" -q '"\(.total_count) \(.state)"')
if [[ ${statuses%% *} -gt 0 && ${statuses#* } != success ]]; then
  bad+="  commit status: ${statuses#* }"$'\n'
fi
if [[ -n $bad || $ok -eq 0 ]]; then
  note "Checks on ${sha:0:7} are not all green; no release."
  [[ -n $bad ]] && note "$bad"
  [[ $ok -eq 0 ]] && note "  no finished checks found"
  if [[ -n $vulns ]]; then
    note "The published image has fixable vulnerabilities:"
    note "$(sed 's/^/  /' <<<"$vulns")"
    exit 1
  fi
  exit 0
fi

# Release-Notes (Tag-Nachricht; ci.yml übernimmt sie ins GitHub Release).
body="Automatic patch release."$'\n'
if [[ -n $vulns ]]; then
  body+=$'\n'"### Security fixes in the base image"$'\n\n'
  body+="Rebuilt with the current Alpine packages. Fixes these vulnerabilities found in $version:"$'\n\n'
  body+=$(sed 's/^/- /' <<<"$vulns")$'\n'
fi
if [[ ${#updates[@]} -gt 0 ]]; then
  body+=$'\n'"### Dependency updates"$'\n\n'
  body+=$(printf -- '- %s\n' "${updates[@]}")$'\n'
fi
if [[ ${#docs[@]} -gt 0 ]]; then
  body+=$'\n'"### Documentation, tests, and CI"$'\n\n'
  body+=$(printf -- '- %s\n' "${docs[@]}")$'\n'
fi

note "Releasing $next_version: ${#updates[@]} update(s) since $last, $ok check(s) green on ${sha:0:7}."
note "$body"
if [[ ${DRY_RUN:-0} == 1 ]]; then
  note "DRY_RUN=1: not tagged."
  exit 0
fi

# Version hochzählen und als Commit über die API auf main legen. force=false: Ist main
# inzwischen weitergelaufen, schlägt das fehl, statt etwas zu überschreiben.
npm version "$next_version" --no-git-tag-version --ignore-scripts >/dev/null
tree=$(jq -n --arg base "$(git rev-parse 'HEAD^{tree}')" --rawfile pkg package.json --rawfile lock package-lock.json \
  '{base_tree: $base, tree: [
     {path: "package.json", mode: "100644", type: "blob", content: $pkg},
     {path: "package-lock.json", mode: "100644", type: "blob", content: $lock}]}' |
  gh api "repos/$REPO/git/trees" --input - -q .sha)
commit=$(jq -n --arg tree "$tree" --arg parent "$sha" --arg msg "Release $next_version" \
  '{message: $msg, tree: $tree, parents: [$parent]}' |
  gh api "repos/$REPO/git/commits" --input - -q .sha)
jq -n --arg sha "$commit" '{sha: $sha, force: false}' |
  gh api -X PATCH "repos/$REPO/git/refs/heads/main" --input - >/dev/null

# Annotierter Tag; der Text nach der ersten Zeile wird zu den Release-Notes.
tag_sha=$(jq -n --arg tag "$next" --arg msg "QuietQR $next_version"$'\n\n'"$body" --arg obj "$commit" \
  '{tag: $tag, message: $msg, object: $obj, type: "commit"}' |
  gh api "repos/$REPO/git/tags" --input - -q .sha)
gh api "repos/$REPO/git/refs" -f ref="refs/tags/$next" -f sha="$tag_sha" >/dev/null
gh workflow run ci.yml --repo "$REPO" --ref "$next"
note "Tagged $next on ${commit:0:7} and started the CI release run."
