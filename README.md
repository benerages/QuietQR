<p align="center">
  <img src="public/favicon.svg" alt="QuietQR logo" width="64" height="64" />
</p>

<h1 align="center">QuietQR</h1>

<p align="center">
  <strong>Privacy-first, self-hosted QR code generator.</strong><br />
  Everything runs in your browser — no uploads, no tracking, no backend.
</p>

<p align="center">
  <a href="https://qr.chaschnutze.ch">
    <img src="https://img.shields.io/badge/Live%20Demo-qr.chaschnutze.ch-7cc1c5?style=for-the-badge&labelColor=221f1d" alt="Live Demo: qr.chaschnutze.ch" />
  </a>
  <a href="https://github.com/benerages/QuietQR/pkgs/container/quietqr">
    <img src="https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fghcr-badge.elias.eu.org%2Fapi%2Fbenerages%2Fquietqr&query=%24.downloadCount&label=Docker%20Pulls&style=for-the-badge&color=5ec8a4&labelColor=221f1d&logo=docker&logoColor=ffffff" alt="Docker Pulls" />
  </a>
  <a href="https://buymeacoffee.com/benerages">
    <img src="https://img.shields.io/badge/Buy%20Me%20a%20Coffee-ffdc00?style=for-the-badge&logo=buy-me-a-coffee&logoColor=141212" alt="Buy Me a Coffee" />
  </a>
</p>

---

QuietQR is a lightweight static web application served by a hardened, read-only nginx container. QR encoding, logo processing, vector/raster export, and readback verification all run 100 % client-side. The server delivers static files only: it accepts no input, no uploads, and no images, stores nothing, and sets no cookies.

