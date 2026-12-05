/**
 * Druckgrösse für SVG und PDF: Kantenlänge des Codes inklusive Ruhezone.
 * Nur Werte aus einer festen Liste – keine freie Eingabe, die geprüft werden müsste.
 */

export const printSizesMm = [20, 25, 30, 40, 50, 75, 100, 150, 200, 300] as const;
export type PrintSizeMm = (typeof printSizesMm)[number];

export const DEFAULT_PRINT_MM: PrintSizeMm = 50;

/**
 * Darunter werden Module für Smartphone-Kameras bei üblichem Leseabstand
 * (rund 10–20 cm) knapp. Nur ein Hinweis, keine Sperre.
 */
export const MIN_MODULE_MM = 0.4;

export function isPrintSize(value: number): value is PrintSizeMm {
  return (printSizesMm as readonly number[]).includes(value);
}

/** Kantenlänge eines Moduls in mm (Modellgrösse inkl. Ruhezone). */
export function moduleSizeMm(printMm: number, modelSize: number): number {
  return printMm / modelSize;
}
