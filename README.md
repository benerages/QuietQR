# QuietQR

**Privacy-first, self-hosted QR code generator. Everything runs in your browser – no uploads, no tracking, no backend.**

QuietQR is a small static web app served by a hardened, read-only nginx container. QR encoding, logo processing,
export and the readback check all happen client-side. The server only delivers static files: it accepts no input,
no uploads and no images, stores nothing and sets no cookies.

> The user interface is currently available in German only.

## Features

- **Content types:** URL, plain text, Wi-Fi (WPA2, WPA2/WPA3 mixed, WPA3, open, hidden network), vCard 3.0, e-mail,
  SMS, phone number, geo location – each with strict validation and spec-compliant escaping.
- **Design:** foreground/background colour with contrast check (warns on low contrast and inverted codes), module
  shape (square, rounded, dots), finder pattern shape (square, rounded, circle), quiet zone of at least 4 modules,
  error correction L/M/Q/H.
- **Logo:** PNG, JPEG or WebP (max. 5 MB, max. 4096 × 4096 px; SVG is rejected). The image is decoded in the browser
  and re-rendered as a fresh PNG, which drops all metadata. Modules under the logo are left out rather than covered,
  and the logo size is limited by the error-correction budget, so the code stays readable. With a logo, error
  correction is always H. Optional white plate with or without margin.
- **Export:** PNG (512–4096 px, whole pixels per module), SVG and PDF (vector, print size 20–300 mm, own minimal PDF
  writer without metadata). File names are fixed patterns such as `quietqr-url-1024px.png` and never contain the
  QR content.
- **Readback check:** every code is decoded again in the browser with zxing-wasm and compared byte by byte with the
  intended content. If the code cannot be read or differs, a clear warning with suggestions is shown and export is
  blocked. If the decoder cannot be loaded, export stays possible with a warning – test the code with a phone then.
- **No tracking, no storage:** no cookies, no `localStorage`, no pre-filling via URL parameters, no external
  resources (no CDNs, fonts or telemetry).
- Accessible, responsive, dark mode.

## Quick start

