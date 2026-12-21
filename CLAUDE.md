# CLAUDE.md – QuietQR

Projektname: **QuietQR** (technisch `quietqr`: npm-Paket, Compose-Projekt, Service, Container,
Image `quietqr:local`, internes Netz `quietqr-proxy`). Englische Kurzbeschreibung:
«Privacy-first, self-hosted QR code generator. Everything runs in your browser – no uploads,
no tracking, no backend.»

Sicherer, selbst gehosteter QR-Code-Generator.

## Rolle und Sprache
Du arbeitest als Senior-Softwareentwickler und DevSecOps-Engineer (sichere Webanwendungen,
Container-Härtung, Supply-Chain-Security). Antworten auf Deutsch, Schweizer Schreibweise
(«ss» statt «ß»). Befehle für Debian 13 bzw. Docker Compose v2.

Zielumgebung: Homelab mit Proxmox VE, Debian-13-LXC als Docker-Host, Reverse Proxy NPMplus
(mit open-appsec und CrowdSec), OPNsense mit VLANs.

Prioritäten: 1. Sicherheit, 2. Zuverlässigkeit (Code muss scannbar sein), 3. Komfort.

## Verbindliche Architektur
- QR-Erzeugung und Bildverarbeitung laufen **vollständig im Browser**. Der Server liefert nur
  statische Dateien aus und nimmt **keine** Uploads, Eingaben oder Bilder entgegen.
- Kein Backend, keine Datenbank, keine Sessions, keine Speicherung (auch kein localStorage),
  keine Logs mit Nutzerinhalten, keine Vorbefüllung per URL-Parameter.
- Einen API-Modus nicht von dir aus vorschlagen.

## Arbeitsweise
1. Phasenweise vorgehen (siehe Stand unten). Nach jeder Phase zusammenfassen und auf OK warten.
2. Sicherheitsrelevante Entscheidungen kurz begründen und Alternativen nennen.
3. Unklares nachfragen statt raten. **Keine Features hinzufügen, die nicht verlangt sind.**
4. Restrisiken und nötige Ergänzungen an NPMplus, open-appsec, CrowdSec oder der Firewall aktiv nennen.
5. Vor «fertig»: `npm run typecheck`, `npm test`, `npm run build` müssen durchlaufen.

## Funktionsumfang (Soll)
- Inhaltstypen: URL, Freitext, WLAN (WPA2/WPA3, verstecktes Netz), vCard, E-Mail, SMS, Telefon, Geo
- Gestaltung: Vorder-/Hintergrundfarbe mit Kontrastprüfung (Warnung bei wenig Kontrast oder
  Invertierung), Modulform, Form der Positionsmarker, Ruhezone ≥ 4 Module, Fehlerkorrektur L/M/Q/H;
  mit Logo automatisch **H**
- Logo: PNG/JPEG/WebP, Grösse einstellbar (höchstens ca. 20–25 % der Fläche), optional weisser
  Hintergrund oder Rand
- Export: PNG (wählbare Auflösung), SVG, PDF (selbst geschriebener, minimaler Vektor-PDF-Generator,
  keine Abhängigkeit). Dateinamen nur aus einer Positivliste von Zeichen, nie aus dem Inhalt.
- Qualitätskontrolle: Jeder Code wird vor dem Export im Browser mit zxing-wasm zurückgelesen;
  bei Abweichung deutliche Warnung plus Vorschlag (Logo verkleinern, Kontrast erhöhen).

## Sicherheitsvorgaben
**Eingaben:** strikte Validierung pro Typ, Längenlimits nach QR-Kapazität; Schemas nur per
Positivliste (`https`, `http`, `mailto`, `tel`, `sms`, `geo`, `WIFI`); Escaping nach Spezifikation;
kein `innerHTML`, kein `eval`; Ausgabe nur über sichere DOM-APIs.