Try it online: **[qr.chaschnutze.ch](https://qr.chaschnutze.ch)**

## Features

- **8 content types with strict validation:** URL (`http`/`https` allowlist with IDN punycode warning), plain text, Wi-Fi (WPA2, WPA2/WPA3 mixed, WPA3-SAE, open, hidden network), vCard 3.0, e-mail (`mailto:` RFC 6068), SMS (`sms:` RFC 5724), phone (`tel:`), and geo coordinates (`geo:` RFC 5870).
- **Visual design controls:** Foreground/background colour chips with one-click swap and WCAG contrast & inversion warnings; visual module shapes (square, rounded, dots) and finder patterns (square, rounded, circle); configurable quiet zone (≥ 4 modules) and error correction (L/M/Q/H).
- **Safe logo embedding:** Drag-and-drop or pick PNG, JPEG, or WebP (max. 5 MB, max. 4096 × 4096 px; SVG is rejected). Format and dimensions are checked from magic bytes and headers *before* decoding, then re-rendered as a fresh PNG to strip all metadata (EXIF/GPS). Modules under the logo are cleared rather than covered, logo size is capped by the per-block Reed-Solomon error-correction budget, and ECC H is enforced automatically.
- **Readback verification:** Every generated code is decoded back in the browser via self-hosted `zxing-wasm` (pinned by SRI) and compared byte for byte against the intended payload. Unreadable or mismatched codes show actionable suggestions and block export until fixed.
- **Clean exports:** PNG (512–4096 px, integer pixels per module for sharp edges), SVG, and PDF (physical print sizes 20–300 mm with module-size warning below 0.4 mm, written by a minimal zero-dependency vector PDF generator with no metadata). Filenames use a strict allowlist pattern (e.g. `quietqr-url-1024px.png`) and never contain QR content.
- **English & German UI, Light & Dark themes:** Defaults to English (`EN`) with a live German (`DE`) switch and an in-memory Light/Dark toggle (defaults to `prefers-color-scheme`). Nothing is saved in `localStorage`, cookies, or URL parameters.
- **Hardened by default:** Strict CSP (`default-src 'none'`, Trusted Types `'none'`), COOP/COEP/CORP, `Referrer-Policy: no-referrer`, SRI on scripts/styles/WASM, zero external runtime requests, non-root read-only Alpine nginx container.

## Quick start

Requirements: a Linux host with Docker Engine and Docker Compose v2, plus a reverse proxy that terminates TLS (see [Reverse proxy requirements](#reverse-proxy-requirements)).

```bash
git clone https://github.com/benerages/QuietQR.git
cd QuietQR
```

Create an internal Docker network (no egress to the internet) and attach your reverse proxy container:

```bash
docker network create --internal quietqr-proxy
docker network connect quietqr-proxy <reverse-proxy-container>
```

Choose **Option A** or **Option B** below, start the container, and point your reverse proxy at `http://quietqr:8080`.

### Option A: attested prebuilt image (default, recommended)

[`compose.yaml`](compose.yaml) uses the prebuilt, attested multi-arch image (`linux/amd64`, `linux/arm64`) from `ghcr.io/benerages/quietqr`, pinned by digest — so you can run `docker compose up -d` right away without building locally.

Every release image has passed Grype vulnerability scanning and is signed keyless via Sigstore using [GitHub Artifact Attestations](https://docs.github.com/en/actions/security-for-github-actions/using-artifact-attestations) (build provenance and per-platform SPDX SBOMs). The SPDX SBOM files are also attached directly to each GitHub Release.

Patch releases are also cut automatically: Renovate merges non-major dependency updates once all checks are green (major updates are merged by hand), and a weekly job on Monday releases a new patch version when main contains only dependency updates since the last release, or when the published image has fixable vulnerabilities (rated high or above) that a rebuild picks up. All checks must be green. Feature and fix releases are tagged by hand.

| Tag | Meaning |
|---|---|
| `x.y.z`, `x.y`, `latest` | Releases (git tags `vx.y.z`); `x.y` and `latest` only move forward |
| `sha-<commit>` | Release commit |

To verify the build provenance and SBOM attestations yourself (requires [GitHub CLI `gh`](https://cli.github.com/)):

```bash
gh attestation verify oci://ghcr.io/benerages/quietqr:latest --owner benerages
```

Or verify a specific pinned digest:

```bash
gh attestation verify oci://ghcr.io/benerages/quietqr@sha256:<digest> --owner benerages
```

### Option B: build from source

If you prefer building locally instead of pulling from GHCR, comment out `image:` in [`compose.yaml`](compose.yaml) and uncomment the `build:` block (`image: quietqr:local`). The multi-stage Docker build runs typecheck, unit tests, and `verify-dist` (SRI hashes, no inline scripts, no external resources); if anything fails, no image is produced.

```bash
docker compose build --pull
```

### Start

```bash
docker compose up -d
docker compose ps
```

Wait until the status becomes `healthy`.

### Reverse proxy on the host

If your reverse proxy runs directly on the host or uses `network_mode: host`, remove `networks:` from the service in [`compose.yaml`](compose.yaml) and bind localhost only (never `0.0.0.0`):

```yaml
    ports:
      - "127.0.0.1:18080:8080"
```

Then proxy to `http://127.0.0.1:18080`.

## Reverse proxy requirements

QuietQR speaks plain HTTP on port `8080` and sets all security headers itself except HSTS. Your reverse proxy must:

| Requirement | Why |
|---|---|
| Terminate TLS and redirect HTTP → HTTPS | The container serves plain HTTP internally |
| Set `Strict-Transport-Security` (HSTS) | Omitted by the container to avoid duplicate headers |
| Pass container headers through unchanged (do not override CSP or isolation headers) | Weakened or duplicate headers break Trusted Types or COOP/COEP |
| Do not rewrite response bodies (no script injection or HTML/JS minification) | Assets and `.wasm` are pinned by SRI hashes and rejected if modified |
| Allow `/assets/*.wasm` with `Content-Type: application/wasm` | Required by the in-browser readback check |
| Optionally restrict to `GET`/`HEAD` | The container already rejects other methods with `405` |

Not required: WebSockets, request bodies, sticky sessions, or cookies.

## After deployment

Replace `qr.example.com` with your hostname:

```bash
# Security headers (CSP, HSTS from proxy, nosniff, Permissions-Policy)
curl -sI https://qr.example.com/ | grep -iE 'content-security|strict-transport|x-content-type|permissions'

# Non-read methods rejected (expected: 405)
curl -s -o /dev/null -w '%{http_code}\n' -X POST https://qr.example.com/

# WebAssembly decoder MIME type (expected: application/wasm)
js=$(curl -s https://qr.example.com/ | grep -o 'assets/[^"]*\.js' | head -1)
wasm=$(curl -s "https://qr.example.com/$js" | grep -o '/assets/zxing_reader-[^"]*\.wasm' | head -1)
curl -sI "https://qr.example.com$wasm" | grep -i '^content-type'
```

Open the site in a browser, verify there are no CSP errors in the console, generate a test code, confirm the readback check passes, and scan it with a phone.

## Deployment checklist

- [ ] Image verified with `gh attestation verify` and deployed **by digest** (or built from a reviewed commit)
- [ ] Container healthy with `read_only`, `cap_drop: ALL`, `no-new-privileges`, and resource limits intact
- [ ] No public port bound (internal Docker network, or `127.0.0.1` only)
- [ ] TLS, HTTP → HTTPS redirect, and HSTS configured on the reverse proxy
- [ ] Reverse proxy forwards container security headers unmodified and does not rewrite bodies
- [ ] WAF/IPS rules allow `/assets/*.js` and `/assets/*.wasm`
- [ ] Rate limiting configured on the reverse proxy / WAF for public instances (not inside the container, where all traffic appears to come from the proxy IP)
- [ ] Reverse proxy access logs configured to strip query strings (and avoid retaining client IPs where not needed)
- [ ] Access restricted (access list / VPN) if intended for private use
- [ ] Post-deployment checks pass with zero browser console errors

See [`SECURITY.md`](SECURITY.md) for the full threat model, residual risks, and vulnerability reporting instructions.

## Development

Requires Node.js ≥ 22.12 (CI runs Node 26). Install dependencies without lifecycle scripts:

```bash
npm ci --ignore-scripts
```

| Command | Purpose |
|---|---|
| `npm run dev` | Local dev server on `http://127.0.0.1:5173` |
| `npm run lint` | Biome lint and format check |
| `npm run typecheck` | Strict TypeScript check (`src`, tooling, and E2E) |
| `npm test` | Unit and security-baseline tests (Vitest) |
| `npm run build` | Typecheck, production Vite build, and `scripts/verify-dist.mjs` |
| `npm run check` | Run lint, typecheck, unit tests, and build in one command |
| `npm run test:e2e` | Playwright E2E tests against the production build with real security headers |

For E2E tests, install Chromium (`npx playwright install chromium`) or point to an existing binary with `PW_CHROMIUM_PATH=/path/to/chromium npm run test:e2e`.

### Project layout

| Path | Description |
|---|---|
| `src/content/` | Content types, validation, and spec-compliant encoders |
| `src/qr/` | Vendored Nayuki QR encoder (SHA-256 verified) and Reed-Solomon codeword layout |
| `src/render/` | Design model, SVG rendering, contrast check, and logo placement |
| `src/logo/` | Magic-byte/header inspection and Canvas PNG re-encoding |
| `src/export/` | PNG rasteriser, standalone SVG writer, minimal vector PDF generator |
| `src/verify/` | SRI-pinned `zxing-wasm` readback verification and suggestions |
| `src/ui/`, `src/i18n/` | Vanilla TS Bento UI, English (`en`) and German (`de`) translations |
| `public/` | QuietQR SVG logo / favicon |
| `nginx/` | Unprivileged nginx config and strict security headers |
| `tests/`, `e2e/` | Vitest unit/security tests and Playwright E2E tests |
| `.github/workflows/ci.yml` | CI: lint, tests, audit, Grype scan, Syft SBOM, GitHub Artifact Attestations (Sigstore) |

## Support

If QuietQR is useful to you, you can support its maintenance:

<a href="https://buymeacoffee.com/benerages">
  <img src="https://img.shields.io/badge/Buy%20Me%20a%20Coffee-ffdc00?style=for-the-badge&logo=buy-me-a-coffee&logoColor=141212" alt="Buy Me a Coffee" />
</a>

## License

[MIT](LICENSE)

Third-party code shipped in the app:

- [QR Code generator library](https://www.nayuki.io/page/qr-code-generator-library) by Project Nayuki — MIT (vendored in `src/qr/vendor/`)
- [zxing-wasm](https://github.com/Sec-ant/zxing-wasm) — MIT; bundles [zxing-cpp](https://github.com/zxing-cpp/zxing-cpp) (Apache-2.0) and [zint](https://sourceforge.net/projects/zint/) (BSD-3-Clause)
