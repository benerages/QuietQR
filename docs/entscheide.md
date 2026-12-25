# Entscheide und Begründungen – QuietQR

Nachschlagewerk zu `CLAUDE.md`: warum etwas so ist und wovon bewusst abgewichen wurde. Den Verlauf der Phasen zeigt die Git-Historie.

## Inhalt und QR-Kern

- Nayuki-Datei unverändert bis auf `// @ts-nocheck`-Kopfzeile und `export { qrcodegen };` am Ende.
- vCard 3.0; SMS als `sms:<nr>?body=` (RFC 5724); WLAN: WPA2 und Mischbetrieb → `T:WPA`, nur WPA3 → `T:SAE`;
  `H:true` nur bei verstecktem Netz; keine ECI-Segmente.

## Logo

- Logo: Module unter dem Logo werden **ausgespart** (nicht überdeckt); Aussparung zentriert, ungerade Modulzahl,
  nur im Bereich [9, size−9) (nie Positionsmarker/Format/Timing). Grösse begrenzt durch **Budget**: je Block höchstens
  50 % der korrigierbaren Codewörter (`LOGO_DAMAGE_BUDGET`, Worst Case). Die Faustregel «20–25 % Fläche» sprengt bei
  manchen Versionen (13, 15, 18) die Kapazität → effektiv meist 4–13 %. Code wächst bei Bedarf (Mindestversion; bis
  +2 Versionen, wenn das Logo dadurch ≥ 25 % grösser wird). Mit Logo immer ECC H.
- Logo-Normalisierung auf max. 1024 px (längste Seite), Ausgabe immer neues PNG als data:-URL; CSP `img-src 'self' data:`.
- Logo-Hintergrund: «keiner» / «weisse Fläche» / «weisse Fläche mit Rand» (gerundet, mehr Abstand) – fest weiss.

## Rücklesetest und CSP

- zxing-wasm: `.wasm` wird selbst per `fetch` mit SRI (`__ZXING_WASM_SRI__` aus vite.config) geladen und als
  `wasmBinary` übergeben; das Vite-Plugin `zxingWithoutCdn` entfernt die jsDelivr-Adresse aus dem Bundle (Build bricht
  ab, wenn sich der Code ändert → bei Updates prüfen). verify-dist prüft: keine CDN-Adressen, .wasm per SRI verankert.
- CSP Phase 4: `script-src 'self' 'wasm-unsafe-eval'`, `connect-src 'self'` (nur die .wasm).
- Rücklesetest: tryInvert aus (invertierte Codes gelten als unlesbar), Vergleich der Rohbytes mit UTF-8 des Inhalts.
  Automatisch nach jeder Änderung (5 px/Modul); PNG-Export prüft die exportierte Grafik (ab 2048 px auf höchstens
  1024 px verkleinert, sonst friert der Hauptthread ein). Bei Fehlschlag deutliche Warnung + Vorschläge, und der
  Export ist **gesperrt**, bis der Test besteht. Lädt das Prüfmodul nicht (z. B. fremde CSP), nur Warnung, Export
  bleibt möglich (beides Entscheid Nutzer). Fehler *während* der Prüfung (Rastern, Dekodieren) → Status `error`,
  Export gesperrt. `isExportAllowed` liegt in `src/verify/readback.ts`.
- zxing-wasm-JS bleibt im Hauptbundle (kein dynamischer Import): Ein nachgeladener Chunk liesse sich ohne Inline-Importmap
  nicht per SRI absichern; Ersparnis nur ~25 KB.

## Export

- PNG: ganzzahlige Pixel pro Modul (scharfe Kanten), Ziel 512/1024/2048/4096 px. SVG/PDF: Druckgrösse wählbar aus
  fester Liste 20–300 mm (Standard 50 mm, `src/export/print-size.ts`); Hinweis bei Modulen < 0.4 mm.
  PDF ohne Info-Dictionary/Metadaten, Logo als RGB + SMask. Dateinamen `quietqr-<typ>-<px>px.png` bzw. `quietqr-<typ>-<mm>mm.svg|pdf` (Positivliste).

## Oberfläche

- **Oberfläche:** Englisch (`en`) als Hauptsprache, Deutsch (`de`, Schweizer Schreibweise) als Sekundärsprache;
  Bento-Design in Pixsheaf-Farbwelt mit In-Memory-Umschalter für Sprache (`EN`/`DE`) und Darstellung (`Light`/`Dark`).
