# Security

## Reporting a vulnerability

Please report vulnerabilities **privately** via GitHub: *Security* tab → *Report a vulnerability*
([private vulnerability reporting](https://docs.github.com/en/code-security/security-advisories/guidance-on-reporting-and-writing-information-about-vulnerabilities/privately-reporting-a-security-vulnerability)).
Do not open a public issue for security problems.

Please include the affected version or image digest, steps to reproduce and the impact you expect. You will get a
response as soon as possible; fixes are released as a new image and noted in the advisory.

## Supported versions

| Version | Supported |
|---|---|
| latest release (`latest`, `x.y.z`) | yes |
| older releases | no – update to the latest release |

A weekly job checks the published image with Grype. If a rebuild would fix a vulnerability rated high or above, or if
main contains only dependency updates, it releases a new patch version automatically (only with all checks green).

## Security design in brief

- **No backend.** The server delivers static files only and accepts no data: only `GET`/`HEAD`, request bodies
  limited to 1 KB, no cookies, no sessions, no database. QR encoding, logo processing, export and readback run in the
  browser.
- **Nothing leaves the browser.** No storage (`localStorage`, cookies), no pre-filling via URL, no external
  resources, no telemetry. `connect-src 'self'` allows exactly one request: the app's own WebAssembly decoder.
- **Strict browser policy.** CSP with `default-src 'none'`, no `unsafe-inline`/`unsafe-eval` (only
  `wasm-unsafe-eval` for the decoder), Trusted Types with no policy allowed (every HTML sink throws), COOP/COEP/CORP,
  `frame-ancestors 'none'`, `Referrer-Policy: no-referrer`, a Permissions-Policy that disables all device features.
  Scripts, styles and the `.wasm` file are pinned by SRI hashes.
- **Hardened container.** Alpine with the Alpine-maintained nginx package, running as UID 101, read-only root filesystem, only `/tmp` as tmpfs
  (`noexec`), all capabilities dropped, `no-new-privileges`, CPU/memory/PID limits, no published port, internal
  network without egress, no shell in the healthcheck, no version in headers.
- **Supply chain.** One runtime dependency (`zxing-wasm`); the QR encoder is vendored and its hash is checked in a
  test. Exact versions, lockfile, `npm ci --ignore-scripts`. CI: lint, typecheck, tests, `npm audit`,
  `npm audit signatures`, Grype scan, Syft SBOM, Sigstore keyless build-provenance and SBOM attestations (GitHub Artifact
  Attestations). Actions and base images are pinned by commit SHA and digest; Renovate updates them after a 3-day waiting
  period (security fixes immediately) and merges non-major updates itself once all checks are green; major updates are
  merged by hand.

## Threat model

### Assets

1. **User input** – the QR content: URLs, Wi-Fi passwords, contact data, phone numbers, locations.
2. **Logo images** uploaded by the user, including their metadata (EXIF, GPS).
3. **Integrity of the generated code** – a code that decodes to something other than what the user entered (for
   example a different URL) is a phishing vector.
4. **Integrity of the delivered app** – a manipulated script could exfiltrate input or generate wrong codes.
5. **The host** running the container.

### Trust boundaries

- Browser ↔ server: the server is trusted only to deliver the intended static files; it never receives user data.
- User-supplied logo file → browser decoding pipeline (untrusted input).
- Build and release pipeline: npm registry, Docker Hub base images, GitHub Actions, Sigstore.
- Reverse proxy (operated by you) between the user and the container.

### Threats and mitigations

| # | Threat | Mitigation |
|---|---|---|
| T1 | User input leaks to the server, the proxy or third parties | No backend and no requests containing user data; no URL parameters, so input never appears in URLs, logs or browser history; `no-referrer`; no external resources; no storage; container access log without IPs, user agents or query strings |
| T2 | Cross-site scripting / DOM injection | No `innerHTML` or `eval`, output only through safe DOM APIs; Trusted Types `'none'`; CSP without inline scripts; no user content is ever rendered as HTML |
| T3 | Malicious logo file (decompression bomb, polyglot, SVG with script, parser exploit) | Format detected by magic bytes; max. 5 MB; dimensions (max. 4096 × 4096) read from the header **before** decoding; SVG rejected; decoded via `createImageBitmap` and re-rendered as a new PNG (max. 1024 px), which also drops all metadata; only this PNG is embedded, never the original file or external references |
| T4 | Generated code decodes to something else, or not at all | Every code is decoded again in the browser (zxing-wasm) and compared byte by byte with the intended content; on failure the export is blocked; contrast and inversion warnings; logo size limited by the error-correction budget |
| T5 | Deceptive or dangerous content in the code | Scheme allowlist (`https`, `http`, `mailto`, `tel`, `sms`, `geo`, `WIFI`); control and bidi characters rejected; warning for internationalised domain names (shows the punycode form); spec-compliant escaping for Wi-Fi and vCard |
| T6 | Exported files leak information | PDF without info dictionary or metadata; PNG/SVG generated from scratch; file names from a fixed pattern and character allowlist, never from the content |
| T7 | Manipulated files on the way (proxy, cache, compromised mirror) | SRI on scripts, styles and the `.wasm` file; `verify-dist` fails the build on inline scripts, external resources, missing hashes or `.gz` files that differ from their originals |
| T8 | Compromised dependency or build step | Minimal dependencies, exact versions, lockfile, install scripts disabled; decoder `.wasm` self-hosted with SRI (the default CDN download is removed from the bundle, and the build fails if that code changes); registry signatures checked; actions pinned by SHA; Renovate waiting period; least-privilege workflow permissions; no build cache shared between jobs |
| T9 | Tampered or unverified image deployed | Release images are attested keyless via Sigstore (GitHub Artifact Attestations for SLSA build provenance and SPDX SBOMs) only after the vulnerability scan passes; deploy by verified digest |
| T10 | Container compromise or breakout | Non-root, read-only, all capabilities dropped, `no-new-privileges`, `noexec` tmpfs, resource limits, no egress (internal network), no shell-based entrypoint scripts |
| T11 | Denial of service against the container | Only static files; small header and body buffers, short timeouts, `GET`/`HEAD` only; CPU, memory and PID limits; heavy work runs client-side |
| T12 | Clickjacking and cross-origin attacks | `frame-ancestors 'none'`, `X-Frame-Options: DENY`, COOP/COEP/CORP, `Origin-Agent-Cluster` |

### Residual risks

- **The QR code itself is not secret.** A Wi-Fi code contains the password in plain text; anyone who can see or
  photograph the code can read it.
- **The user's device is trusted.** Malware or browser extensions can read what is typed.
- **Different scanners behave differently.** The readback uses one decoder (zxing). Some scanners guess the
  character set of non-ASCII text (no ECI segments are written), some struggle with round finder patterns
  combined with a logo, and on QR versions with a central alignment pattern (7–13, 21–27, 35–40) a centered logo
  removes that central pattern (leaving the remaining alignment patterns intact). Test important codes with real
  devices, especially when printing on curved surfaces.
- **Readback can be unavailable.** If the decoder cannot be loaded (for example because a proxy changed the CSP or
  blocked the `.wasm` file), export is allowed with a warning and the code is unverified. Errors *during* the check
  (rasterizing or decoding) keep export blocked.
- **Large PNG exports are checked downscaled.** For 2048 and 4096 px exports, the readback runs on a copy reduced to
  at most 1024 px to keep the page responsive; the exported file itself is unchanged.
- **The reverse proxy is outside this project.** TLS, HSTS, access control and its logs (which contain IP addresses
  and paths, but no user content) depend on your configuration. A proxy that adds or replaces headers can weaken
  the policy.
- **Browser image decoders.** Logo files are decoded by the browser; vulnerabilities in its image codecs are outside
  this project's control. The size and dimension checks reduce, but do not remove, that risk. Keep browsers updated.
- **`wasm-unsafe-eval`** is required in the CSP to compile the decoder. It does not allow JavaScript `eval`.
- **Third-party trust.** npm, Docker Hub base image maintainers, GitHub Actions, Grype/Syft and Sigstore are trusted
  parts of the supply chain. The scan fails only for high/critical vulnerabilities **with an available fix**;
  unfixed findings are reported but do not block.
- **Dependency updates are merged without review.** Renovate merges minor, patch and digest updates automatically
  when CI passes, and they are released the following Monday. A compromised release that passes the 3-day waiting
  period, the tests, `npm audit` and the image scan would ship without a person looking at it. Install scripts stay
  disabled, and major updates always need a manual merge.
- **Mutable tags.** A tag such as `latest` can briefly point to an image that was pushed but not yet attested (for
  example if the post-push scan fails). Always run `gh attestation verify` and deploy by digest.

### Out of scope

The reverse proxy, WAF and firewall configuration, host hardening, and end-user devices. See the deployment
checklist in the [README](README.md#deployment-checklist) for the settings this project relies on.
