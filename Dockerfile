# Multi-Stage-Build für QuietQR.
#
# Base-Images sind per Digest (Multi-Arch-Index) gepinnt; Renovate hält Tag
# und Digest aktuell. Von Hand neu pinnen: scripts/pin-images.sh

# ---------------------------------------------------------------------------
# Stage 1: Build (Node, nur zur Build-Zeit vorhanden)
#
# Läuft immer auf der Plattform des Build-Rechners ($BUILDPLATFORM): Das
# Ergebnis sind plattformunabhängige statische Dateien. Beim Multi-Arch-Build
# (amd64 + arm64) laufen Tests und Build so nativ statt emuliert.
# ---------------------------------------------------------------------------
FROM --platform=$BUILDPLATFORM node:26.15.1-trixie-slim@sha256:a74d637856659a6f5bb7e8e815a0c9c0be1901711ae0d0279c1e8a53e8d0c27e AS build

WORKDIR /app
RUN chown node:node /app
USER node

ENV NODE_ENV=development \
    npm_config_ignore_scripts=true \
    npm_config_audit=false \
    npm_config_fund=false \
    npm_config_update_notifier=false

# Zuerst nur die Manifeste kopieren (Layer-Cache), dann exakt nach Lockfile
# installieren – ohne Install-Skripte von Abhängigkeiten.
COPY --chown=node:node package.json package-lock.json .npmrc ./
RUN npm ci --ignore-scripts

COPY --chown=node:node . .

# Typecheck, Tests, Build und Prüfung des Build-Ergebnisses (SRI, keine
# Inline-Skripte, keine externen Ressourcen). Schlägt einer fehl, bricht der
# Build ab.
RUN npm run typecheck \
 && npm test \
 && npm run build

# ---------------------------------------------------------------------------
# Stage 2: Runtime (nur nginx + statische Dateien, keine Node-Laufzeit)
#
# Basis ist Alpine mit dem nginx-Paket aus Alpine main: Das Alpine-Security-
# Team spielt Korrekturen schnell nach. (nginxinc/nginx-unprivileged wurde
# nicht zeitnah neu gebaut; Grype meldete kritische nginx-CVEs.)
# Den «unprivileged»-Teil übernehmen wir selbst: Betrieb als UID 101 ohne
# Schreibrechte, Port 8080, alle Laufzeitpfade auf /tmp (siehe nginx.conf).
# ---------------------------------------------------------------------------
FROM alpine:3.25@sha256:deacde40308b959536d03736c06b3d40e090189155a25fe244ec5c606cf9dc2e AS runtime

# Sicherheitskorrekturen einspielen und nginx installieren; apk prüft die
# Paketsignaturen. Kompromiss: Das Image hängt damit auch vom Build-Zeitpunkt
# ab, nicht nur vom gepinnten Digest (SBOM und Signatur halten den Stand fest).
# Anschliessend: Standardkonfiguration und -seiten entfernen; prüfen, dass
# .wasm mit dem richtigen MIME-Typ ausgeliefert wird (Rücklesetest).
RUN apk upgrade --no-cache \
 && apk add --no-cache nginx \
 && rm -rf /etc/nginx/http.d /etc/nginx/conf.d /etc/nginx/nginx.conf /usr/share/nginx/html /var/www \
 && mkdir -p /etc/nginx/snippets /usr/share/nginx/html \
 && grep -Eq '^[[:space:]]*application/wasm[[:space:]]+wasm;' /etc/nginx/mime.types

# Konfiguration und Inhalte gehören root und sind für nginx (UID 101) nur lesbar.
COPY --chown=root:root nginx/nginx.conf /etc/nginx/nginx.conf
COPY --chown=root:root nginx/security-headers.conf /etc/nginx/snippets/security-headers.conf
COPY --from=build --chown=root:root /app/dist/ /usr/share/nginx/html/

RUN chmod -R a=rX,u+w /usr/share/nginx/html /etc/nginx

USER 101:101

# Konfiguration bereits beim Build prüfen – als derselbe Benutzer wie zur Laufzeit.
# «-e stderr»: das einkompilierte Fehlerprotokoll (/var/log/nginx) nie öffnen.
RUN nginx -e stderr -t -c /etc/nginx/nginx.conf

EXPOSE 8080
STOPSIGNAL SIGQUIT

# Healthcheck ohne Shell (Exec-Form); busybox-wget ist im Alpine-Image vorhanden.
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD ["wget", "-q", "-O", "/dev/null", "http://127.0.0.1:8080/healthz"]

ENTRYPOINT ["nginx", "-e", "stderr", "-g", "daemon off;"]
