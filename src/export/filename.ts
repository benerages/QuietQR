/**
 * Dateinamen für Downloads – nie aus dem Inhalt des QR-Codes.
 *
 * Bausteine sind ausschliesslich feste Werte (Inhaltstyp-ID, Pixelzahl).
 * Zusätzlich wird jedes Zeichen gegen eine Positivliste geprüft, damit auch
 * ein künftiger Programmierfehler keine Pfade, Steuer- oder Sonderzeichen
 * in einen Dateinamen bringt.
 */

export const exportFormats = ['png', 'svg', 'pdf'] as const;
export type ExportFormat = (typeof exportFormats)[number];

const MAX_STEM = 48;

/** Behält nur a–z, 0–9 und Bindestrich; mehrfache Bindestriche werden zusammengefasst. */
export function safeStem(parts: readonly (string | number)[]): string {
  const stem = parts
    .map((part) => String(part).toLowerCase())
    .join('-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, MAX_STEM)
    .replace(/-$/, '');
  return stem === '' ? 'quietqr' : stem;
}

/** @param size Pixel (PNG) bzw. Millimeter (SVG, PDF). */
export function exportFilename(typeId: string, format: ExportFormat, size?: number): string {
  const parts: (string | number)[] = ['quietqr', typeId];
  if (size !== undefined && Number.isInteger(size) && size > 0) parts.push(`${size}${format === 'png' ? 'px' : 'mm'}`);
  return `${safeStem(parts)}.${format}`;
}
