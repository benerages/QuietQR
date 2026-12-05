import { describe, expect, it } from 'vitest';
import { encodeQr, isWellFormed, maxBytesByEcc } from '../src/qr/encode.ts';
import { qrcodegen } from '../src/qr/vendor/qrcodegen.ts';

describe('QR-Kern', () => {
  it('erzeugt eine Matrix mit passender Version und Grösse', () => {
    const result = encodeQr('https://example.ch/', 'M');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.matrix.size).toBe(result.matrix.version * 4 + 17);
    // Positionsmarker oben links: 7×7-Ring
    expect(result.matrix.isDark(0, 0)).toBe(true);
    expect(result.matrix.isDark(1, 1)).toBe(false);
    expect(result.matrix.isDark(3, 3)).toBe(true);
    expect(result.matrix.isDark(-1, 0)).toBe(false);
  });

  it('kodiert UTF-8 korrekt: kein BOM, Emojis als 4 Byte (Fehler des Altprojekts)', () => {
    for (const text of ['ä', '😀', '\u0080', 'ࠀ']) {
      const segments = qrcodegen.QrSegment.makeSegments(text);
      const bytes = segments[0]?.getData() ?? [];
      // Bits zu Bytes zusammensetzen
      const packed: number[] = [];
      for (let i = 0; i < bytes.length; i += 8) packed.push(bytes.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));
      expect(packed, text).toEqual([...new TextEncoder().encode(text)]);
    }
  });

  it('meldet zu lange Inhalte mit Byte-Angaben', () => {
    const result = encodeQr('ü'.repeat(1000), 'H');
    expect(result).toEqual({ ok: false, reason: 'too-long', bytes: 2000, maxBytes: maxBytesByEcc.H });
  });

  it('erkennt ungepaarte Surrogate', () => {
    expect(isWellFormed('a\uD800b')).toBe(false);
    expect(isWellFormed('😀')).toBe(true);
    expect(encodeQr('a\uDC00', 'M')).toEqual({ ok: false, reason: 'invalid-text' });
  });

  it('meldet leeren Inhalt', () => {
    expect(encodeQr('', 'M')).toEqual({ ok: false, reason: 'empty' });
  });

  it('erhöht die Fehlerkorrektur nur, wenn die Version gleich bleibt', () => {
    const low = encodeQr('A', 'L');
    expect(low.ok && low.matrix.ecc).toBe('H');
    expect(low.ok && low.matrix.version).toBe(1);
  });
});
