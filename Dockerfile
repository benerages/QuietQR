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
FROM --platform=$BUILDPLATFORM node:26-trixie-slim@sha256:0266f6c9d930c7e62881a56f737231ea23fc02b0e96703da0784a09032f71389 AS build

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
# ---------------------------------------------------------------------------
FROM nginxinc/nginx-unprivileged:stable-alpine-slim@sha256:5d8bb9437d74a600ec5dbf90c035451c724dc33eac8d3a71078f6f8612c345f6 AS runtime

USER root

# Sicherheitskorrekturen von Alpine einspielen: Das Upstream-Image wird nicht
# bei jeder Alpine-Korrektur neu gebaut. apk prüft die Paketsignaturen.
# Kompromiss: Das Image hängt damit auch vom Build-Zeitpunkt ab, nicht nur vom
# gepinnten Digest (SBOM und Signatur halten den tatsächlichen Stand fest).
RUN apk upgrade --no-cache

# Mitgelieferte Beispielkonfiguration, Standardseiten und Entrypoint-Skripte
# entfernen: Die Skripte würden zur Laufzeit Konfigurationsdateien
# umschreiben wollen, was im read-only Container weder nötig noch erwünscht ist.
RUN rm -rf /etc/nginx/conf.d /usr/share/nginx/html/* /docker-entrypoint.d /docker-entrypoint.sh \
 && mkdir -p /etc/nginx/snippets

# Konfiguration und Inhalte gehören root und sind für nginx (UID 101) nur lesbar.
COPY --chown=root:root nginx/nginx.conf /etc/nginx/nginx.conf
COPY --chown=root:root nginx/security-headers.conf /etc/nginx/snippets/security-headers.conf
COPY --from=build --chown=root:root /app/dist/ /usr/share/nginx/html/

RUN chmod -R a=rX,u+w /usr/share/nginx/html /etc/nginx

USER 101:101

# Konfiguration bereits beim Build prüfen – als derselbe Benutzer wie zur Laufzeit.
RUN nginx -t -c /etc/nginx/nginx.conf

EXPOSE 8080
STOPSIGNAL SIGQUIT

# Healthcheck ohne Shell (Exec-Form); busybox-wget ist im Alpine-Image vorhanden.
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD ["wget", "-q", "-O", "/dev/null", "http://127.0.0.1:8080/healthz"]

ENTRYPOINT ["nginx", "-g", "daemon off;"]
