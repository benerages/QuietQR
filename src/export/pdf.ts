/**
 * Minimaler, selbst geschriebener PDF-Generator (PDF 1.4) für genau einen
 * QR-Code als Vektorgrafik – ohne Fremdbibliothek.
 *
 * - Eine Seite in der gewählten Druckgrösse; der Code inkl. Ruhezone füllt die Seite.
 * - Module und Positionsmarker als Pfade (Bögen → Bézierkurven).
 * - Logo als RGB-Bild mit Alpha-Maske (SMask), beides Flate-komprimiert.
 * - Keine Metadaten: kein Info-Dictionary, kein Producer, keine Zeitstempel,
 *   keine Inhalte des QR-Codes als Text.
 */
import { LOGO_PLATE_COLOR, type SvgModel } from '../render/svg-model.ts';
import { parsePath, type Segment } from './path.ts';
import { isPrintSize, type PrintSizeMm } from './print-size.ts';

const PT_PER_MM = 72 / 25.4;

function pagePoints(sizeMm: PrintSizeMm): number {
  if (!isPrintSize(sizeMm)) throw new Error('Ungültige Druckgrösse.');
  return sizeMm * PT_PER_MM;
}

/** Rohe Bilddaten des Logos (aus dem normalisierten PNG gewonnen). */
export interface PdfImage {
  readonly width: number;
  readonly height: number;
  /** width·height·3 Byte RGB. */
  readonly rgb: Uint8Array;
  /** width·height Byte Deckkraft oder null, wenn vollständig deckend. */
  readonly alpha: Uint8Array | null;
}

export type Deflate = (data: Uint8Array) => Promise<Uint8Array>;

/** zlib-Format (RFC 1950), wie es FlateDecode erwartet – mit Bordmitteln des Browsers. */
export async function deflate(data: Uint8Array): Promise<Uint8Array> {
  // Kopie: garantiert einen ArrayBuffer (kein SharedArrayBuffer) als Quelle.
  const stream = new Blob([new Uint8Array(data)]).stream().pipeThrough(new CompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Zahl mit höchstens 4 Nachkommastellen, nie in Exponentialschreibweise. */
export function num(value: number): string {
  if (!Number.isFinite(value)) throw new Error('Ungültige Zahl.');
  const rounded = Math.round(value * 10000) / 10000;
  if (Object.is(rounded, -0) || rounded === 0) return '0';
  const fixed = rounded.toFixed(4);
  return fixed.replace(/\.?0+$/, '');
}

function rgbOperator(hex: string): string {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!match) throw new Error('Ungültige Farbe.');
  const channel = (h: string | undefined): string => num(Number.parseInt(h ?? '0', 16) / 255);
  return `${channel(match[1])} ${channel(match[2])} ${channel(match[3])} rg`;
}

function pathOperators(segments: readonly Segment[]): string {
  const out: string[] = [];
  for (const s of segments) {
    switch (s.op) {
      case 'M':
        out.push(`${num(s.x)} ${num(s.y)} m`);
        break;
      case 'L':
        out.push(`${num(s.x)} ${num(s.y)} l`);
        break;
      case 'C':
        out.push(`${num(s.x1)} ${num(s.y1)} ${num(s.x2)} ${num(s.y2)} ${num(s.x)} ${num(s.y)} c`);
        break;
      case 'Z':
        out.push('h');
        break;
    }
  }
  return out.join('\n');
}

/** Rechteck mit gerundeten Ecken (Kreisbogen-Näherung, k = 0.5523). */
function roundedRectOperators(x: number, y: number, w: number, h: number, r: number): string {
  if (r <= 0) return `${num(x)} ${num(y)} ${num(w)} ${num(h)} re`;
  const k = 0.5522847498 * r;
  return [
    `${num(x + r)} ${num(y)} m`,
    `${num(x + w - r)} ${num(y)} l`,
    `${num(x + w - r + k)} ${num(y)} ${num(x + w)} ${num(y + r - k)} ${num(x + w)} ${num(y + r)} c`,
    `${num(x + w)} ${num(y + h - r)} l`,
    `${num(x + w)} ${num(y + h - r + k)} ${num(x + w - r + k)} ${num(y + h)} ${num(x + w - r)} ${num(y + h)} c`,
    `${num(x + r)} ${num(y + h)} l`,
    `${num(x + r - k)} ${num(y + h)} ${num(x)} ${num(y + h - r + k)} ${num(x)} ${num(y + h - r)} c`,
    `${num(x)} ${num(y + r)} l`,
    `${num(x)} ${num(y + r - k)} ${num(x + r - k)} ${num(y)} ${num(x + r)} ${num(y)} c`,
    'h',
  ].join('\n');
}

/** Inhaltsstrom der Seite; Koordinaten in Moduleinheiten, y nach unten (wie im SVG). */
export function contentStream(model: SvgModel, hasImage: boolean, sizeMm: PrintSizeMm): string {
  const page = pagePoints(sizeMm);
  const scale = page / model.size;
  const ops: string[] = ['q', `${num(scale)} 0 0 ${num(-scale)} 0 ${num(page)} cm`];

  ops.push(rgbOperator(model.background), `0 0 ${model.size} ${model.size} re`, 'f');
  ops.push(rgbOperator(model.foreground));
  if (model.modulesPath !== '') ops.push(pathOperators(parsePath(model.modulesPath)), 'f');
  ops.push(pathOperators(parsePath(model.findersPath)), 'f*');

  if (model.logo !== null) {
    const { plate, image } = model.logo;
    if (plate !== null) {
      ops.push(
        rgbOperator(LOGO_PLATE_COLOR),
        roundedRectOperators(plate.x, plate.y, plate.width, plate.height, plate.radius),
        'f',
      );
    }
    if (hasImage) {
      // Bildraum: Einheitsquadrat, (0,0) unten links → bei y-unten-Koordinaten spiegeln.
      ops.push(
        'q',
        `${num(image.width)} 0 0 ${num(-image.height)} ${num(image.x)} ${num(image.y + image.height)} cm`,
        '/Logo Do',
        'Q',
      );
    }
  }
  ops.push('Q');
  return `${ops.join('\n')}\n`;
}

const latin1 = (text: string): Uint8Array => {
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code > 0x7e || (code < 0x20 && code !== 0x0a)) throw new Error('PDF-Struktur muss ASCII sein.');
    bytes[i] = code;
  }
  return bytes;
};

