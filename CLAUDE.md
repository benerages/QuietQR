# CLAUDE.md – QuietQR

Selbst gehosteter QR-Code-Generator, der vollständig im Browser läuft. Technischer Name `quietqr`.
Prioritäten: 1. Sicherheit, 2. Zuverlässigkeit (jeder Code muss scannbar sein), 3. Komfort.

**Vor Änderungen an Logo, Rücklesetest, Export, CSP, Container, CI, Release oder Renovate den passenden Abschnitt in
`docs/entscheide.md` lesen.** Dort stehen Begründungen und bewusste Abweichungen. Neue Entscheide dort eintragen, nicht hier.

## Sprache
- Antworten und Code-Kommentare: Deutsch, Schweizer Schreibweise («ss» statt «ß»).
- Oberfläche: Englisch (`en`) als Hauptsprache, Deutsch (`de`) als zweite. Texte immer in beiden pflegen.
- README, SECURITY.md, Kommentare in `compose.yaml` und Release-Notes: Englisch und generisch (kein bestimmtes Host-OS,
  kein bestimmter Reverse Proxy).

## Arbeitsweise
- Keine Features hinzufügen, die nicht verlangt sind. Unklares nachfragen statt raten.
- Sicherheitsrelevante Entscheidungen kurz begründen und Alternativen nennen. Restrisiken und nötige Anpassungen an
  Reverse Proxy, WAF oder Firewall aktiv ansprechen.
- Vor «fertig»: `npm run check` (Lint, Typecheck, Tests, Build). Bei Änderungen an Oberfläche, Export oder CSP zusätzlich
  `npm run test:e2e` (einmalig `npx playwright install chromium`).

## Architektur (verbindlich)
- Der Server liefert nur statische Dateien. Kein Backend, keine Uploads, keine Datenbank, keine Sessions, keine Speicherung
  (auch kein localStorage), keine Logs mit Nutzerinhalten, keine Vorbefüllung per URL. Keinen API-Modus vorschlagen.
- TypeScript strict, Vite, Vanilla TS ohne Framework. Vitest (Unit), Playwright (E2E), Biome (Lint und Format).
- Oberfläche barrierearm (Kontraste nach WCAG AA), responsive, hell und dunkel.
- Möglichst wenige Abhängigkeiten, jede begründen. Exakte Versionen, `npm ci --ignore-scripts`.

| Pfad | Inhalt |
|---|---|
| `src/content/` | Inhaltstypen: Validierung und Escaping |
| `src/qr/` | QR-Kern; `vendor/` ist per SHA-256 geprüft und bleibt unverändert |
| `src/logo/`, `src/render/` | Logo-Prüfung, SVG-Rendering, Platzierung |
| `src/verify/`, `src/export/` | Rücklesetest, Export als PNG/SVG/PDF |
| `src/ui/`, `src/i18n/` | Oberfläche und Texte |
| `nginx/`, `scripts/` | Security-Header, Build-Prüfungen, Release-Skripte |

## Sicherheitsregeln
- **Eingaben:** strikt je Typ validieren, Schemas nur per Positivliste (`https`, `http`, `mailto`, `tel`, `sms`, `geo`,
  `WIFI`), Escaping nach Spezifikation. Kein `innerHTML`, kein `eval`.
- **Logo:** Magic Bytes prüfen, höchstens 5 MB und 4096 × 4096 px, Abmessungen *vor* dem Dekodieren aus dem Header lesen.
  SVG ablehnen. Immer neu als PNG rendern und nur dieses einbetten.
- **Export:** gesperrt, wenn der Rücklesetest fehlschlägt. Dateinamen nur aus der Positivliste, nie aus dem Inhalt.
- **CSP:** `default-src 'none'` und Trusted Types, nie `unsafe-inline` oder `unsafe-eval`. Jede Änderung in
  `tests/security-baseline.test.ts` nachziehen. HSTS setzt nur der Reverse Proxy.
- **Keine externen Ressourcen** (CDN, Fonts, Telemetrie). Skripte und WASM per SRI.
- **Container:** UID 101, `read_only`, `cap_drop: ALL`, `no-new-privileges`, Limits, kein veröffentlichter Port, Images per
  Digest gepinnt.
- **CI:** Actions per Commit-SHA, `permissions` minimal je Job, keine Event-Daten in `run`, kein `pull_request_target`.

## Fallstricke
- Keine unsichtbaren Unicode-Zeichen im Quelltext (Bidi, Zero-Width, C1), immer `\uXXXX` schreiben. Ein Test prüft das.
- Escapes in Strings genau prüfen: `'\\;'` statt `'\;'`.
- nginx vererbt `add_header` nicht: In jedem `location` mit eigenem `add_header` die Security-Header-Datei erneut einbinden.
- Kein natives `maxlength`, es kürzt eingefügten Text still.
- Bei Updates von zxing-wasm prüfen, ob das Vite-Plugin `zxingWithoutCdn` noch greift.

## Release
- Patch-Releases laufen montags automatisch, wenn seit dem letzten Tag Renovate-Updates vorliegen oder das veröffentlichte
  Image behebbare Schwachstellen ab «high» hat. Commits von Personen verhindern das, ausser sie ändern nur Doku, Tests oder
  CI (`not_in_image` in `scripts/patch-release.sh`); solche allein lösen kein Release aus. Details: `docs/entscheide.md`.
- Von Hand: `npm version x.y.z --no-git-tag-version --ignore-scripts`, nur `package.json` und `package-lock.json` als
  «Release x.y.z» committen, annotierten Tag `vX.Y.Z` setzen (nach einer Leerzeile die Notes auf Englisch), beides pushen,
  danach `git pull`. Den Pin in `compose.yaml` setzt die CI selbst.