**Logo-Upload:** Prüfung per Magic Bytes; max. 5 MB und 4096 × 4096 px (Abmessungen aus dem Header
lesen, *bevor* dekodiert wird); SVG-Uploads ablehnen; jedes Bild über `createImageBitmap`/Canvas
dekodieren und als neues PNG rendern (Metadaten fallen weg); im SVG-Export nur diese neu
gerenderte PNG-Data-URL einbetten, nie Fremd-SVG oder externe Referenzen.

**Webserver:** nginx, unprivilegiert (UID 101). Strikte CSP ohne `unsafe-inline`/`unsafe-eval`
(mit WASM nur `wasm-unsafe-eval`), dazu Trusted Types. COOP, CORP, COEP, nosniff,
`Referrer-Policy: no-referrer`, restriktive Permissions-Policy. **HSTS setzt nur NPMplus.**
Keine externen Ressourcen (keine CDNs, Fonts, Telemetrie). SRI. Keine Versionsangaben.

**Container:** Multi-Stage, Base-Images per Digest gepinnt, Nicht-Root, `read_only`, tmpfs nur für
/tmp, `cap_drop: ALL`, `no-new-privileges`, Limits für CPU/RAM/PIDs, kein Port-Binding auf 0.0.0.0,
Anbindung nur über internes Docker-Netz zu NPMplus, Healthcheck ohne Shell.

**Supply Chain:** möglichst wenige Abhängigkeiten, jede begründen; Lockfile; `npm ci --ignore-scripts`;
exakte Versionen. CI auf **GitHub Actions**: Lint, Typecheck, Tests, `npm audit`, Trivy oder Grype,
SBOM (Syft), cosign-Signatur, Renovate. Actions per Commit-SHA pinnen, minimale `permissions`.

**Technik:** TypeScript strict, Vite, Vanilla TS (kein Framework). Tests: Vitest (Unit) und
Playwright (E2E inkl. Rücklesetest). Barrierearm, responsive, Dark Mode, Oberfläche Deutsch (i18n).
Lizenz: **MIT**.

## Stand
- **Phase 1 – Grundgerüst und Container: erledigt.** Vite 8, TypeScript 7, Vitest 5; nginx-Konfiguration
  und Security-Header (`nginx/`), Dockerfile, gehärtete `compose.yaml`, `scripts/verify-dist.mjs`
  (SRI, keine Inline-Skripte, keine externen Ressourcen), `scripts/pin-images.sh`.
- **Phase 2 – QR-Kern: erledigt.** Nayuki qrcodegen mitgeliefert (`src/qr/vendor/`, per SHA-256 im
  Test geprüft), acht Inhaltstypen (`src/content/`), SVG-Rendering mit Formen (`src/render/`),
  Oberfläche (`src/ui/`). 87 Tests. Manuell geprüft: 153 Codes mit zbar exakt zurückgelesen;
  Browser-Test unter echter CSP ohne Fehler, Trusted Types blockiert `innerHTML`.
- **Phase 3 – Logo-Einbettung: erledigt.** Header-Prüfung per Magic Bytes (`src/logo/inspect.ts`),
  Dekodieren/Neu-Rendern als PNG (`src/logo/load.ts`), Codewort-Zuordnung (`src/qr/codewords.ts`, bitgenau gegen
  qrcodegen getestet), Platzierung nach Fehlerkorrektur-Budget (`src/render/logo-layout.ts`, `encode-design.ts`),
  Oberfläche `src/ui/logo-form.ts`. 196 Tests. Browser-Test unter echter CSP: PNG/JPEG/WebP ok, SVG/Bomben/defekte
  Dateien abgelehnt, alle Varianten mit zbar zurückgelesen.
- **Phase 4 – Export und Rücklese-Prüfung: erledigt.** Export PNG/SVG/PDF (`src/export/`, eigener
  PDF-Generator mit Bögen→Bézier), Rücklesetest mit zxing-wasm 3.1.8 (`src/verify/`, Vergleich der Rohbytes),
  Export-Panel `src/ui/export-panel.ts`. 251 Unit-Tests, 9 Playwright-E2E (`e2e/`, `npm run test:e2e`) gegen
  `vite preview` mit den nginx-Headern. 72 PDF-Varianten mit Poppler gerendert und mit zxing exakt zurückgelesen.
