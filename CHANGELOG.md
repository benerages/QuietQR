# Changelog

All notable changes to this project are documented in this file.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.1.0] - 2026-12-05

First public release.

### Added

- QR code generator that runs entirely in the browser; the server only serves static files.
- Content types: URL, plain text, Wi-Fi (WPA2, WPA2/WPA3 mixed, WPA3, open, hidden network), vCard 3.0, e-mail,
  SMS, phone number and geo location, with per-type validation and spec-compliant escaping.
- Design options: foreground and background colour with contrast and inversion warnings, module shapes, finder
  pattern shapes, quiet zone (minimum 4 modules), error correction L/M/Q/H.
- Logo embedding (PNG, JPEG, WebP): header checks before decoding, re-rendering as a new PNG without metadata, logo
  size limited by the error-correction budget, optional white plate; error correction H with a logo.
- Export as PNG (512–4096 px), SVG and PDF (print size 20–300 mm, own minimal PDF writer without metadata).
- Readback check with zxing-wasm before export; export is blocked if the code cannot be read back exactly.
- Hardened container: Alpine with the Alpine-maintained nginx, non-root, read-only, strict CSP with Trusted Types,
  SRI for all scripts, styles and the WebAssembly decoder.
- CI on GitHub Actions: lint, typecheck, unit and E2E tests, `npm audit`, container smoke test, Grype scan, Syft
  SBOM, multi-arch images (amd64, arm64) on GHCR with keyless cosign signatures and SBOM attestations.
- Documentation: README with deployment guide and checklist, SECURITY.md with threat model.

[Unreleased]: https://github.com/benerages/QuietQR/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/benerages/QuietQR/releases/tag/v0.1.0
