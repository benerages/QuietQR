/**
 * Zuordnung Modul → Codewort → Fehlerkorrektur-Block (ISO/IEC 18004, Abschnitt 7.7).
 *
 * Zweck: Bevor ein Logo Module ausspart, lässt sich damit exakt berechnen,
 * wie viele Codewörter pro Block betroffen sind – und ob das noch innerhalb
 * der Korrekturkapazität liegt. Die Logik bildet qrcodegen (Funktionsmuster,
 * Zickzack-Platzierung, Interleaving) nach; die Tests prüfen die Übereinstimmung,
 * indem sie die Nutzdaten aus echten Codes zurücklesen.
 */
import type { EccLevel } from './encode.ts';
import { qrcodegen } from './vendor/qrcodegen.ts';

/** Die Tabellen der Vendor-Bibliothek sind dort `private`, zur Laufzeit aber vorhanden. */
interface VendorTables {
  readonly ECC_CODEWORDS_PER_BLOCK: readonly (readonly number[])[];
  readonly NUM_ERROR_CORRECTION_BLOCKS: readonly (readonly number[])[];
}
const tables = qrcodegen.QrCode as unknown as VendorTables;

const eccOrdinal: Readonly<Record<EccLevel, number>> = { L: 0, M: 1, Q: 2, H: 3 };

export function sizeOfVersion(version: number): number {
  return 17 + 4 * version;
}

export function versionOfSize(size: number): number {
  return (size - 17) / 4;
}

export function alignmentPositions(version: number): number[] {
  if (version === 1) return [];
  const numAlign = Math.floor(version / 7) + 2;
  const step = Math.floor((version * 8 + numAlign * 3 + 5) / (numAlign * 4 - 4)) * 2;
  const result = [6];
  for (let pos = sizeOfVersion(version) - 7; result.length < numAlign; pos -= step) result.splice(1, 0, pos);
  return result;
}

/** Funktionsmodule (true): Positionsmarker, Separatoren, Timing, Ausrichtung, Format- und Versionsinfo. */
export function functionModules(version: number): Uint8Array {
  const size = sizeOfVersion(version);
  const map = new Uint8Array(size * size);
  const mark = (x: number, y: number): void => {
    if (x >= 0 && y >= 0 && x < size && y < size) map[y * size + x] = 1;
  };

  for (let i = 0; i < size; i++) {
    mark(6, i);
    mark(i, 6);
  }
  // Positionsmarker inkl. Separator (9 × 9 um das Zentrum, ausserhalb abgeschnitten).
  for (const [cx, cy] of [
    [3, 3],
    [size - 4, 3],
    [3, size - 4],
  ] as const) {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) mark(cx + dx, cy + dy);
  }
  const align = alignmentPositions(version);
  const last = align.length - 1;
  align.forEach((ax, i) => {
    align.forEach((ay, j) => {
      if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) return;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) mark(ax + dx, ay + dy);
    });
  });
  // Formatinformation (inkl. «Dark Module»).
  for (let i = 0; i <= 8; i++) {
    mark(8, i);
    mark(i, 8);
  }
  for (let i = 0; i < 8; i++) {
    mark(size - 1 - i, 8);
    mark(8, size - 1 - i);
  }
  // Versionsinformation ab Version 7.
  if (version >= 7) {
    for (let i = 0; i < 18; i++) {
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      mark(a, b);
      mark(b, a);
    }
  }
  return map;
}

export interface CodewordLayout {
  readonly version: number;
  readonly size: number;
  /** Je Modul (y·size + x): Index im verschachtelten Codewort-Strom, −1 = kein Datenmodul. */
  readonly codewordOfModule: Int32Array;
  /** Je Codewort: Bitposition 0–7 (0 = höchstwertiges Bit) des Moduls – nur für Tests. */
  readonly bitOfModule: Int8Array;
  readonly totalCodewords: number;
}

const layoutCache = new Map<number, CodewordLayout>();

