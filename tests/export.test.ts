import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { contentTypes } from '../src/content/index.ts';
import { exportFilename, safeStem } from '../src/export/filename.ts';
import { arcToCubics, parsePath, type Segment } from '../src/export/path.ts';
import { buildPdf, contentStream, num, type PdfImage } from '../src/export/pdf.ts';
import { isPrintSize, MIN_MODULE_MM, moduleSizeMm, type PrintSizeMm, printSizesMm } from '../src/export/print-size.ts';
import { svgString, xmlEscape } from '../src/export/svg-string.ts';
import { encodeQr } from '../src/qr/encode.ts';
import { type Design, defaultDesign, finderShapes, moduleShapes } from '../src/render/design.ts';
import { encodeForDesign } from '../src/render/encode-design.ts';
import { buildSvgModel, type LogoImage, type SvgModel } from '../src/render/svg-model.ts';
import { isExportAllowed } from '../src/verify/readback.ts';
import { suggestions } from '../src/verify/suggestions.ts';

const pixel =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAwS2OUAAAAABJRU5ErkJggg==';
const logo: LogoImage = { dataUrl: pixel, width: 2, height: 1 };

function model(design: Partial<Design> = {}, withLogo = false, payload = 'https://example.ch/export'): SvgModel {
  const d: Design = { ...defaultDesign, ...design };
  const encoded = encodeForDesign(payload, d, withLogo ? 2 : null);
  if (!encoded.qr.ok) throw new Error('encode failed');
  return buildSvgModel(encoded.qr.matrix, d, withLogo ? logo : null);
}

const identity = (data: Uint8Array): Promise<Uint8Array> => Promise.resolve(data);
const ascii = (bytes: Uint8Array): string => Buffer.from(bytes).toString('latin1');

// ---------------------------------------------------------------------------

describe('Pfad-Umrechnung (SVG → absolute Segmente)', () => {
  it('liest Rechtecke mit relativen Befehlen', () => {
    expect(parsePath('M1 2h3v1h-3Z')).toEqual([
      { op: 'M', x: 1, y: 2 },
      { op: 'L', x: 4, y: 2 },
      { op: 'L', x: 4, y: 3 },
      { op: 'L', x: 1, y: 3 },
      { op: 'Z' },
    ]);
  });

  it('absolute H/V und Folgekoordinaten nach M', () => {
    expect(parsePath('M0 0 1 1H5V7')).toEqual([
      { op: 'M', x: 0, y: 0 },
      { op: 'L', x: 1, y: 1 },
      { op: 'L', x: 5, y: 1 },
      { op: 'L', x: 5, y: 7 },
    ]);
  });

  it('lehnt unbekannte Befehle und Zeichen ab', () => {
    expect(() => parsePath('M0 0C1 1 2 2 3 3')).toThrow();
    expect(() => parsePath('M0 0;alert(1)')).toThrow();
    expect(() => parsePath('M0 0A1 1 0 2 0 1 1')).toThrow(); // ungültiges Flag
  });

  /** Abstand eines Bézier-Punktes vom Kreismittelpunkt. */
  function bezier(s: Extract<Segment, { op: 'C' }>, from: [number, number], t: number): [number, number] {
    const u = 1 - t;
    const x = u ** 3 * from[0] + 3 * u * u * t * s.x1 + 3 * u * t * t * s.x2 + t ** 3 * s.x;
    const y = u ** 3 * from[1] + 3 * u * u * t * s.y1 + 3 * u * t * t * s.y2 + t ** 3 * s.y;
    return [x, y];
  }

  it('Kreisbögen werden genau angenähert (Abweichung < 0.03 %)', () => {
    // Vollkreis wie im Modell: zwei Halbbögen.
    const r = 0.45;
    const segments = parsePath(`M${10 - r} 10a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`);
    let current: [number, number] = [10 - r, 10];
    let curves = 0;
    for (const s of segments) {
      if (s.op === 'C') {
        curves++;
        for (const t of [0, 0.25, 0.5, 0.75, 1]) {
          const [x, y] = bezier(s, current, t);
          expect(Math.abs(Math.hypot(x - 10, y - 10) - r) / r).toBeLessThan(3e-4);
        }
        current = [s.x, s.y];
      } else if (s.op === 'M' || s.op === 'L') {
        current = [s.x, s.y];
      }
    }
    expect(curves).toBe(4); // 2 × 180° → je 2 Teilbögen à 90°
  });

  it('Viertelbogen endet exakt am Zielpunkt', () => {
    const [c] = arcToCubics(0, 0.5, 0.5, 0.5, 0, false, true, 0.5, 0);
    expect(c).toMatchObject({ op: 'C', x: 0.5, y: 0 });
  });

  it('alle Formen des Modells lassen sich umrechnen', () => {
    for (const moduleShape of moduleShapes) {
      for (const finderShape of finderShapes) {
        const m = model({ moduleShape, finderShape });
        expect(() => parsePath(m.modulesPath)).not.toThrow();
        expect(parsePath(m.findersPath).filter((s) => s.op === 'M')).toHaveLength(9); // 3 Marker × 3 Ringe
      }
    }
  });
});

