/**
 * Geometrie der Logo-Einbettung – reine Berechnung in Moduleinheiten.
 *
 * Grundsätze (Scannbarkeit vor Optik):
 * - Unter dem Logo werden ganze Module ausgespart (nicht überdeckt), damit
 *   der Scanner keine halb verdeckten Module sieht.
 * - Die Aussparung ist zentriert, hat in beiden Richtungen eine ungerade
 *   Modulzahl (exakt symmetrisch zur Mitte) und berührt nie Positionsmarker,
 *   Separatoren, Formatinformation oder Timing-Muster: Sie liegt vollständig
 *   im Bereich [9, size − 9). Hinweis: Bei Versionen mit ungerader Zahl an
 *   Ausrichtungsmustern (7–13, 21–27, 35–40) liegt das mittlere
 *   Ausrichtungsmuster im Zentrum und wird mit ausgespart; die übrigen
 *   Ausrichtungsmuster bleiben erhalten.
 * - Ist der Code dafür zu klein, wird über `minVersionForLogo` eine grössere
 *   Version verlangt, statt das Logo über Strukturelemente zu legen.
 * - Mit Logo gilt immer Fehlerkorrektur H (siehe `effectiveEcc`).
 * - Massgebend ist nicht die Fläche allein, sondern das Fehlerkorrektur-Budget:
 *   In keinem Block dürfen mehr als LOGO_DAMAGE_BUDGET der korrigierbaren
 *   Codewörter vom Logo betroffen sein. Der Rest bleibt als Reserve für
 *   Druck, Verschmutzung, Spiegelungen und Unschärfe. Wird das Budget
 *   überschritten, wird die Aussparung schrittweise verkleinert.
 */
import { damageOfRect, sizeOfVersion } from '../qr/codewords.ts';
import type { EccLevel } from '../qr/encode.ts';

/** Logo-Fläche in Prozent der Symbolfläche (ohne Ruhezone). */
export const LOGO_AREA_MIN = 5;
export const LOGO_AREA_MAX = 20;
export const LOGO_AREA_DEFAULT = 12;

/** Freihaltezone pro Seite: 7 Module Positionsmarker + 1 Separator + 1 Formatinformation. */
const STRUCTURE_MARGIN = 9;

/** Seitenverhältnis der Aussparung wird auf 1:3 bis 3:1 begrenzt (keine schmalen Streifen). */
const ASPECT_MIN = 1 / 3;
const ASPECT_MAX = 3;

/** Kleinste sinnvolle Aussparung (Module je Seite). */
const MIN_SIDE = 3;

/** Höchstens die Hälfte der Korrekturkapazität je Block darf auf das Logo entfallen. */
export const LOGO_DAMAGE_BUDGET = 0.5;

export const logoPlates = ['none', 'background', 'border'] as const;
export type LogoPlate = (typeof logoPlates)[number];

export interface ModuleRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export function clampLogoArea(value: number): number {
  if (!Number.isFinite(value)) return LOGO_AREA_DEFAULT;
  return Math.min(LOGO_AREA_MAX, Math.max(LOGO_AREA_MIN, Math.round(value)));
}

function clampAspect(aspect: number): number {
  if (!Number.isFinite(aspect) || aspect <= 0) return 1;
  return Math.min(ASPECT_MAX, Math.max(ASPECT_MIN, aspect));
}

/** Grösste ungerade ganze Zahl ≤ value (mindestens 1). */
function oddFloor(value: number): number {
  const floor = Math.floor(value);
  return Math.max(1, floor % 2 === 1 ? floor : floor - 1);
}

/** Gewünschte Seitenlängen der Aussparung, noch ohne Strukturbegrenzung. */
function desiredSides(size: number, areaPercent: number, aspect: number): { w: number; h: number } {
  const area = (clampLogoArea(areaPercent) / 100) * size * size;
  const ratio = clampAspect(aspect);
  return { w: oddFloor(Math.sqrt(area * ratio)), h: oddFloor(Math.sqrt(area / ratio)) };
}

/** Grösste erlaubte Seitenlänge der Aussparung für eine Matrix dieser Grösse. */
export function maxLogoSide(size: number): number {
  return size - 2 * STRUCTURE_MARGIN;
}

