import { qrcodegen } from './vendor/qrcodegen.ts';

/** Fehlerkorrekturstufen nach QR-Spezifikation. */
export const eccLevels = ['L', 'M', 'Q', 'H'] as const;
export type EccLevel = (typeof eccLevels)[number];

const eccMap: Readonly<Record<EccLevel, qrcodegen.QrCode.Ecc>> = {
  L: qrcodegen.QrCode.Ecc.LOW,
  M: qrcodegen.QrCode.Ecc.MEDIUM,
  Q: qrcodegen.QrCode.Ecc.QUARTILE,
  H: qrcodegen.QrCode.Ecc.HIGH,
};

const eccByOrdinal: readonly EccLevel[] = ['L', 'M', 'Q', 'H'];

/**
 * Maximale Nutzlast in Byte (Byte-Modus, Version 40) je Fehlerkorrekturstufe.
 * Quelle: ISO/IEC 18004, Tabelle 7.
 */
export const maxBytesByEcc: Readonly<Record<EccLevel, number>> = {
  L: 2953,
  M: 2331,
  Q: 1663,
  H: 1273,
};

/** Unveränderliche Modulmatrix eines erzeugten QR-Codes. */
export interface QrMatrix {
  /** Kantenlänge in Modulen (21 bis 177), ohne Ruhezone. */
  readonly size: number;
  /** QR-Version 1 bis 40. */
  readonly version: number;
  /** Tatsächlich verwendete Stufe (kann höher sein als gewünscht, siehe boostEcl). */
  readonly ecc: EccLevel;
  /** true = dunkles Modul. Koordinaten ausserhalb der Matrix liefern false. */
  isDark(x: number, y: number): boolean;
}

export type EncodeResult =
  | { readonly ok: true; readonly matrix: QrMatrix }
  | { readonly ok: false; readonly reason: 'empty' }
  | { readonly ok: false; readonly reason: 'too-long'; readonly bytes: number; readonly maxBytes: number }
  | { readonly ok: false; readonly reason: 'invalid-text' };

const encoder = new TextEncoder();

/** Länge eines Textes in UTF-8-Byte. Ungültige Surrogate zählen als Ersatzzeichen. */
export function utf8Length(text: string): number {
  return encoder.encode(text).length;
}

/** Prüft, ob ein String nur gültige Unicode-Zeichen enthält (keine einzelnen Surrogate). */
export function isWellFormed(text: string): boolean {
  // Einzelne (ungepaarte) Surrogate würden beim Kodieren zu Fehlern führen.
  return !/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(text);
}

/**
 * Erzeugt die QR-Matrix für einen bereits validierten und fertig kodierten Inhalt.
 *
 * - Die Bibliothek wählt automatisch den kompaktesten Modus (numerisch,
 *   alphanumerisch oder Byte/UTF-8) und die kleinste passende Version.
 * - boostEcl: Passt der Inhalt ohne grössere Version auch mit höherer
 *   Fehlerkorrektur, wird diese verwendet (nur Gewinn an Robustheit).
 * - Die Maske wird nach Spezifikation automatisch gewählt.
 * - minVersion erzwingt eine Mindestgrösse (z. B. damit ein Logo Platz hat).
 */
export function encodeQr(payload: string, ecc: EccLevel, minVersion = 1): EncodeResult {
  if (payload.length === 0) return { ok: false, reason: 'empty' };
  if (!isWellFormed(payload)) return { ok: false, reason: 'invalid-text' };

  const bytes = utf8Length(payload);
  const maxBytes = maxBytesByEcc[ecc];

  let code: qrcodegen.QrCode;
  try {
    const segments = qrcodegen.QrSegment.makeSegments(payload);
    const min = Number.isInteger(minVersion) ? Math.min(40, Math.max(1, minVersion)) : 1;
    code = qrcodegen.QrCode.encodeSegments(segments, eccMap[ecc], min, 40, -1, true);
  } catch (error: unknown) {
    if (error instanceof RangeError && error.message === 'Data too long') {
      return { ok: false, reason: 'too-long', bytes, maxBytes };
    }
    if (error instanceof URIError) return { ok: false, reason: 'invalid-text' };
    throw error;
  }

  const size = code.size;
  const usedEcc = eccByOrdinal[code.errorCorrectionLevel.ordinal] ?? ecc;
  const matrix: QrMatrix = {
    size,
    version: code.version,
    ecc: usedEcc,
    isDark: (x, y) => x >= 0 && y >= 0 && x < size && y < size && code.getModule(x, y),
  };
  return { ok: true, matrix };
}
