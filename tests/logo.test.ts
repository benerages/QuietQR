import { describe, expect, it } from 'vitest';
import { detectFormat, inspectImage, LOGO_MAX_BYTES, normalizedSize } from '../src/logo/inspect.ts';
import { damageOfRect, sizeOfVersion } from '../src/qr/codewords.ts';
import { encodeQr } from '../src/qr/encode.ts';
import { type Design, defaultDesign } from '../src/render/design.ts';
import { encodeForDesign } from '../src/render/encode-design.ts';
import {
  allowedDamage,
  clampLogoArea,
  effectiveEcc,
  fitLogo,
  inBox,
  LOGO_AREA_MAX,
  LOGO_AREA_MIN,
  logoPlates,
  maxLogoSide,
  minVersionForLogo,
  placeLogo,
} from '../src/render/logo-layout.ts';
import { buildSvgModel, isPngDataUrl, type LogoImage } from '../src/render/svg-model.ts';

// ---------------------------------------------------------------------------
// Testdaten: minimale Header, wie sie in echten Dateien vorkommen.
// ---------------------------------------------------------------------------

const bytes = (...parts: (number[] | string)[]): Uint8Array =>
  new Uint8Array(parts.flatMap((p) => (typeof p === 'string' ? [...p].map((c) => c.charCodeAt(0)) : p)));
const u32be = (v: number): number[] => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255];
const u16be = (v: number): number[] => [(v >>> 8) & 255, v & 255];