export interface LogoPlacement {
  /** Aussparung in Matrixkoordinaten (ohne Ruhezone). */
  readonly box: ModuleRect;
  /** Tatsächlich ausgesparte Fläche in Prozent der Symbolfläche. */
  readonly areaPercent: number;
  /** true, wenn die Aussparung wegen des Fehlerkorrektur-Budgets verkleinert wurde. */
  readonly reduced: boolean;
}

function centered(size: number, width: number, height: number): ModuleRect {
  return { x: (size - width) / 2, y: (size - height) / 2, width, height };
}

/** Erlaubte Zahl vom Logo betroffener Codewörter je Block. */
export function allowedDamage(capacity: number): number {
  return Math.floor(capacity * LOGO_DAMAGE_BUDGET);
}

/**
 * Bestimmt die Aussparung für das Logo. Liefert null, wenn selbst die kleinste
 * Aussparung (3 × 3 Module) das Budget sprengen würde oder der Code zu klein ist.
 */
export function placeLogo(version: number, ecc: EccLevel, areaPercent: number, aspect: number): LogoPlacement | null {
  const size = sizeOfVersion(version);
  // size ist immer ungerade (17 + 4·Version), damit auch die Obergrenze.
  const limit = maxLogoSide(size);
  const desired = desiredSides(size, areaPercent, aspect);
  const ratio = clampAspect(aspect);
  let width = Math.min(desired.w, limit);
  let height = Math.min(desired.h, limit);
  const structureFit = { width, height };

  while (width >= MIN_SIDE && height >= MIN_SIDE) {
    const box = centered(size, width, height);
    const damage = damageOfRect(version, ecc, box);
    if (damage.worstBlock <= allowedDamage(damage.capacity)) {
      return {
        box,
        areaPercent: ((width * height) / (size * size)) * 100,
        reduced: width < structureFit.width || height < structureFit.height,
      };
    }
    // Beidseitig je ein Modul wegnehmen; dabei das Seitenverhältnis möglichst halten.
    if (width > MIN_SIDE && (width / height >= ratio || height <= MIN_SIDE)) width -= 2;
    else if (height > MIN_SIDE) height -= 2;
    else break;
  }
  return null;
}

/**
 * Kleinste QR-Version, bei der die gewünschte Aussparung ohne Verkleinerung
 * in den Freiraum zwischen den Strukturelementen passt.
 */
export function minVersionForLogo(areaPercent: number, aspect: number): number {
  for (let version = 1; version <= 40; version++) {
    const size = sizeOfVersion(version);
    const { w, h } = desiredSides(size, areaPercent, aspect);
    if (w >= MIN_SIDE && h >= MIN_SIDE && w <= maxLogoSide(size) && h <= maxLogoSide(size)) return version;
  }
  return 40;
}

/** Mit Logo wird immer die höchste Fehlerkorrektur verwendet. */
export function effectiveEcc(requested: EccLevel, hasLogo: boolean): EccLevel {
  return hasLogo ? 'H' : requested;
}

/** Liegt das Modul (x, y) in der Aussparung? */
export function inBox(box: ModuleRect | null, x: number, y: number): boolean {
  return box !== null && x >= box.x && x < box.x + box.width && y >= box.y && y < box.y + box.height;
}

/** Abstand zwischen Rand der Aussparung und Logo, in Modulen. */
export function logoInset(plate: LogoPlate): number {
  return plate === 'border' ? 1 : 0.5;
}

/**
 * Platziert ein Bild mit Seitenverhältnis `aspect` (Breite/Höhe) zentriert und
 * vollständig sichtbar («contain») in der Aussparung abzüglich Innenabstand.
 */
export function fitLogo(box: ModuleRect, aspect: number, inset: number): ModuleRect {
  const availW = Math.max(0, box.width - 2 * inset);
  const availH = Math.max(0, box.height - 2 * inset);
  const ratio = Number.isFinite(aspect) && aspect > 0 ? aspect : 1;
  let width = availW;
  let height = width / ratio;
  if (height > availH) {
    height = availH;
    width = height * ratio;
  }
  return { x: box.x + (box.width - width) / 2, y: box.y + (box.height - height) / 2, width, height };
}