/** Baut die PDF-Datei. Objekt-Offsets und xref werden exakt berechnet. */
export async function buildPdf(
  model: SvgModel,
  image: PdfImage | null,
  sizeMm: PrintSizeMm,
  compress: Deflate = deflate,
): Promise<Uint8Array> {
  const page = num(pagePoints(sizeMm));
  const content = await compress(latin1(contentStream(model, image !== null && model.logo !== null, sizeMm)));
  const useImage = image !== null && model.logo !== null;

  // Objekte: 1 Catalog, 2 Pages, 3 Page, 4 Content, 5 Bild, 6 Alpha-Maske
  const objects: (readonly [string, Uint8Array | null])[] = [];
  objects.push(['<< /Type /Catalog /Pages 2 0 R >>', null]);
  objects.push(['<< /Type /Pages /Kids [3 0 R] /Count 1 >>', null]);
  const resources = useImage ? '/Resources << /XObject << /Logo 5 0 R >> >>' : '/Resources << >>';
  objects.push([`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${page} ${page}] ${resources} /Contents 4 0 R >>`, null]);
  objects.push([`<< /Length ${content.length} /Filter /FlateDecode >>`, content]);

  if (useImage) {
    const { width, height, rgb, alpha } = image;
    if (
      !Number.isInteger(width) ||
      width < 1 ||
      !Number.isInteger(height) ||
      height < 1 ||
      rgb.length !== width * height * 3 ||
      (alpha !== null && alpha.length !== width * height)
    ) {
      throw new Error('Bilddaten unvollständig.');
    }
    const rgbData = await compress(rgb);
    const smask = alpha !== null ? ' /SMask 6 0 R' : '';
    objects.push([
      `<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Interpolate true /Filter /FlateDecode /Length ${rgbData.length}${smask} >>`,
      rgbData,
    ]);
    if (alpha !== null) {
      const alphaData = await compress(alpha);
      objects.push([
        `<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode /Length ${alphaData.length} >>`,
        alphaData,
      ]);
    }
  }

  const chunks: Uint8Array[] = [];
  let offset = 0;
  const push = (bytes: Uint8Array): void => {
    chunks.push(bytes);
    offset += bytes.length;
  };
  // Kopfzeile plus Kommentar mit Bytes > 127 (kennzeichnet die Datei als binär).
  push(latin1('%PDF-1.4\n'));
  push(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

  const offsets: number[] = [];
  objects.forEach(([dict, stream], index) => {
    offsets.push(offset);
    push(latin1(`${index + 1} 0 obj\n${dict}\n`));
    if (stream !== null) {
      push(latin1('stream\n'));
      push(stream);
      push(latin1('\nendstream\n'));
    }
    push(latin1('endobj\n'));
  });

  const xrefOffset = offset;
  const entries = offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('');
  push(latin1(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${entries}`));
  push(latin1(`trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`));

  const result = new Uint8Array(offset);
  let position = 0;
  for (const chunk of chunks) {
    result.set(chunk, position);
    position += chunk.length;
  }
  return result;
}