Requirements: a Linux host with Docker Engine and Docker Compose v2, and a reverse proxy that terminates TLS
(any proxy works – see [Reverse proxy requirements](#reverse-proxy-requirements)).

```bash
git clone https://github.com/benerages/QuietQR.git
cd QuietQR
```

Create an internal Docker network and attach your reverse proxy container to it. `--internal` means the network
has no route to the internet; QuietQR needs no egress.

```bash
docker network create --internal quietqr-proxy
```

```bash
docker network connect quietqr-proxy <reverse-proxy-container>
```

Then choose **one** of the two options below, start the container and point your reverse proxy at
`http://quietqr:8080`.

### Option A: signed prebuilt image (recommended)

CI publishes multi-arch images (`linux/amd64`, `linux/arm64`) to `ghcr.io/benerages/quietqr`. Every published image
has passed the vulnerability scan and is signed keyless with [cosign](https://github.com/sigstore/cosign); an SPDX
SBOM per platform is attached as a signed attestation.

| Tag | Meaning |
|---|---|
| `x.y.z`, `x.y`, `latest` | releases (git tags `vx.y.z`) |
| `edge` | latest commit on `main` |
| `sha-<commit>` | a specific commit |

Release notes: [CHANGELOG.md](CHANGELOG.md).

Verify the signature and take the digest from the verified result (requires `cosign` and `jq`):

```bash
cosign verify ghcr.io/benerages/quietqr:edge \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com \
  --certificate-identity-regexp '^https://github\.com/benerages/QuietQR/\.github/workflows/ci\.yml@refs/(heads/main|tags/v[0-9]+\.[0-9]+\.[0-9]+)$' \
  | jq -r '.[0].critical.image["docker-manifest-digest"]'
```

In `compose.yaml`, enable `image: ghcr.io/benerages/quietqr@sha256:<digest>` with that digest and remove the
`build:` block and the `image: quietqr:local` line. Always deploy **by digest**: a tag can move, a digest cannot.

Optionally inspect the SBOM attestation:

```bash
cosign verify-attestation --type spdxjson ghcr.io/benerages/quietqr@sha256:<digest> \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com \
  --certificate-identity-regexp '^https://github\.com/benerages/QuietQR/\.github/workflows/ci\.yml@refs/(heads/main|tags/v[0-9]+\.[0-9]+\.[0-9]+)$' \
  > /dev/null && echo "SBOM attestation verified"
```

### Option B: build from source

`compose.yaml` builds the image by default. The build runs typecheck, unit tests and a check of the build output
(SRI hashes, no inline scripts, no external resources); if anything fails, no image is produced. Base images are
pinned by digest.

```bash
docker compose build --pull
```

### Start

```bash
docker compose up -d
```

```bash
docker compose ps
```

The status must become `healthy`.

### Reverse proxy runs on the host

If your reverse proxy is not a container on the same Docker host, or uses `network_mode: host`, it cannot reach the
internal network. In `compose.yaml`, remove the service's `networks:` section and use the commented `ports:` entry,
which binds to localhost only (never to `0.0.0.0`):

```yaml
    ports:
      - "127.0.0.1:18080:8080"
```

The proxy target is then `http://127.0.0.1:18080`.

## Reverse proxy requirements

The container speaks plain HTTP on port 8080 and sets all security headers itself – except HSTS. Your reverse proxy
must:

| Requirement | Why |
|---|---|
| Terminate TLS and redirect HTTP to HTTPS | the container has no TLS |
| Set `Strict-Transport-Security` | the container deliberately does not set HSTS, to avoid duplicates |
| Pass the container's headers through unchanged; do **not** add or replace `Content-Security-Policy` or the other security headers | duplicate or weaker headers break the app or the isolation (COOP/COEP, Trusted Types) |
| Not rewrite response bodies (no script injection, minification, "optimisation" features) | all scripts and the `.wasm` file are pinned by SRI hashes; modified files are rejected by the browser |
| Serve `.wasm` unmodified and not block it in a WAF | the readback check loads `/assets/*.wasm` with `Content-Type: application/wasm` |
| Allow `GET` and `HEAD` only (optional) | the container answers everything else with `405` anyway |

Not needed: WebSockets, request bodies, sticky sessions, cookies.

Recommended where available: an access list if the generator is for internal use only, basic rate limiting, and
privacy-friendly proxy logs. The container's own access log contains no IP addresses, user agents, referrers or
query strings.

## After deployment

Replace `qr.example.com` with your hostname.

Security headers (CSP, HSTS from the proxy, nosniff, Permissions-Policy):

```bash
curl -sI https://qr.example.com/ | grep -iE 'content-security|strict-transport|x-content-type|permissions'
```

Only read methods are accepted (expected: `405`):

```bash
curl -s -o /dev/null -w '%{http_code}\n' -X POST https://qr.example.com/
```

The WebAssembly decoder is served with the right type (expected: `application/wasm`):

```bash
js=$(curl -s https://qr.example.com/ | grep -o 'assets/[^"]*\.js' | head -1)
wasm=$(curl -s "https://qr.example.com/$js" | grep -o '/assets/zxing_reader-[^"]*\.wasm' | head -1)
curl -sI "https://qr.example.com$wasm" | grep -i '^content-type'
```

Then open the site in a browser: the browser console must show no CSP errors, and the export panel must report
that the readback check passed. Scan a test code with a phone.

## Deployment checklist

- [ ] Image verified with `cosign verify` and deployed **by digest** (or built from a reviewed commit)
- [ ] Container healthy; `read_only`, `cap_drop: ALL`, `no-new-privileges` and resource limits unchanged
- [ ] No port published, or bound to `127.0.0.1` only
- [ ] Internal network created with `--internal`; only the reverse proxy is attached
- [ ] TLS, HTTP→HTTPS redirect and HSTS configured on the reverse proxy
- [ ] Reverse proxy does not add, replace or remove the container's security headers and does not rewrite bodies
- [ ] WAF/IPS rules do not block `/assets/*.js` or `/assets/*.wasm`
- [ ] Access restricted (access list or VPN) if the generator is not meant to be public
- [ ] Checks from [After deployment](#after-deployment) pass; no CSP errors in the browser console
- [ ] Image updates planned (watch releases or the `edge` tag; Renovate keeps base images current in this repository)

See [SECURITY.md](SECURITY.md) for the threat model, residual risks and how to report a vulnerability.

## Development

Requirements: Node.js ≥ 22.12 (CI uses Node 26).

```bash
npm ci --ignore-scripts
```

| Command | Purpose |
|---|---|
| `npm run dev` | dev server on http://127.0.0.1:5173 |
| `npm run lint` | Biome lint and format check |
| `npm run typecheck` | TypeScript (strict) for app, tooling and E2E tests |
| `npm test` | unit tests (Vitest) |
| `npm run build` | production build plus `scripts/verify-dist.mjs` (SRI, no inline scripts, no external resources) |
| `npm run test:e2e` | Playwright E2E tests against the production build with the real security headers, incl. readback |

E2E tests need Chromium for Playwright (`npx playwright install chromium`), or an existing Chromium via
`PW_CHROMIUM_PATH=/path/to/chromium npm run test:e2e`.

Project layout:

| Path | Content |
|---|---|
| `src/content/` | content types, validation and encoding |
| `src/qr/` | QR encoder (vendored Nayuki qrcodegen) and codeword layout |
| `src/render/` | design model, SVG rendering, logo placement |
| `src/logo/` | logo header inspection and re-encoding |
| `src/export/` | PNG, SVG and PDF export |
| `src/verify/` | readback check with zxing-wasm |
| `src/ui/`, `src/i18n/` | user interface and texts |
| `nginx/` | nginx configuration and security headers |
| `tests/`, `e2e/` | unit tests (incl. security baseline) and E2E tests |
| `.github/workflows/ci.yml` | CI: lint, tests, audit, image scan, SBOM, signing |

Dependencies are kept to a minimum: the only runtime dependency is `zxing-wasm`; everything else is a dev dependency
pinned to an exact version. Install scripts are never run.

## License

[MIT](LICENSE).

Third-party code shipped in the app:

- [QR Code generator library](https://www.nayuki.io/page/qr-code-generator-library) by Project Nayuki – MIT
  (vendored in `src/qr/vendor/`)
- [zxing-wasm](https://github.com/Sec-ant/zxing-wasm) – MIT; contains [zxing-cpp](https://github.com/zxing-cpp/zxing-cpp)
  (Apache License 2.0) and [zint](https://sourceforge.net/projects/zint/) (BSD 3-Clause)
