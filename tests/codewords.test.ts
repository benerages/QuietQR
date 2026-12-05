/**
 * Prüft die nachgebildete Codewort-Zuordnung gegen echte, von qrcodegen
 * erzeugte Codes: Die Bits werden über die Zuordnung ausgelesen, entmaskiert,
 * in Blöcke zurücksortiert und mit Nutzdaten sowie Reed-Solomon-Prüfwerten
 * verglichen. Stimmt auch nur ein Modul nicht, schlägt der Test fehl.
 */
import { describe, expect, it } from 'vitest';
import {
  alignmentPositions,
  blockLayout,
  codewordLayout,
  damageOfRect,
  functionModules,
  sizeOfVersion,
} from '../src/qr/codewords.ts';
import { type EccLevel, eccLevels } from '../src/qr/encode.ts';
import { qrcodegen } from '../src/qr/vendor/qrcodegen.ts';

interface VendorPrivate {
  getNumRawDataModules(version: number): number;
  reedSolomonComputeDivisor(degree: number): number[];
  reedSolomonComputeRemainder(data: readonly number[], divisor: readonly number[]): number[];
}
const vendor = qrcodegen.QrCode as unknown as VendorPrivate;

const eccMap: Record<EccLevel, qrcodegen.QrCode.Ecc> = {
  L: qrcodegen.QrCode.Ecc.LOW,
  M: qrcodegen.QrCode.Ecc.MEDIUM,
  Q: qrcodegen.QrCode.Ecc.QUARTILE,
  H: qrcodegen.QrCode.Ecc.HIGH,
};

function maskBit(mask: number, x: number, y: number): boolean {
  switch (mask) {
    case 0:
      return (x + y) % 2 === 0;
    case 1:
      return y % 2 === 0;
    case 2:
      return x % 3 === 0;
    case 3:
      return (x + y) % 3 === 0;
    case 4:
      return (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0;
    case 5:
      return ((x * y) % 2) + ((x * y) % 3) === 0;
    case 6:
      return (((x * y) % 2) + ((x * y) % 3)) % 2 === 0;
    default:
      return (((x + y) % 2) + ((x * y) % 3)) % 2 === 0;
  }
}

/** Liest alle Blöcke (Daten + ECC) eines Codes über die nachgebildete Zuordnung. */
function readBlocks(code: qrcodegen.QrCode, ecc: EccLevel): number[][] {
  const layout = codewordLayout(code.version);
  const blocks = blockLayout(code.version, ecc);
  const stream = new Array<number>(layout.totalCodewords).fill(0);
  for (let y = 0; y < code.size; y++) {
    for (let x = 0; x < code.size; x++) {
      const index = y * code.size + x;
      const cw = layout.codewordOfModule[index] ?? -1;
      if (cw < 0) continue;
      const bit = code.getModule(x, y) !== maskBit(code.mask, x, y);
      if (bit) stream[cw] = (stream[cw] ?? 0) | (0x80 >> (layout.bitOfModule[index] ?? 0));
    }
  }
  const result: number[][] = Array.from({ length: blocks.numBlocks }, () => []);
  stream.forEach((value, k) => {
    const block = result[blocks.blockOfCodeword[k] ?? 0];
    if (block) block[blocks.indexInBlock[k] ?? 0] = value;
  });
  return result;
}

describe('Funktionsmodule', () => {
  it.each(Array.from({ length: 40 }, (_, i) => i + 1))('Version %i: Anzahl Datenmodule stimmt', (version) => {
    const map = functionModules(version);
    const data = map.reduce((sum, f) => sum + (f === 0 ? 1 : 0), 0);
    expect(data).toBe(vendor.getNumRawDataModules(version));
  });

  it('kennt die Ausrichtungsmuster nach Norm (Stichproben)', () => {
    expect(alignmentPositions(1)).toEqual([]);
    expect(alignmentPositions(2)).toEqual([6, 18]);
    expect(alignmentPositions(7)).toEqual([6, 22, 38]);
    expect(alignmentPositions(32)).toEqual([6, 34, 60, 86, 112, 138]);
    expect(alignmentPositions(40)).toEqual([6, 30, 58, 86, 114, 142, 170]);
  });
});

describe('Codewort-Zuordnung', () => {
  // Passt in Byte-Modus auch in Version 1-H (höchstens 7 Byte).
  const payload = 'qr-ok!';
  const bytes = [...new TextEncoder().encode(payload)];

  for (const ecc of eccLevels) {
    it(`liest Nutzdaten und ECC in allen Versionen zurück (Stufe ${ecc})`, () => {
      for (let version = 1; version <= 40; version++) {
        const segments = [qrcodegen.QrSegment.makeBytes(bytes)];
        const code = qrcodegen.QrCode.encodeSegments(segments, eccMap[ecc], version, version, version % 8, false);
        const layout = blockLayout(version, ecc);
        const blocks = readBlocks(code, ecc);

        // Datencodewörter in Blockreihenfolge aneinanderhängen.
        const data = blocks.flatMap((block, b) => block.slice(0, layout.dataPerBlock[b]));
        // Byte-Modus: 4 Bit Modus (0100), dann 8 bzw. 16 Bit Länge, dann die Bytes.
        const countBits = version <= 9 ? 8 : 16;
        let bitPos = 0;
        const read = (n: number): number => {
          let v = 0;
          for (let i = 0; i < n; i++, bitPos++) v = (v << 1) | (((data[bitPos >> 3] ?? 0) >> (7 - (bitPos & 7))) & 1);
          return v;
        };
        expect(read(4), `v${version}`).toBe(0b0100);
        expect(read(countBits), `v${version}`).toBe(bytes.length);
        expect(
          Array.from({ length: bytes.length }, () => read(8)),
          `v${version}`,
        ).toEqual(bytes);

        // ECC-Teil jedes Blocks muss zu seinen Daten passen.
        const divisor = vendor.reedSolomonComputeDivisor(layout.eccPerBlock);
        blocks.forEach((block, b) => {
          const dataLen = layout.dataPerBlock[b] ?? 0;
          const expected = vendor.reedSolomonComputeRemainder(block.slice(0, dataLen), divisor);
          expect(block.slice(dataLen), `v${version} Block ${b}`).toEqual(expected);
        });
      }
    });
  }
});

describe('Schadensberechnung', () => {
  it('leere Fläche betrifft nichts, volle Fläche alles', () => {
    const size = sizeOfVersion(5);
    expect(damageOfRect(5, 'H', { x: 0, y: 0, width: 0, height: 0 }).worstBlock).toBe(0);
    const all = damageOfRect(5, 'H', { x: 0, y: 0, width: size, height: size });
    const blocks = blockLayout(5, 'H');
    const longest = Math.max(...blocks.dataPerBlock) + blocks.eccPerBlock;
    expect(all.worstBlock).toBe(longest);
    expect(all.capacity).toBe(11);
  });

  it('ist monoton: grössere Fläche, nie weniger Schaden', () => {
    const size = sizeOfVersion(10);
    let previous = 0;
    for (let side = 1; side <= size - 18; side += 2) {
      const offset = (size - side) / 2;
      const { worstBlock } = damageOfRect(10, 'H', { x: offset, y: offset, width: side, height: side });
      expect(worstBlock).toBeGreaterThanOrEqual(previous);
      previous = worstBlock;
    }
  });
});