- **0.3.6:** `setValue`/`touch` im Store tragen den Inhaltstyp des Formulars (sonst markierte ein verspätetes «blur» beim
  Typwechsel SMS↔Telefon das gleichnamige Feld `number` des neuen Typs). Regressionstest im E2E. 13 E2E.
- **0.3.7:** Fehlerkorrektur als «Mindest-Fehlerkorrektur» mit Hilfetext; die kostenlose Anhebung (qrcodegen `boostEcl`)
  erscheint nur noch in der Infozeile («… Q (gewählt: M)»), nicht mehr als eigener Hinweis (Entscheid Nutzer). 14 E2E.
- **0.3.9:** Kein natives `maxlength` mehr (kürzte eingefügten Text still; der Encoder
  meldet `error.tooLong`), «(0)» auch nach `0041`/`(+41)` entfernt, Text lässt sich in Textfelder ziehen, nach gescheitertem
  PNG-Export prüft eine andere PNG-Grösse neu, vCard-Hinweis bei Nummern ohne Landesvorwahl, nginx komprimiert auch bei
  HTTP/1.0 und Via.

## Build, Tests und Lint

- Vorkomprimierung: Vite-Plugin `precompress` schreibt `.gz` (gzip -9), nginx `gzip_static on`; verify-dist prüft, dass
  jede `.gz` exakt ihr Original enthält.
- Tests für Browser-Code mit nachgebildeten APIs liegen in `tests/dom/` und werden über `tsconfig.json` (DOM-Typen)
  geprüft, nicht über `tsconfig.node.json`.
- E2E lokal: `npx playwright install chromium` (liegt in `~/.cache/ms-playwright`), dann `npm run test:e2e`; alternativ
  `PW_CHROMIUM_PATH=/pfad/zu/chromium npm run test:e2e`.
- Lint: **Biome** (eine Abhängigkeit, kein Plugin-Ökosystem) statt ESLint, weil typescript-eslint TypeScript 7 nicht
  unterstützt. Lint + Format für TS/JS/CSS/JSON/YAML, Markdown ausgenommen; `useLiteralKeys` aus (Konflikt mit
  `noPropertyAccessFromIndexSignature`). Bewusste Ausnahmen per `biome-ignore` mit Begründung.

## Container und Image

- Base-Images: `node:26-trixie-slim` (nur Build, `--platform=$BUILDPLATFORM` → läuft nativ) und `alpine` (Version im Dockerfile)
  (Laufzeit), per Multi-Arch-Index-Digest gepinnt; Renovate aktualisiert.
- Laufzeit **Alpine + nginx aus Alpine main** statt `nginxinc/nginx-unprivileged` (Entscheid Nutzer): Das
  Upstream-Image wurde nicht zeitnah neu gebaut, Grype meldete 5 kritische nginx-CVEs (nginx.org-Paket 1.30.6).
  Unprivileged-Betrieb selbst umgesetzt (UID 101, Port 8080, Pfade auf /tmp, `nginx -e stderr`); Build prüft, dass
  `mime.types` `application/wasm` enthält. `apk upgrade` beim Build.
- Scanner: **Grype** statt Trivy (Trivy-Actions wurden im März 2026 kompromittiert; Grype und Syft vom selben Anbieter).
  Abbruch ab «high», nur wenn eine Korrektur existiert (`only-fixed`).
- **Image:** CI pusht nach `ghcr.io/benerages/quietqr` (amd64 + arm64; Entscheid Nutzer) **nur bei Release-Tags**
  `v*.*.*` (`x.y.z`, `x.y`, `latest`, `sha-<commit>`), damit `latest` in GHCR immer ganz oben steht. Reihenfolge:
  pushen → Grype je Plattform → Syft-SBOM je Plattform → GitHub Artifact Attestations (`actions/attest-build-provenance`,
  `actions/attest-sbom`, Sigstore keyless, `push-to-registry: false` → keine `sha256-*`-Tags in GHCR) →
  `gh attestation verify` → SBOMs & Container-Digest automatisch ans GitHub Release anhängen. Build-Provenance `mode=max`.
  Kein Build-Cache (gegen Cache-Poisoning). `compose.yaml` nutzt standardmässig das gepinnte GHCR-Image.