describe('PDF-Export', () => {
  it('Zahlen ohne Exponentialschreibweise', () => {
    expect(num(1e-7)).toBe('0');
    expect(num(-0)).toBe('0');
    expect(num(123456.123456)).toBe('123456.1235');
    expect(num(2.5)).toBe('2.5');
    expect(num(3)).toBe('3');
    expect(() => num(Number.NaN)).toThrow();
  });

  /** Prüft Kopf, Objekte, xref-Tabelle und Stream-Längen. */
  function checkStructure(pdf: Uint8Array): string {
    const text = ascii(pdf);
    expect(text.startsWith('%PDF-1.4\n')).toBe(true);
    expect(text.endsWith('%%EOF\n')).toBe(true);
    const startxref = Number(/startxref\n(\d+)\n%%EOF\n$/.exec(text)?.[1]);
    expect(text.slice(startxref, startxref + 4)).toBe('xref');
    const xref = text.slice(startxref).split('\n');
    const count = Number(xref[1]?.split(' ')[1]);
    expect(xref[2]).toBe('0000000000 65535 f ');
    for (let i = 1; i < count; i++) {
      const line = xref[i + 2] ?? '';
      expect(line).toMatch(/^\d{10} 00000 n $/);
      const offset = Number(line.slice(0, 10));
      expect(text.slice(offset, offset + `${i} 0 obj`.length)).toBe(`${i} 0 obj`);
    }
    for (const match of text.matchAll(/\/Length (\d+)[^>]*>>\nstream\n/g)) {
      const start = (match.index ?? 0) + match[0].length;
      const length = Number(match[1]);
      expect(text.slice(start + length, start + length + 10)).toBe('\nendstream');
    }
    return text;
  }

  it('erzeugt ein strukturell gültiges PDF ohne Metadaten', async () => {
    const text = checkStructure(await buildPdf(model(), null, 100));
    expect(text).not.toMatch(/\/Info|\/Producer|\/Creator|\/CreationDate|\/ModDate|\/Title|\/Author|\/Metadata/);
    expect(text).not.toContain('example.ch');
    expect(text).toContain('/MediaBox [0 0 283.4646 283.4646]');
  });

  it('Inhaltsstrom: Hintergrund, Module, Marker mit even-odd', async () => {
    const m = model({ foreground: '#112233', background: '#ffeedd' });
    const stream = contentStream(m, false, 100);
    expect(stream).toContain(`0 0 ${m.size} ${m.size} re`);
    expect(stream).toContain('1 0.9333 0.8667 rg');
    expect(stream).toContain('0.0667 0.1333 0.2 rg');
    expect(stream).toMatch(/\nf\*\n/);
    // Komprimiert = exakt der unkomprimierte Strom.
    const pdf = ascii(await buildPdf(m, null, 100));
    const match = /\/Length (\d+) \/Filter \/FlateDecode >>\nstream\n/.exec(pdf);
    const start = (match?.index ?? 0) + (match?.[0].length ?? 0);
    const compressed = Buffer.from(pdf.slice(start, start + Number(match?.[1])), 'latin1');
    expect(inflateSync(compressed).toString('latin1')).toBe(stream);
  });

  it('runde Formen werden zu Bézierkurven', () => {
    const stream = contentStream(model({ moduleShape: 'dots', finderShape: 'circle' }), false, 100);
    expect(stream).toMatch(/ c\n/);
    expect(stream).not.toMatch(/[eE][+-]?\d/); // keine Exponenten
  });

  it('bettet das Logo als Bild mit Alpha-Maske ein', async () => {
    const image: PdfImage = {
      width: 2,
      height: 1,
      rgb: new Uint8Array([255, 0, 0, 0, 0, 255]),
      alpha: new Uint8Array([255, 0]),
    };
    const text = checkStructure(await buildPdf(model({ logoPlate: 'border' }, true), image, 100, identity));
    expect(text).toContain('/XObject << /Logo 5 0 R >>');
    expect(text).toContain('/SMask 6 0 R');
    expect(text).toContain('/Logo Do');
    expect(text).toMatch(/ c\n/); // gerundete Fläche
  });

  it('ohne Transparenz keine Alpha-Maske', async () => {
    const image: PdfImage = { width: 1, height: 1, rgb: new Uint8Array([1, 2, 3]), alpha: null };
    const text = checkStructure(await buildPdf(model({}, true), image, 100, identity));
    expect(text).not.toContain('/SMask');
  });

  it.each(printSizesMm)('Seitengrösse %i mm', async (mm) => {
    const text = ascii(await buildPdf(model(), null, mm, identity));
    expect(text).toContain(`/MediaBox [0 0 ${num((mm * 72) / 25.4)} ${num((mm * 72) / 25.4)}]`);
  });

  it('lehnt Druckgrössen ausserhalb der Liste ab', async () => {
    await expect(buildPdf(model(), null, 17 as PrintSizeMm, identity)).rejects.toThrow();
    expect(() => svgString(model(), 'x', 1e9 as PrintSizeMm)).toThrow();
  });

  it('lehnt unvollständige oder ungültige Bilddaten ab', async () => {
    const incomplete: PdfImage = { width: 2, height: 2, rgb: new Uint8Array(3), alpha: null };
    const zero: PdfImage = { width: 0, height: 0, rgb: new Uint8Array(0), alpha: null };
    const fractional: PdfImage = { width: 1.5, height: 2, rgb: new Uint8Array(9), alpha: null };
    await expect(buildPdf(model({}, true), incomplete, 100, identity)).rejects.toThrow();
    await expect(buildPdf(model({}, true), zero, 100, identity)).rejects.toThrow();
    await expect(buildPdf(model({}, true), fractional, 100, identity)).rejects.toThrow();
  });
});