/** Zickzack-Platzierung der Codewörter (unabhängig von der Fehlerkorrekturstufe). */
export function codewordLayout(version: number): CodewordLayout {
  const cached = layoutCache.get(version);
  if (cached) return cached;

  const size = sizeOfVersion(version);
  const isFunction = functionModules(version);
  let dataModules = 0;
  for (const f of isFunction) if (f === 0) dataModules++;
  const totalCodewords = Math.floor(dataModules / 8);

  const codewordOfModule = new Int32Array(size * size).fill(-1);
  const bitOfModule = new Int8Array(size * size).fill(-1);
  let bit = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    const upward = ((right + 1) & 2) === 0;
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const y = upward ? size - 1 - vert : vert;
        const index = y * size + x;
        if (isFunction[index] === 0 && bit < totalCodewords * 8) {
          codewordOfModule[index] = bit >>> 3;
          bitOfModule[index] = bit & 7;
          bit++;
        }
      }
    }
  }

  const layout: CodewordLayout = { version, size, codewordOfModule, bitOfModule, totalCodewords };
  layoutCache.set(version, layout);
  return layout;
}

export interface BlockLayout {
  readonly numBlocks: number;
  readonly eccPerBlock: number;
  /** Je Codewort im verschachtelten Strom: Nummer des Blocks. */
  readonly blockOfCodeword: Uint16Array;
  /** Je Codewort im verschachtelten Strom: Index innerhalb seines Blocks. */
  readonly indexInBlock: Uint16Array;
  /** Anzahl Datencodewörter je Block. */
  readonly dataPerBlock: readonly number[];
}

/** Verschachtelung (Interleaving) der Blöcke wie in qrcodegen.addEccAndInterleave. */
export function blockLayout(version: number, ecc: EccLevel): BlockLayout {
  const ordinal = eccOrdinal[ecc];
  const numBlocks = tables.NUM_ERROR_CORRECTION_BLOCKS[ordinal]?.[version];
  const eccPerBlock = tables.ECC_CODEWORDS_PER_BLOCK[ordinal]?.[version];
  if (numBlocks === undefined || eccPerBlock === undefined || numBlocks < 1) {
    throw new RangeError('Version oder Fehlerkorrektur ungültig.');
  }
  const raw = codewordLayout(version).totalCodewords;
  const numShort = numBlocks - (raw % numBlocks);
  const shortLen = Math.floor(raw / numBlocks);

  const blockOfCodeword = new Uint16Array(raw);
  const indexInBlock = new Uint16Array(raw);
  let k = 0;
  for (let i = 0; i <= shortLen; i++) {
    for (let b = 0; b < numBlocks; b++) {
      // Alle Blöcke sind auf shortLen + 1 aufgefüllt; die Füllstelle kurzer Blöcke entfällt.
      if (i === shortLen - eccPerBlock && b < numShort) continue;
      blockOfCodeword[k] = b;
      // In kurzen Blöcken verschiebt sich der ECC-Teil um die fehlende Datenstelle.
      indexInBlock[k] = b < numShort && i > shortLen - eccPerBlock ? i - 1 : i;
      k++;
    }
  }
  if (k !== raw) throw new Error('Interleaving inkonsistent.');

  const dataPerBlock = Array.from({ length: numBlocks }, (_, b) => shortLen - eccPerBlock + (b < numShort ? 0 : 1));
  return { numBlocks, eccPerBlock, blockOfCodeword, indexInBlock, dataPerBlock };
}

export interface Damage {
  /** Höchste Zahl betroffener Codewörter in einem einzelnen Block. */
  readonly worstBlock: number;
  /** Korrigierbare Codewörter je Block (Fehler, nicht Auslöschungen). */
  readonly capacity: number;
}

/**
 * Worst Case: Jedes Codewort, das mindestens ein Modul in der Fläche hat,
 * gilt als fehlerhaft (das Logo kann dort beliebig hell oder dunkel wirken).
 */
export function damageOfRect(
  version: number,
  ecc: EccLevel,
  rect: { readonly x: number; readonly y: number; readonly width: number; readonly height: number },
): Damage {
  const { size, codewordOfModule } = codewordLayout(version);
  const blocks = blockLayout(version, ecc);
  const hit = new Set<number>();
  const x0 = Math.max(0, Math.floor(rect.x));
  const y0 = Math.max(0, Math.floor(rect.y));
  const x1 = Math.min(size, Math.ceil(rect.x + rect.width));
  const y1 = Math.min(size, Math.ceil(rect.y + rect.height));
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const cw = codewordOfModule[y * size + x] ?? -1;
      if (cw >= 0) hit.add(cw);
    }
  }
  const perBlock = new Array<number>(blocks.numBlocks).fill(0);
  for (const cw of hit) {
    const b = blocks.blockOfCodeword[cw] ?? 0;
    perBlock[b] = (perBlock[b] ?? 0) + 1;
  }
  return { worstBlock: Math.max(0, ...perBlock), capacity: Math.floor(blocks.eccPerBlock / 2) };
}