## CI, Renovate und Rulesets

- **CI-Härtung:** Actions per SHA, `permissions: {}` global, je Job minimal und kommentiert, `persist-credentials: false`,
  keine Event-Daten in `run`, kein `pull_request_target`; Werkzeugversionen (Grype, Syft) als `# renovate:`-Env.
  Renovate: exakte Versionen, 3 Tage Wartefrist (Sicherheitsupdates sofort), `ignoreScripts`.
- **Renovate-Automerge** (Entscheid Nutzer, Dez. 2026): **kein Zeitfenster**, `prHourlyLimit: 0`: Die
  Mend-App läuft zu selten für enge Fenster (Montagmorgen: nie ein PR; Wochenende: ein Lauf, zwei PRs). Höchstens
  5 offene PRs, Lockfile-Pflege am 1.–3. des Monats. Minor/Patch/Pin/Digest,
  Lockfile-Pflege und Sicherheitsupdates mergt Renovate selbst per Squash (Autor bleibt `renovate[bot]`) bei grünen
  Checks; `platformAutomerge: false`, weil ohne Branch-Schutz GitHub sonst sofort mergen würde. Major von Hand;
  Runner-Major (`ubuntu-XX.04`) nur nach Freigabe im Dashboard; `engines` ausgenommen (Mindestversion).
- **Rulesets** (Entscheid Nutzer, 21.12.2026): «main» = kein Löschen, kein Force-Push, lineare Historie; «Release-Tags»
  (`refs/tags/v*`) = kein Löschen, kein Verschieben (Anlegen erlaubt). Bypass je nur Repository-Admin. PR-Pflicht und
  Pflicht-Checks fehlen bewusst: GitHub lehnt die App `github-actions` als Bypass ab (HTTP 422), und `GITHUB_TOKEN` muss
  Release- und Pin-Commit direkt auf main schreiben. Die Checks vor dem Merge erzwingt nur Renovate selbst.

## Automatische Patch-Releases

- **Automatische Patch-Releases** (wie Pixsheaf, angepasst): `.github/workflows/patch-release.yml` + `scripts/patch-release.sh`,
  montags 05:17 UTC nach dem geplanten CI-Lauf. Release nur, wenn seit dem letzten Tag Renovate-Commits
  (Autor `renovate[bot]`) vorliegen **oder** das veröffentlichte Image Grype-Befunde ab «high» mit Korrektur hat (Neubau
  holt sie per `apk upgrade`), und alle Check-Runs auf dem Kopf-Commit grün sind. Commits ausserhalb des Images (Doku,
  `tests/`, `e2e/`, `.github/`, `renovate.json`, Release-Skripte) blockieren nicht, lösen aber allein kein Release aus.
  Andere Commits von Personen → nie automatisch (mit offenen Schwachstellen schlägt der Lauf fehl, damit GitHub benachrichtigt). Ablauf per API ohne
  Git-Zugangsdaten: Commit «Release x.y.z» auf main, annotierter Tag (Text nach der ersten Zeile = Release-Notes),
  `gh workflow run ci.yml --ref vX.Y.Z`. `ci.yml`/publish läuft dafür auch bei `workflow_dispatch` auf Tags, erstellt das
  Release mit `scripts/release-notes.sh` (Tag-Text, sonst Commit-Betreffe) und pinnt `compose.yaml` auf main selbst
  (Contents-API, nur vorwärts). **Release von Hand jetzt:** Release-Commit (nur Version in `package.json` und
  `package-lock.json`) + annotierter Tag (Notes englisch als Tag-Text
  nach einer Leerzeile) pushen, danach `git pull` statt eigenem Pin-Commit. Probelauf: Actions → patch-release → Run (dry_run).
- `latest` und `x.y` wandern nur vorwärts (`scripts/release-channels.sh`), nur Tags `vX.Y.Z`. Der Digest-Abschnitt der
  Notes wird bei jedem Lauf ersetzt (`scripts/release-image-notes.sh`). Tests: `tests/release-scripts.test.ts`.

## Offen

- Test auf echten Geräten: `T:SAE` (WPA3) und `sms:` mit Text auf iPhone und Android, dazu Umlaute ohne ECI und runde
  Positionsmarker mit Logo (zbar scheitert dort teils, zxing nicht).