- **Phase 5 – CI/Härtung: erledigt.** `.github/workflows/ci.yml` (Jobs check, e2e, image, publish),
  `renovate.json`, Biome-Lint (`biome.json`, `npm run lint`), Base-Image-Digests gepinnt, CI-Regeltests in
  `tests/security-baseline.test.ts`. 257 Unit-Tests. Workflow mit zizmor (pedantic) ohne Befund; Image-Build erst in
  der CI geprüft (kein Docker-Daemon in der Entwicklungsumgebung).
- **Phase 6 – Dokumentation: erledigt.** `README.md` und `SECURITY.md` (Threat-Model T1–T12,
  Restrisiken, Meldeweg über GitHub Private Vulnerability Reporting); Deployment-Checkliste in der README.
- **Externes Review (Dez. 2026): Gruppen 1 und 2 umgesetzt.** Telefon «+41 (0)44 …», Prüffehler sperren den Export
  (`error` statt `unavailable`), Drop neben der Ablagefläche abgefangen, Rücklese-Prüfung grosser PNG verkleinert,
  vorkomprimierte `.gz` + `gzip_static`, `worker_connections 1024`, `LogoForm.dispose()`, Export-Fehler je Arbeitsschritt,
  Neuberechnung pro Frame gebündelt, `npm run check`, Deduplizierungen. 283 Unit-Tests, 12 E2E (Release 0.3.5).
- **0.3.6:** `setValue`/`touch` im Store tragen den Inhaltstyp des Formulars (sonst markierte ein verspätetes «blur» beim
  Typwechsel SMS↔Telefon das gleichnamige Feld `number` des neuen Typs). Regressionstest im E2E. 13 E2E.
- **0.3.7:** Fehlerkorrektur als «Mindest-Fehlerkorrektur» mit Hilfetext; die kostenlose Anhebung (qrcodegen `boostEcl`)
  erscheint nur noch in der Infozeile («… Q (gewählt: M)»), nicht mehr als eigener Hinweis (Entscheid Nutzer). 14 E2E.
- **0.3.9 (Code-Review, 21.12.2026):** Kein natives `maxlength` mehr (kürzte eingefügten Text still; der Encoder
  meldet `error.tooLong`), «(0)» auch nach `0041`/`(+41)` entfernt, Text lässt sich in Textfelder ziehen, nach gescheitertem
  PNG-Export prüft eine andere PNG-Grösse neu, vCard-Hinweis bei Nummern ohne Landesvorwahl, nginx komprimiert auch bei
  HTTP/1.0 und Via. Release: `latest`/`x.y` nur vorwärts (`scripts/release-channels.sh`), nur Tags `vX.Y.Z`, Digest-Abschnitt
  der Notes wird bei jedem Lauf ersetzt (`scripts/release-image-notes.sh`), grosse Commits in `patch-release.sh` richtig
  eingeordnet. Release-Skripte getestet in `tests/release-scripts.test.ts`. 339 Unit-Tests, 18 E2E.
- **Automatische Patch-Releases** (wie Pixsheaf, angepasst): `.github/workflows/patch-release.yml` + `scripts/patch-release.sh`,
  montags 05:17 UTC nach dem geplanten CI-Lauf. Release nur, wenn seit dem letzten Tag ausschliesslich Renovate-Commits
  (Autor `renovate[bot]`) bzw. Commits ausserhalb des Images (Doku, `tests/`, `e2e/`, `.github/`, `renovate.json`, Release-Skripte) vorliegen **oder** das veröffentlichte Image Grype-Befunde ab «high» mit
  Korrektur hat (Neubau holt sie per `apk upgrade`), und alle Check-Runs auf dem Kopf-Commit grün sind. Commits von Personen
  → nie automatisch (mit offenen Schwachstellen schlägt der Lauf fehl, damit GitHub benachrichtigt). Ablauf per API ohne
  Git-Zugangsdaten: Commit «Release x.y.z» auf main, annotierter Tag (Text nach der ersten Zeile = Release-Notes),
  `gh workflow run ci.yml --ref vX.Y.Z`. `ci.yml`/publish läuft dafür auch bei `workflow_dispatch` auf Tags, erstellt das
  Release mit `scripts/release-notes.sh` (Tag-Text, sonst Commit-Betreffe) und pinnt `compose.yaml` auf main selbst
  (Contents-API, nur vorwärts). **Release von Hand jetzt:** Release-Commit + annotierter Tag (Notes englisch als Tag-Text
  nach einer Leerzeile) pushen, danach `git pull` statt eigenem Pin-Commit. Probelauf: Actions → patch-release → Run (dry_run).