function png(width: number, height: number): Uint8Array {
  return bytes(
    [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
    u32be(13),
    'IHDR',
    u32be(width),
    u32be(height),
    [8, 6, 0, 0, 0],
    [0, 0, 0, 0],
  );
}

function jpeg(width: number, height: number, sof = 0xc0): Uint8Array {
  return bytes(
    [0xff, 0xd8],
    [0xff, 0xe0],
    u16be(16),
    'JFIF',
    [0, 1, 1, 0, 0, 1, 0, 1, 0, 0],
    [0xff, 0xff, 0xff], // Füllbytes vor dem nächsten Marker sind erlaubt
    [0xdb],
    u16be(4),
    [0, 0],
    [0xff, sof],
    u16be(17),
    [8],
    u16be(height),
    u16be(width),
    [3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1],
    [0xff, 0xda],
    u16be(8),
    [1, 1, 0, 0, 0x3f, 0],
  );
}

function riff(chunk: string, payload: number[]): Uint8Array {
  return bytes('RIFF', [0, 0, 0, 0], 'WEBP', chunk, [0, 0, 0, 0], payload);
}

const webpLossy = (w: number, h: number): Uint8Array =>
  riff('VP8 ', [0, 0, 0, 0x9d, 0x01, 0x2a, w & 255, (w >> 8) & 0x3f, h & 255, (h >> 8) & 0x3f]);

function webpLossless(w: number, h: number): Uint8Array {
  const bits = ((w - 1) & 0x3fff) | (((h - 1) & 0x3fff) << 14);
  return riff('VP8L', [0x2f, bits & 255, (bits >>> 8) & 255, (bits >>> 16) & 255, (bits >>> 24) & 255]);
}

const webpExtended = (w: number, h: number): Uint8Array =>
  riff('VP8X', [
    0x10,
    0,
    0,
    0,
    (w - 1) & 255,
    ((w - 1) >> 8) & 255,
    ((w - 1) >> 16) & 255,
    (h - 1) & 255,
    ((h - 1) >> 8) & 255,
    ((h - 1) >> 16) & 255,
  ]);

describe('Logo: Format per Magic Bytes', () => {
  it.each([
    ['PNG', png(300, 200), 'png', 300, 200],
    ['JPEG baseline', jpeg(640, 480), 'jpeg', 640, 480],
    ['JPEG progressiv', jpeg(800, 600, 0xc2), 'jpeg', 800, 600],
    ['WebP verlustbehaftet', webpLossy(512, 256), 'webp', 512, 256],
    ['WebP verlustfrei', webpLossless(4096, 1), 'webp', 4096, 1],
    ['WebP erweitert', webpExtended(1000, 1500), 'webp', 1000, 1500],
  ])('%s wird erkannt und vermessen', (_name, data, format, width, height) => {
    expect(inspectImage(data)).toEqual({ ok: true, format, width, height });
  });

  it.each([
    ['SVG', '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'],
    ['SVG mit BOM und Leerraum', '\uFEFF \n\t<svg/>'],
    ['XML-Deklaration', '<?xml version="1.0"?><svg/>'],
    ['HTML', '<!doctype html><html></html>'],
  ])('%s wird als SVG/Markup abgelehnt', (_name, text) => {
    const data = new TextEncoder().encode(text);
    expect(inspectImage(data)).toEqual({ ok: false, error: 'svg' });
  });

  it.each([
    ['GIF', bytes('GIF89a', [1, 0, 1, 0, 0, 0, 0])],
    ['BMP', bytes('BM', new Array(30).fill(0))],
    ['PDF', bytes('%PDF-1.7\n')],
    ['ZIP', bytes([0x50, 0x4b, 3, 4], new Array(30).fill(0))],
    ['SVGZ (gzip)', bytes([0x1f, 0x8b, 8, 0], new Array(30).fill(0))],
    ['AVIF/HEIC', bytes([0, 0, 0, 0x1c], 'ftypavif', new Array(20).fill(0))],
    ['RIFF ohne WEBP (AVI)', bytes('RIFF', [0, 0, 0, 0], 'AVI LIST', new Array(20).fill(0))],
  ])('%s wird als nicht unterstützt abgelehnt', (_name, data) => {
    expect(inspectImage(data)).toEqual({ ok: false, error: 'unsupported' });
  });

  it('ignoriert Dateiname und MIME-Typ – nur der Inhalt zählt', () => {
    // Ein SVG mit PNG-Signatur gibt es nicht: Die Signatur ist binär.
    expect(detectFormat(new TextEncoder().encode('\x89PNG<svg/>'))).toBeNull();
  });

  it('lehnt leere und zu grosse Dateien vor der Analyse ab', () => {
    expect(inspectImage(new Uint8Array())).toEqual({ ok: false, error: 'empty' });
    const big = new Uint8Array(LOGO_MAX_BYTES + 1);
    big.set(png(10, 10));
    expect(inspectImage(big)).toEqual({ ok: false, error: 'too-large' });
    const limit = new Uint8Array(LOGO_MAX_BYTES);
    limit.set(png(10, 10));
    expect(inspectImage(limit).ok).toBe(true);
  });

  it.each([
    ['PNG zu breit', png(4097, 10)],
    ['PNG zu hoch', png(10, 4097)],
    ['PNG mit 2^32-1 Pixeln', png(0xffffffff, 0xffffffff)],
    ['JPEG zu gross', jpeg(65535, 65535)],
    ['WebP verlustfrei zu gross', webpLossless(16384, 16384)],
    ['WebP erweitert zu gross', webpExtended(16777216, 2)],
  ])('%s: Abmessungen werden vor dem Dekodieren abgelehnt', (_name, data) => {
    expect(inspectImage(data)).toEqual({ ok: false, error: 'dimensions' });
  });

  it.each([
    ['PNG abgeschnitten', png(10, 10).slice(0, 20)],
    [
      'PNG ohne IHDR zuerst',
      bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], u32be(13), 'tEXt', new Array(17).fill(0)),
    ],
    ['PNG mit Breite 0', png(0, 10)],
    ['JPEG ohne SOF vor SOS', bytes([0xff, 0xd8, 0xff, 0xda], u16be(8), [1, 1, 0, 0, 0x3f, 0])],
    ['JPEG mit Höhe 0 (DNL)', jpeg(100, 0)],
    ['JPEG abgeschnitten', jpeg(100, 100).slice(0, 30)],
    ['JPEG mit Segmentlänge 0', bytes([0xff, 0xd8, 0xff, 0xe1], u16be(0), new Array(10).fill(0))],
    ['JPEG ohne Marker-Präfix', bytes([0xff, 0xd8, 0xff, 0xe0], u16be(4), [0, 0], [0x12, 0x34])],
    ['WebP VP8 ohne Startcode', riff('VP8 ', [0, 0, 0, 0, 0, 0, 10, 0, 10, 0])],
    ['WebP VP8L ohne Signatur', riff('VP8L', [0x00, 0, 0, 0, 0])],
    ['WebP mit unbekanntem Chunk', riff('ABCD', new Array(10).fill(0))],
  ])('%s gilt als ungültig', (_name, data) => {
    expect(inspectImage(data)).toEqual({ ok: false, error: 'invalid' });
  });
});

