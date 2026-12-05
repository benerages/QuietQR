/**
 * Rücklese-Prüfung mit echtem zxing-wasm in Node: Die .wasm-Datei kommt aus
 * node_modules (wie im Browser vom eigenen Server), nie aus dem Netz.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { beforeAll, describe, expect, it } from 'vitest';
import { contentTypes } from '../src/content/index.ts';
import { encodeQr, type QrMatrix } from '../src/qr/encode.ts';
import { bytesEqual, initReader, type Pixels, readback } from '../src/verify/readback.ts';

const require = createRequire(import.meta.url);

/** Einfacher Rasterer nur für Tests: quadratische Module, Ruhezone 4. */
function rasterize(matrix: QrMatrix, ppm = 4, fg = 0, bg = 255, erase?: (x: number, y: number) => boolean): Pixels {
  const quiet = 4;
  const side = (matrix.size + 2 * quiet) * ppm;
  const data = new Uint8ClampedArray(side * side * 4);
  for (let py = 0; py < side; py++) {
    for (let px = 0; px < side; px++) {
      const x = Math.floor(px / ppm) - quiet;
      const y = Math.floor(py / ppm) - quiet;
      const dark = matrix.isDark(x, y) && !(erase?.(x, y) ?? false);
      const v = dark ? fg : bg;
      const i = (py * side + px) * 4;
      data[i] = v;
      data[i + 1] = v;
      data[i + 2] = v;
      data[i + 3] = 255;
    }
  }
  return { width: side, height: side, data };
}

function matrixOf(payload: string, ecc: 'L' | 'M' | 'Q' | 'H' = 'M'): QrMatrix {
  const r = encodeQr(payload, ecc);
  if (!r.ok) throw new Error('encode failed');
  return r.matrix;
}

describe('Rücklese-Prüfung (zxing-wasm)', () => {
  beforeAll(async () => {
    const wasm = readFileSync(require.resolve('zxing-wasm/reader/zxing_reader.wasm'));
    await initReader(wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength));
  });

  it.each([
    ['URL', 'https://example.ch/pfad?x=1&y=2'],
    ['Umlaute (UTF-8)', 'Grüezi mitenand – Zürich, Genève, Lugano'],
    ['Emoji', 'QuietQR \u{1F512}\u{1F30D}'],
    ['nur Ziffern (numerischer Modus)', '0123456789012345'],
    ['Grossbuchstaben (alphanumerischer Modus)', 'HTTPS://EXAMPLE.CH/ABC'],
    ['lang', 'x'.repeat(1500)],
  ])('liest %s exakt zurück', async (_name, payload) => {
    expect(await readback(rasterize(matrixOf(payload)), payload)).toEqual({ status: 'ok' });
  });

  it('liest alle Inhaltstypen mit Sonderzeichen exakt zurück', async () => {
    const wifi = contentTypes.wifi.encode({
      ssid: 'Café;Netz,"1"\\',
      security: 'wpa2',
      password: 'pa:ss;w,o"rd',
      hidden: true,
    });
    const vcard = contentTypes.vcard.encode({
      firstName: 'Anna;Maria',
      lastName: 'Müller, Dr.',
      org: 'Beispiel AG',
      mobile: '+41 79 123 45 67',
      email: 'anna@example.ch',
    });
    for (const result of [wifi, vcard]) {
      expect(result.ok).toBe(true);
      if (!result.ok) continue;
      expect(await readback(rasterize(matrixOf(result.payload)), result.payload)).toEqual({ status: 'ok' });
    }
  });

  it('meldet abweichenden Inhalt', async () => {
    expect(await readback(rasterize(matrixOf('https://example.ch/a')), 'https://example.ch/b')).toEqual({
      status: 'mismatch',
    });
  });

  it('meldet unlesbare Codes (zu wenig Kontrast)', async () => {
    expect(await readback(rasterize(matrixOf('https://example.ch/'), 4, 250, 255), 'https://example.ch/')).toEqual({
      status: 'not-found',
    });
  });

  it('akzeptiert invertierte Codes nicht (viele Handy-Scanner auch nicht)', async () => {
    expect(await readback(rasterize(matrixOf('https://example.ch/'), 4, 255, 0), 'https://example.ch/')).toEqual({
      status: 'not-found',
    });
  });

  it('meldet zerstörte Codes', async () => {
    const m = matrixOf('https://example.ch/zerstoert', 'L');
    const c = (m.size - 1) / 2;
    const erase = (x: number, y: number): boolean => Math.abs(x - c) < 6 && Math.abs(y - c) < 6;
    expect((await readback(rasterize(m, 4, 0, 255, erase), 'https://example.ch/zerstoert')).status).not.toBe('ok');
  });

  it('bytesEqual vergleicht exakt', () => {
    expect(bytesEqual(new Uint8Array([1, 2]), new Uint8Array([1, 2]))).toBe(true);
    expect(bytesEqual(new Uint8Array([1, 2]), new Uint8Array([1, 2, 3]))).toBe(false);
    expect(bytesEqual(new Uint8Array([1, 2]), new Uint8Array([1, 3]))).toBe(false);
  });
});