describe('SVG-Export', () => {
  it('ist eigenständig, ohne Skripte und externe Verweise', () => {
    const svg = svgString(model({}, true), 'QR-Code', 100);
    expect(svg.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<svg ')).toBe(true);
    expect(svg).not.toMatch(/<script|<foreignObject|\son[a-z]+=|javascript:|<style/i);
    const urls = [...svg.matchAll(/(?:https?:)?\/\/[^"\s]+/g)].map((m) => m[0]);
    expect(urls.sort()).toEqual(['http://www.w3.org/1999/xlink', 'http://www.w3.org/2000/svg']);
    expect(svg).toContain(`href="${pixel}"`);
    expect(svg).toContain(`xlink:href="${pixel}"`);
    expect(svg).toContain('width="100mm"');
    expect(svgString(model(), 'x', 30)).toContain('width="30mm" height="30mm"');
    expect(svg).not.toContain('example.ch');
  });

  it('maskiert den Titel', () => {
    expect(svgString(model(), '<b>&"\'', 100)).toContain('<title>&lt;b&gt;&amp;&quot;&apos;</title>');
    expect(xmlEscape('a<b')).toBe('a&lt;b');
  });

  it('enthält dieselben Pfade wie die Vorschau', () => {
    const m = model({ moduleShape: 'rounded', finderShape: 'rounded' });
    const svg = svgString(m, 'QR-Code', 100);
    expect(svg).toContain(`d="${m.modulesPath}"`);
    expect(svg).toContain(`d="${m.findersPath}"`);
    expect(svg).not.toContain('crispEdges');
  });

  it('lehnt manipulierte Modelle ab', () => {
    const m = model({}, true);
    if (m.logo === null) throw new Error('kein Logo');
    const evil: SvgModel = {
      ...m,
      logo: { ...m.logo, image: { ...m.logo.image, href: 'https://evil.example/x.png' } },
    };
    expect(() => svgString(evil, 'x', 100)).toThrow();
    expect(() => svgString({ ...m, foreground: 'red"/><script>' }, 'x', 100)).toThrow();
  });
});

describe('Dateinamen', () => {
  it('bestehen nur aus Positivliste und festen Bausteinen', () => {
    expect(exportFilename('url', 'png', 1015)).toBe('quietqr-url-1015px.png');
    expect(exportFilename('wifi', 'svg', 50)).toBe('quietqr-wifi-50mm.svg');
    expect(exportFilename('vcard', 'pdf', 100)).toBe('quietqr-vcard-100mm.pdf');
    expect(exportFilename('vcard', 'pdf')).toBe('quietqr-vcard.pdf');
    expect(exportFilename('url', 'pdf', 1.5)).toBe('quietqr-url.pdf');
  });

  it.each([
    ['../../etc/passwd', 'quietqr-etcpasswd.pdf'],
    ['a\u202Egnp.exe', 'quietqr-agnpexe.pdf'],
    ['C:\\Windows', 'quietqr-cwindows.pdf'],
    ['Grüezi Zürich', 'quietqr-grezizrich.pdf'],
    ['<script>', 'quietqr-script.pdf'],
    ['', 'quietqr.pdf'],
  ])('entschärft %j', (typeId, expected) => {
    const name = exportFilename(typeId, 'pdf');
    expect(name).toBe(expected);
    expect(name).toMatch(/^[a-z0-9-]+\.(png|svg|pdf)$/);
  });

  it('begrenzt die Länge', () => {
    expect(safeStem(['x'.repeat(200)]).length).toBeLessThanOrEqual(48);
    expect(safeStem(['---'])).toBe('quietqr');
  });
});

describe('Druckgrösse', () => {
  it('nur Werte aus der Liste', () => {
    expect(isPrintSize(50)).toBe(true);
    expect(isPrintSize(51)).toBe(false);
    expect(isPrintSize(Number.NaN)).toBe(false);
  });

  it('Modulgrösse: kleine Drucke werden erkannt', () => {
    const m = model({}, false, `https://example.ch/${'x'.repeat(300)}`);
    expect(moduleSizeMm(100, m.size)).toBeCloseTo(100 / m.size, 10);
    expect(moduleSizeMm(20, m.size)).toBeLessThan(MIN_MODULE_MM);
  });
});

describe('Vorschläge nach fehlgeschlagener Prüfung', () => {
  it('passen zur Gestaltung', () => {
    expect(suggestions(defaultDesign, false)).toEqual(['suggest.ecc', 'suggest.content']);
    expect(suggestions({ ...defaultDesign, ecc: 'H' }, true)).toEqual(['suggest.logo', 'suggest.content']);
    expect(suggestions({ ...defaultDesign, foreground: '#ffffff', background: '#000000' }, false)).toContain(
      'suggest.contrast',
    );
    expect(suggestions({ ...defaultDesign, moduleShape: 'dots' }, false)).toContain('suggest.shape');
  });
});

describe('Kein Payload-Leak in Exporten (WLAN-Passwort)', () => {
  it('enthält weder WLAN-Passwort noch SSID in SVG, PDF (roh und entpackt) oder Dateinamen', async () => {
    const ssid = 'GeheimNetz-839201';
    const secret = 'S3cr3tW1f1P@ss-839201!';
    const encoded = contentTypes.wifi.encode({ ssid, security: 'wpa2', password: secret, hidden: false });
    if (!encoded.ok) throw new Error('WLAN-Kodierung fehlgeschlagen');
    expect(encoded.payload).toContain(secret);
    expect(encoded.display).not.toContain(secret);

    const m = model({}, false, encoded.payload);
    const svg = svgString(m, 'QR-Code', 100);
    const pdfBytes = await buildPdf(m, null, 100);
    const pdfRaw = ascii(pdfBytes);

    const inflatedStreams: string[] = [];
    for (const match of pdfRaw.matchAll(/\/Length (\d+) \/Filter \/FlateDecode >>\nstream\n/g)) {
      const start = (match.index ?? 0) + match[0].length;
      const compressed = Buffer.from(pdfRaw.slice(start, start + Number(match[1])), 'latin1');
      inflatedStreams.push(inflateSync(compressed).toString('latin1'));
    }
    expect(inflatedStreams.length).toBeGreaterThan(0);

    for (const needle of [secret, ssid, 'WIFI:']) {
      expect(svg).not.toContain(needle);
      expect(pdfRaw).not.toContain(needle);
      for (const stream of inflatedStreams) expect(stream).not.toContain(needle);
      expect(exportFilename('wifi', 'png', 1024)).not.toContain(needle);
      expect(exportFilename('wifi', 'svg', 100)).not.toContain(needle);
      expect(exportFilename('wifi', 'pdf', 100)).not.toContain(needle);
    }
  });
});

describe('Vorbedingung', () => {
  it('Testinhalt passt in einen Code', () => {
    expect(encodeQr('https://example.ch/export', 'M').ok).toBe(true);
  });
});

describe('Exportsperre nach Rücklesetest', () => {
  it('gibt nur bei bestandener Prüfung oder fehlendem Prüfmodul frei', () => {
    expect(isExportAllowed({ status: 'ok' })).toBe(true);
    expect(isExportAllowed({ status: 'unavailable' })).toBe(true);
  });

  it('sperrt bei unlesbarem oder abweichendem Code, bei Prüffehlern und ohne Ergebnis', () => {
    expect(isExportAllowed({ status: 'not-found' })).toBe(false);
    expect(isExportAllowed({ status: 'mismatch' })).toBe(false);
    expect(isExportAllowed({ status: 'error' })).toBe(false);
    expect(isExportAllowed(null)).toBe(false);
  });
});