describe('Logo: Normalisierung', () => {
  it('verkleinert auf höchstens 1024 px, vergrössert nie', () => {
    expect(normalizedSize(4096, 2048)).toEqual({ width: 1024, height: 512 });
    expect(normalizedSize(300, 4000)).toEqual({ width: 77, height: 1024 });
    expect(normalizedSize(64, 32)).toEqual({ width: 64, height: 32 });
    expect(normalizedSize(4096, 1)).toEqual({ width: 1024, height: 1 });
  });
});

// ---------------------------------------------------------------------------
// Geometrie und Fehlerkorrektur-Budget
// ---------------------------------------------------------------------------

describe('Logo: Platzierung', () => {
  it('Fläche wird auf den erlaubten Bereich begrenzt', () => {
    expect(clampLogoArea(1)).toBe(LOGO_AREA_MIN);
    expect(clampLogoArea(99)).toBe(LOGO_AREA_MAX);
    expect(clampLogoArea(Number.NaN)).toBeGreaterThanOrEqual(LOGO_AREA_MIN);
  });

  it('mit Logo gilt immer Fehlerkorrektur H', () => {
    expect(effectiveEcc('L', true)).toBe('H');
    expect(effectiveEcc('M', false)).toBe('M');
  });

  const aspects = [1, 2, 0.5, 3, 1 / 3, 10, 0.05];
  const areas = [LOGO_AREA_MIN, 12, LOGO_AREA_MAX];

  it('Aussparung ist zentriert, ungerade, frei von Strukturelementen und im Budget – alle Versionen', () => {
    for (let version = 1; version <= 40; version++) {
      const size = sizeOfVersion(version);
      for (const area of areas) {
        for (const aspect of aspects) {
          const placement = placeLogo(version, 'H', area, aspect);
          if (placement === null) continue;
          const { box } = placement;
          const where = `v${version} a${area} r${aspect}`;
          expect(box.width % 2, where).toBe(1);
          expect(box.height % 2, where).toBe(1);
          expect(box.x * 2 + box.width, where).toBe(size);
          expect(box.y * 2 + box.height, where).toBe(size);
          expect(box.x, where).toBeGreaterThanOrEqual(9);
          expect(box.y, where).toBeGreaterThanOrEqual(9);
          expect(Math.max(box.width, box.height), where).toBeLessThanOrEqual(maxLogoSide(size));
          expect(placement.areaPercent, where).toBeLessThanOrEqual(area + 1e-9);
          const damage = damageOfRect(version, 'H', box);
          expect(damage.worstBlock, where).toBeLessThanOrEqual(allowedDamage(damage.capacity));
        }
      }
    }
  });

  it('ab der Mindestversion findet sich immer ein Platz für das Logo', () => {
    for (const area of areas) {
      for (const aspect of [1, 2, 0.5]) {
        for (let version = minVersionForLogo(area, aspect); version <= 40; version++) {
          expect(placeLogo(version, 'H', area, aspect), `v${version} a${area}`).not.toBeNull();
        }
      }
    }
  });

  it('Mindestversion wächst mit der gewünschten Fläche', () => {
    let previous = 0;
    for (let area = LOGO_AREA_MIN; area <= LOGO_AREA_MAX; area++) {
      const version = minVersionForLogo(area, 1);
      expect(version).toBeGreaterThanOrEqual(previous);
      previous = version;
    }
  });

  it('markiert verkleinerte Logos', () => {
    // Version 13-H hat eine für Logos ungünstige Blockaufteilung.
    const placement = placeLogo(13, 'H', LOGO_AREA_MAX, 1);
    expect(placement?.reduced).toBe(true);
  });

  it('fitLogo: Bild vollständig sichtbar und zentriert', () => {
    const box = { x: 10, y: 10, width: 11, height: 11 };
    expect(fitLogo(box, 2, 0.5)).toEqual({ x: 10.5, y: 13, width: 10, height: 5 });
    expect(fitLogo(box, 0.5, 1)).toEqual({ x: 13.25, y: 11, width: 4.5, height: 9 });
    expect(inBox(box, 10, 10)).toBe(true);
    expect(inBox(box, 21, 10)).toBe(false);
    expect(inBox(null, 10, 10)).toBe(false);
  });
});

