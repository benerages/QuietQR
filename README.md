# QuietQR

**Privacy-first, self-hosted QR code generator.** Sicherer, selbst gehosteter QR-Code-Generator als Docker-Container.
Die QR-Erzeugung und die Bildverarbeitung laufen vollständig im Browser. Der Server
liefert nur statische Dateien aus und nimmt keine Eingaben, Uploads oder Bilder entgegen.

> **Stand: Phase 1 (Grundgerüst und Container).** Die Oberfläche zeigt erst das Layout;
> QR-Kern, Logo, Export und CI folgen in den nächsten Phasen. Diese README wird in
> Phase 6 vervollständigt (inkl. `SECURITY.md`).

## Voraussetzungen (Docker-Host, Debian 13)

- Docker Engine mit Compose v2 und buildx (`docker compose version`, `docker buildx version`)
- NPMplus als Reverse Proxy

## Installation

```bash
# 1. Base-Images einmalig per Digest pinnen (ersetzt die Platzhalter «sha256:PIN_ME»)
./scripts/pin-images.sh
git diff -- Dockerfile        # Ergebnis prüfen

# 2. Internes Netz für NPMplus <-> Generator anlegen (ohne Internetzugang)
docker network create --internal quietqr-proxy
docker network connect quietqr-proxy <name-des-npmplus-containers>

# 3. Bauen und starten
docker compose build --pull
docker compose up -d
docker compose ps             # Status muss «healthy» werden
```

Der Build führt Typecheck, Tests und die Prüfung des Build-Ergebnisses aus
(SRI-Hashes, keine Inline-Skripte, keine externen Ressourcen). Schlägt etwas fehl,
entsteht kein Image.

### Falls NPMplus mit `network_mode: host` läuft

Dann erreicht NPMplus das interne Docker-Netz nicht. In `compose.yaml` den Abschnitt
`networks:` des Dienstes entfernen und stattdessen nur an localhost binden:

```yaml
    ports:
      - "127.0.0.1:18080:8080"
```

In NPMplus dann `http://127.0.0.1:18080` als Ziel eintragen.

## NPMplus: Proxy Host

| Einstellung | Wert |
|---|---|
| Scheme / Forward Host / Port | `http` / `quietqr` / `8080` |
| Websockets | aus (nicht benötigt) |
| Block Common Exploits | ein |
| SSL | Zertifikat, «Force SSL», **HSTS ein** (HSTS setzt nur NPMplus, nicht der Container) |
| Zugriffsliste | empfohlen, falls nur intern genutzt (z. B. nur Heim-VLANs) |

Die übrigen Security-Header (CSP, COOP, CORP usw.) setzt der Container selbst.
NPMplus sollte diese **nicht** zusätzlich setzen, sonst entstehen doppelte Header.

## Prüfen nach dem Deployment

```bash
curl -sI https://qr.example.ch/ | grep -iE 'content-security|strict-transport|x-content-type|permissions'
curl -s -o /dev/null -w '%{http_code}\n' -X POST https://qr.example.ch/   # erwartet: 405
```

## Entwicklung

```bash
npm ci --ignore-scripts
npm run dev          # http://127.0.0.1:5173
npm run typecheck
npm test
npm run build        # inkl. scripts/verify-dist.mjs
```

## Lizenz

MIT, siehe [LICENSE](LICENSE).