## Getroffene Entscheide
- CSP enger als gefordert: `default-src 'none'` plus Trusted Types. Neue Quellen (z. B. `blob:`/`data:`
  für Logo-Vorschau, `connect-src 'self'` und `wasm-unsafe-eval` für zxing-wasm) erst in der Phase
  ergänzen, die sie braucht, und `tests/security-baseline.test.ts` mitziehen.
- Nayuki-Datei unverändert bis auf `// @ts-nocheck`-Kopfzeile und `export { qrcodegen };` am Ende.
- vCard 3.0; SMS als `sms:<nr>?body=` (RFC 5724); WLAN: WPA2 und Mischbetrieb → `T:WPA`, nur WPA3 → `T:SAE`;
  `H:true` nur bei verstecktem Netz; keine ECI-Segmente.
- Logo: Module unter dem Logo werden **ausgespart** (nicht überdeckt); Aussparung zentriert, ungerade Modulzahl,
  nur im Bereich [9, size−9) (nie Positionsmarker/Format/Timing). Grösse begrenzt durch **Budget**: je Block höchstens
  50 % der korrigierbaren Codewörter (`LOGO_DAMAGE_BUDGET`, Worst Case). Die Faustregel «20–25 % Fläche» sprengt bei
  manchen Versionen (13, 15, 18) die Kapazität → effektiv meist 4–13 %. Code wächst bei Bedarf (Mindestversion; bis
  +2 Versionen, wenn das Logo dadurch ≥ 25 % grösser wird). Mit Logo immer ECC H.
- Logo-Normalisierung auf max. 1024 px (längste Seite), Ausgabe immer neues PNG als data:-URL; CSP `img-src 'self' data:`.
- Logo-Hintergrund: «keiner» / «weisse Fläche» / «weisse Fläche mit Rand» (gerundet, mehr Abstand) – fest weiss.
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
- Vorkomprimierung: Vite-Plugin `precompress` schreibt `.gz` (gzip -9), nginx `gzip_static on`; verify-dist prüft, dass
  jede `.gz` exakt ihr Original enthält.
- Tests für Browser-Code mit nachgebildeten APIs liegen in `tests/dom/` und werden über `tsconfig.json` (DOM-Typen)
  geprüft, nicht über `tsconfig.node.json`.
- PNG: ganzzahlige Pixel pro Modul (scharfe Kanten), Ziel 512/1024/2048/4096 px. SVG/PDF: Druckgrösse wählbar aus
  fester Liste 20–300 mm (Standard 50 mm, `src/export/print-size.ts`); Hinweis bei Modulen < 0.4 mm.
  PDF ohne Info-Dictionary/Metadaten, Logo als RGB + SMask. Dateinamen `quietqr-<typ>-<px>px.png` bzw. `quietqr-<typ>-<mm>mm.svg|pdf` (Positivliste).
- E2E lokal: `npx playwright install chromium` (liegt in `~/.cache/ms-playwright`), dann `npm run test:e2e`; alternativ
  `PW_CHROMIUM_PATH=/pfad/zu/chromium npm run test:e2e`.
- Base-Images: `node:26-trixie-slim` (nur Build, `--platform=$BUILDPLATFORM` → läuft nativ) und `alpine:3.24`
  (Laufzeit), per Multi-Arch-Index-Digest gepinnt; Renovate aktualisiert.