describe('Logo: Kodierung mit Gestaltung', () => {
  const design: Design = { ...defaultDesign, ecc: 'L', logoArea: LOGO_AREA_MAX };

  it('ohne Logo bleibt die gewählte Stufe', () => {
    const result = encodeForDesign('https://example.ch/', design, null);
    expect(result.requestedEcc).toBe('L');
    expect(result.enlargedForLogo).toBe(false);
  });

  it('mit Logo: Stufe H und genügend grosse Version', () => {
    const result = encodeForDesign('https://example.ch/', design, 1);
    expect(result.requestedEcc).toBe('H');
    expect(result.qr.ok && result.qr.matrix.ecc).toBe('H');
    expect(result.qr.ok && result.qr.matrix.version).toBeGreaterThanOrEqual(minVersionForLogo(LOGO_AREA_MAX, 1));
    expect(result.enlargedForLogo).toBe(true);
  });

  it('weicht ungünstigen Versionen aus, wenn das Logo dadurch deutlich grösser wird', () => {
    // Inhalt suchen, der mit H genau Version 13 braucht.
    let payload = '';
    for (let n = 1; n < 1000; n++) {
      const candidate = 'a'.repeat(n);
      const r = encodeQr(candidate, 'H');
      if (r.ok && r.matrix.version === 13) {
        payload = candidate;
        break;
      }
    }
    expect(payload).not.toBe('');
    const result = encodeForDesign(payload, design, 1);
    expect(result.qr.ok).toBe(true);
    if (!result.qr.ok) return;
    expect(result.qr.matrix.version).toBeGreaterThan(13);
    expect(result.qr.matrix.version).toBeLessThanOrEqual(15);
    const chosen = placeLogo(result.qr.matrix.version, 'H', LOGO_AREA_MAX, 1);
    const at13 = placeLogo(13, 'H', LOGO_AREA_MAX, 1);
    expect(chosen?.areaPercent ?? 0).toBeGreaterThan((at13?.areaPercent ?? 0) * 1.25);
  });

  it('wird nie kleiner als ohne Logo nötig und meldet zu lange Inhalte weiterhin', () => {
    const result = encodeForDesign('x'.repeat(2000), design, 1);
    expect(result.qr.ok).toBe(false);
    if (!result.qr.ok) expect(result.qr.reason).toBe('too-long');
  });
});

// ---------------------------------------------------------------------------
// SVG-Modell mit Logo
// ---------------------------------------------------------------------------

const pixel =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAwS2OUAAAAABJRU5ErkJggg==';
const logo: LogoImage = { dataUrl: pixel, width: 200, height: 100 };

/** Liest die Rechtecke eines eckigen Modulpfads (M x y h w v1 h-w Z). */
function squares(path: string): { x: number; y: number; w: number }[] {
  return [...path.matchAll(/M([\d.]+) ([\d.]+)h([\d.]+)v1h-[\d.]+Z/g)].map((m) => ({
    x: Number(m[1]),
    y: Number(m[2]),
    w: Number(m[3]),
  }));
}

