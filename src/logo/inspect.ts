/**
 * Prüfung hochgeladener Logo-Dateien, *bevor* der Browser sie dekodiert.
 *
 * - Das Format wird ausschliesslich an den Magic Bytes erkannt; Dateiendung
 *   und MIME-Typ des Browsers (File.type) sind frei wählbar und zählen nicht.
 * - Positivliste: PNG, JPEG, WebP. SVG (aktive Inhalte, externe Verweise)
 *   und alles andere wird abgelehnt.
 * - Breite und Höhe werden aus dem Header gelesen, damit übergrosse Bilder
 *   (Dekompressionsbomben) gar nicht erst dekodiert werden.
 */

export const LOGO_MAX_BYTES = 5 * 1024 * 1024;
export const LOGO_MAX_DIMENSION = 4096;

/**
 * Längste Seite des normalisierten PNG. Reicht für Vorschau und Export
 * (das Logo belegt höchstens rund ein Drittel der Kantenlänge) und hält
 * die Data-URL im SVG klein.
 */
export const LOGO_NORMALIZED_MAX = 1024;

export function normalizedSize(width: number, height: number): { width: number; height: number } {
  const scale = Math.min(1, LOGO_NORMALIZED_MAX / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

export type ImageFormat = 'png' | 'jpeg' | 'webp';

export const mimeOf: Readonly<Record<ImageFormat, string>> = {
  png: 'image/png',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
};

export type InspectError = 'empty' | 'too-large' | 'svg' | 'unsupported' | 'invalid' | 'dimensions';

export type InspectResult =
  | { readonly ok: true; readonly format: ImageFormat; readonly width: number; readonly height: number }
  | { readonly ok: false; readonly error: InspectError };

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;

function startsWith(bytes: Uint8Array, signature: readonly number[], offset = 0): boolean {
  if (bytes.length < offset + signature.length) return false;
  return signature.every((value, i) => bytes[offset + i] === value);
}

function ascii(bytes: Uint8Array, offset: number, length: number): string {
  if (bytes.length < offset + length) return '';
  let result = '';
  for (let i = 0; i < length; i++) result += String.fromCharCode(bytes[offset + i] ?? 0);
  return result;
}

function u16be(b: Uint8Array, o: number): number {
  return ((b[o] ?? 0) << 8) | (b[o + 1] ?? 0);
}

function u32be(b: Uint8Array, o: number): number {
  return (((b[o] ?? 0) << 24) | ((b[o + 1] ?? 0) << 16) | ((b[o + 2] ?? 0) << 8) | (b[o + 3] ?? 0)) >>> 0;
}

function u24le(b: Uint8Array, o: number): number {
  return (b[o] ?? 0) | ((b[o + 1] ?? 0) << 8) | ((b[o + 2] ?? 0) << 16);
}

type Dimensions = { readonly width: number; readonly height: number } | null;

/** PNG: IHDR muss der erste Chunk sein (Länge 13), Breite/Höhe als uint32 BE. */
function pngDimensions(b: Uint8Array): Dimensions {
  if (b.length < 33 || u32be(b, 8) !== 13 || ascii(b, 12, 4) !== 'IHDR') return null;
  return { width: u32be(b, 16), height: u32be(b, 20) };
}

/** SOF-Marker (Start of Frame) aller Kodierungsarten; C4, C8 und CC sind keine SOF. */
function isStartOfFrame(marker: number): boolean {
  return marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
}

/** JPEG: Segmente bis zum ersten SOF durchlaufen; Höhe/Breite stehen dort. */
function jpegDimensions(b: Uint8Array): Dimensions {
  let i = 2;
  while (i < b.length) {
    if (b[i] !== 0xff) return null;
    while (i < b.length && b[i] === 0xff) i++; // Füllbytes
    const marker = b[i];
    i++;
    if (marker === undefined) return null;
    // Marker ohne Längenfeld.
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    // Bildende oder Scan-Beginn vor dem Frame-Header: ungültig.
    if (marker === 0xd8 || marker === 0xd9 || marker === 0xda) return null;
    if (i + 2 > b.length) return null;
    const length = u16be(b, i);
    if (length < 2) return null;
    if (isStartOfFrame(marker)) {
      if (length < 8 || i + 7 > b.length) return null;
      return { width: u16be(b, i + 5), height: u16be(b, i + 3) };
    }
    i += length;
  }
  return null;
}

/** WebP: verlustbehaftet (VP8), verlustfrei (VP8L) oder erweitert (VP8X). */
function webpDimensions(b: Uint8Array): Dimensions {
  switch (ascii(b, 12, 4)) {
    case 'VP8 ':
      // Frame-Tag (3 Byte), Startcode 9D 01 2A, dann je 14 Bit Breite/Höhe (LE).
      if (b.length < 30 || !startsWith(b, [0x9d, 0x01, 0x2a], 23)) return null;
      return {
        width: ((b[26] ?? 0) | ((b[27] ?? 0) << 8)) & 0x3fff,
        height: ((b[28] ?? 0) | ((b[29] ?? 0) << 8)) & 0x3fff,
      };
    case 'VP8L': {
      // Signatur 0x2F, dann 14 Bit (Breite − 1) und 14 Bit (Höhe − 1), LE.
      if (b.length < 25 || b[20] !== 0x2f) return null;
      const bits = ((b[21] ?? 0) | ((b[22] ?? 0) << 8) | ((b[23] ?? 0) << 16) | ((b[24] ?? 0) << 24)) >>> 0;
      return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
    }
    case 'VP8X':
      // Leinwandgrösse als 24 Bit (Wert − 1), LE.
      if (b.length < 30) return null;
      return { width: u24le(b, 24) + 1, height: u24le(b, 27) + 1 };
    default:
      return null;
  }
}

/** Sieht der Anfang nach Markup aus (SVG, XML, HTML)? Nur für eine klarere Fehlermeldung. */
function looksLikeMarkup(b: Uint8Array): boolean {
  let i = startsWith(b, [0xef, 0xbb, 0xbf]) ? 3 : 0; // UTF-8-BOM
  while (i < b.length && i < 256 && (b[i] === 0x20 || b[i] === 0x09 || b[i] === 0x0a || b[i] === 0x0d)) i++;
  return b[i] === 0x3c; // '<'
}

/** Erkennt das Format nur anhand der Magic Bytes. */
export function detectFormat(bytes: Uint8Array): ImageFormat | null {
  if (startsWith(bytes, PNG_SIGNATURE)) return 'png';
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return 'jpeg';
  if (ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP') return 'webp';
  return null;
}

/** Schnelle Vorprüfung nur anhand der Dateigrösse (vor dem Einlesen). */
export function checkFileSize(size: number): InspectError | null {
  if (!Number.isFinite(size) || size <= 0) return 'empty';
  if (size > LOGO_MAX_BYTES) return 'too-large';
  return null;
}

export function inspectImage(bytes: Uint8Array): InspectResult {
  const sizeError = checkFileSize(bytes.length);
  if (sizeError !== null) return { ok: false, error: sizeError };

  const format = detectFormat(bytes);
  if (format === null) return { ok: false, error: looksLikeMarkup(bytes) ? 'svg' : 'unsupported' };

  const dims =
    format === 'png' ? pngDimensions(bytes) : format === 'jpeg' ? jpegDimensions(bytes) : webpDimensions(bytes);
  if (dims === null || dims.width < 1 || dims.height < 1) return { ok: false, error: 'invalid' };
  if (dims.width > LOGO_MAX_DIMENSION || dims.height > LOGO_MAX_DIMENSION) return { ok: false, error: 'dimensions' };

  return { ok: true, format, width: dims.width, height: dims.height };
}
