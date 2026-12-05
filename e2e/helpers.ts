import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { deflateSync } from 'node:zlib';
import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader';

const require = createRequire(import.meta.url);
let ready: Promise<unknown> | null = null;

/** Unabhängige Prüfung im Testprozess: zxing mit der .wasm aus node_modules (nie aus dem Netz). */
export async function decodeImageFile(bytes: Uint8Array): Promise<Uint8Array | null> {
  ready ??= (() => {
    const wasm = readFileSync(require.resolve('zxing-wasm/reader/zxing_reader.wasm'));
    return prepareZXingModule({
      overrides: { wasmBinary: wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength) },
      fireImmediately: true,
    });
  })();
  await ready;
  const results = await readBarcodes(bytes, { formats: ['QRCode'], tryInvert: false, maxNumberOfSymbols: 1 });
  return results.find((r) => r.isValid)?.bytes ?? null;
}

export const utf8 = (text: string): Uint8Array => new TextEncoder().encode(text);

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of data) {
    crc ^= byte;
    for (let k = 0; k < 8; k++) crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/** Erzeugt ein RGBA-PNG – für Logo-Testdateien ohne eingecheckte Binärdateien. */
export function makePng(
  width: number,
  height: number,
  rgba: (x: number, y: number) => [number, number, number, number],
): Buffer {
  const chunk = (type: string, data: Buffer): Buffer => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, crc]);
  };
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    for (let x = 0; x < width; x++) raw.set(rgba(x, y), y * (width * 4 + 1) + 1 + x * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** Einfaches «Logo»: roter, abgerundeter Balken mit weissem Punkt, transparenter Rand. */
export function logoPng(): Buffer {
  const w = 240;
  const h = 120;
  return makePng(w, h, (x, y) => {
    const inside = x > 8 && x < w - 8 && y > 8 && y < h - 8;
    const dot = (x - w / 2) ** 2 + (y - h / 2) ** 2 < 30 ** 2;
    if (!inside) return [0, 0, 0, 0];
    return dot ? [255, 255, 255, 255] : [200, 30, 40, 255];
  });
}