describe('SVG-Modell mit Logo', () => {
  const design: Design = { ...defaultDesign, logoArea: 12 };
  const encoded = encodeForDesign('https://example.ch/mit-logo', design, logo.width / logo.height);
  if (!encoded.qr.ok) throw new Error('encode failed');
  const matrix = encoded.qr.matrix;

  it('spart unter dem Logo alle Module aus, sonst keine', () => {
    const model = buildSvgModel(matrix, design, logo);
    const placement = placeLogo(matrix.version, matrix.ecc, design.logoArea, 2);
    expect(model.logo).not.toBeNull();
    expect(placement).not.toBeNull();
    if (!placement) return;
    const q = design.quietZone;
    const { box } = placement;
    let drawn = 0;
    for (const r of squares(model.modulesPath)) {
      for (let x = r.x; x < r.x + r.w; x++) {
        drawn++;
        expect(inBox(box, x - q, r.y - q)).toBe(false);
      }
    }
    // Alle übrigen dunklen Datenmodule sind gezeichnet.
    const plain = buildSvgModel(matrix, design);
    const all = squares(plain.modulesPath).reduce((sum, r) => sum + r.w, 0);
    let hidden = 0;
    for (let y = 0; y < matrix.size; y++)
      for (let x = 0; x < matrix.size; x++) if (matrix.isDark(x, y) && inBox(box, x, y)) hidden++;
    expect(drawn).toBe(all - hidden);
    expect(model.findersPath).toBe(plain.findersPath);
  });

  it('platziert das Bild innerhalb der Aussparung (mit Ruhezone)', () => {
    const model = buildSvgModel(matrix, design, logo);
    const placement = placeLogo(matrix.version, matrix.ecc, design.logoArea, 2);
    if (!model.logo || !placement) throw new Error('kein Logo');
    const q = design.quietZone;
    const { image } = model.logo;
    expect(image.x).toBeGreaterThanOrEqual(placement.box.x + q);
    expect(image.y).toBeGreaterThanOrEqual(placement.box.y + q);
    expect(image.x + image.width).toBeLessThanOrEqual(placement.box.x + placement.box.width + q);
    expect(image.width / image.height).toBeCloseTo(2, 6);
    expect(image.href).toBe(pixel);
  });

  it.each(logoPlates)('Hintergrund «%s»', (plate) => {
    const model = buildSvgModel(matrix, { ...design, logoPlate: plate }, logo);
    if (plate === 'none') expect(model.logo?.plate).toBeNull();
    else expect(model.logo?.plate?.radius).toBe(plate === 'border' ? 1 : 0);
  });

  it.each([
    ['SVG-Data-URL', 'data:image/svg+xml;base64,PHN2Zy8+'],
    ['externe URL', 'https://example.com/logo.png'],
    ['javascript:', 'javascript:alert(1)'],
    ['Anführungszeichen', `${pixel}"/><script>`],
    ['Leerzeichen', 'data:image/png;base64,AAAA AAAA'],
    ['Parameter', 'data:image/png;charset=utf-8;base64,AAAA'],
  ])('lehnt %s als Logo ab', (_name, dataUrl) => {
    expect(isPngDataUrl(dataUrl)).toBe(false);
    expect(() => buildSvgModel(matrix, design, { dataUrl, width: 1, height: 1 })).toThrow();
  });

  it('lehnt unsinnige Logo-Abmessungen ab', () => {
    expect(() => buildSvgModel(matrix, design, { dataUrl: pixel, width: 0, height: 1 })).toThrow();
    expect(() => buildSvgModel(matrix, design, { dataUrl: pixel, width: Number.NaN, height: 1 })).toThrow();
    expect(() =>
      buildSvgModel(matrix, design, { dataUrl: pixel, width: Number.POSITIVE_INFINITY, height: 1 }),
    ).toThrow();
  });
});
