import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const UPSTREAM_SHA256 = '239c01a99206650266402e8fe5dd34739e7d4e7190df215412fa0d3e2365afa2';
const HEADER = '// @ts-nocheck -- quietqr:';
const TRAILER = '\n// --- quietqr: Anhang (ES-Modul-Export) ---\nexport { qrcodegen };\n';

describe('Fremdcode Nayuki qrcodegen', () => {
  const file = readFileSync(new URL('../src/qr/vendor/qrcodegen.ts', import.meta.url), 'utf8');

  it('beginnt mit genau der dokumentierten Kopfzeile', () => {
    expect(file.startsWith(HEADER)).toBe(true);
  });

  it('endet mit genau dem dokumentierten Anhang', () => {
    expect(file.endsWith(TRAILER)).toBe(true);
  });

  it('ist sonst unverändert gegenüber dem geprüften Upstream-Stand', () => {
    const original = file.slice(file.indexOf('\n') + 1, file.length - TRAILER.length);
    const hash = createHash('sha256').update(original, 'utf8').digest('hex');
    expect(hash).toBe(UPSTREAM_SHA256);
  });
});