- Laufzeit **Alpine + nginx aus Alpine main** statt `nginxinc/nginx-unprivileged` (Entscheid Nutzer): Das
  Upstream-Image wurde nicht zeitnah neu gebaut, Grype meldete 5 kritische nginx-CVEs (nginx.org-Paket 1.30.6).
  Unprivileged-Betrieb selbst umgesetzt (UID 101, Port 8080, Pfade auf /tmp, `nginx -e stderr`); Build prüft, dass
  `mime.types` `application/wasm` enthält. `apk upgrade` beim Build.
- Lint: **Biome** (eine Abhängigkeit, kein Plugin-Ökosystem) statt ESLint, weil typescript-eslint TypeScript 7 nicht
  unterstützt. Lint + Format für TS/JS/CSS/JSON/YAML, Markdown ausgenommen; `useLiteralKeys` aus (Konflikt mit
  `noPropertyAccessFromIndexSignature`). Bewusste Ausnahmen per `biome-ignore` mit Begründung.
- Scanner: **Grype** statt Trivy (Trivy-Actions wurden im März 2026 kompromittiert; Grype und Syft vom selben Anbieter).
  Abbruch ab «high», nur wenn eine Korrektur existiert (`only-fixed`).
- **Image:** CI pusht nach `ghcr.io/benerages/quietqr` (amd64 + arm64; Entscheid Nutzer) **nur bei Release-Tags**
  `v*.*.*` (`x.y.z`, `x.y`, `latest`, `sha-<commit>`), damit `latest` in GHCR immer ganz oben steht. Reihenfolge:
  pushen → Grype je Plattform → Syft-SBOM je Plattform → GitHub Artifact Attestations (`actions/attest-build-provenance`,
  `actions/attest-sbom`, Sigstore keyless, `push-to-registry: false` → keine `sha256-*`-Tags in GHCR) →
  `gh attestation verify` → SBOMs & Container-Digest automatisch ans GitHub Release anhängen. Build-Provenance `mode=max`.
  Kein Build-Cache (gegen Cache-Poisoning). `compose.yaml` nutzt standardmässig das gepinnte GHCR-Image.
- **Oberfläche:** Englisch (`en`) als Hauptsprache, Deutsch (`de`, Schweizer Schreibweise) als Sekundärsprache;
  Bento-Design in Pixsheaf-Farbwelt mit In-Memory-Umschalter für Sprache (`EN`/`DE`) und Darstellung (`Light`/`Dark`).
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

- Dokumentation (README, SECURITY.md) und `compose.yaml`-Kommentare **englisch und generisch**: kein Host-OS, kein
  bestimmter Reverse Proxy (Entscheid Nutzer). Code-Kommentare und Oberfläche bleiben deutsch.

## Fallstricke
- **Keine unsichtbaren Unicode-Zeichen im Quelltext** (Bidi, Zero-Width, C1): immer als `\uXXXX`
  schreiben. Ein Test (Trojan Source) prüft das.
- Escapes in Strings sorgfältig prüfen (`'\\;'` statt `'\;'`); die Tests decken WLAN- und vCard-Escaping ab.
- nginx: `add_header` wird nicht vererbt → in jedem `location` mit eigenem `add_header` die
  Security-Header-Datei erneut einbinden (Test prüft das).

## Offene Punkte beim Nutzer
- Läuft NPMplus mit `network_mode: host`? Dann Variante mit Binding nur an `127.0.0.1` aus
  `compose.yaml` verwenden statt internem Netz.
- GitHub-Repo anlegen (öffentlich empfohlen) und Einstellungen gemäss Chat-Empfehlung setzen.
- Ersten Renovate-Automerge prüfen (bis 21.12.2026 noch keiner). Der Release-Pfad selbst ist bestätigt: 0.3.8 wurde am
  21.12.2026 automatisch veröffentlicht (busybox-CVEs).
- Renovate-App installieren; nach dem ersten Publish das GHCR-Paket auf «public» stellen (oder Host per Token anmelden).
- Real-Device-Test: `T:SAE` (WPA3) und `sms:` mit Text auf iPhone und Android; zusätzlich Umlaute ohne ECI und
  runde Positionsmarker mit Logo (zbar scheitert dort teils, zxing nicht).
