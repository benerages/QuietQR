/**
 * Rücklese-Prüfung mit zxing-wasm (ZXing C++ als WebAssembly).
 *
 * - Die .wasm-Datei wird NIE von der Bibliothek selbst geladen (deren Standard
 *   wäre ein CDN). Der Aufrufer übergibt die Binärdaten (`wasmBinary`); im
 *   Browser stammen sie vom eigenen Server und sind per SRI geprüft.
 * - Verglichen werden die Rohbytes des gelesenen Codes mit der UTF-8-Kodierung
 *   des erwarteten Inhalts – exakt, ohne Zeichensatz-Raterei.
 * - tryInvert ist aus: Viele Handy-Scanner lesen invertierte Codes nicht,
 *   also soll auch die Prüfung sie nicht «wohlwollend» akzeptieren.
 */
import { prepareZXingModule, type ReaderOptions, readBarcodes } from 'zxing-wasm/reader';

export const readerOptions: ReaderOptions = {
  formats: ['QRCode'],
  tryHarder: true,
  tryRotate: false,
  tryInvert: false,
  tryDownscale: true,
  tryDenoise: false,
  maxNumberOfSymbols: 1,
  textMode: 'Plain',
  characterSet: 'UTF8',
};

/** Pixeldaten wie ImageData (RGBA, 8 Bit je Kanal). */
export interface Pixels {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray;
}

export type ReadbackResult =
  | { readonly status: 'ok' }
  | { readonly status: 'not-found' }
  | { readonly status: 'mismatch' }
  | { readonly status: 'unavailable' }
  | { readonly status: 'error' };

/**
 * Export erlaubt bei bestandener Prüfung – und, mit Warnung, wenn das Prüfmodul
 * nicht geladen werden konnte. Unlesbare oder abweichende Codes und Fehler während
 * der Prüfung selbst («error») bleiben gesperrt.
 */
export function isExportAllowed(result: ReadbackResult | null): boolean {
  return result?.status === 'ok' || result?.status === 'unavailable';
}

let prepared: Promise<unknown> | null = null;
let initialized = false;

/**
 * Initialisiert zxing mit den übergebenen Binärdaten. locateFile wird nur
 * überschrieben, damit nie ein externer Pfad entsteht – geladen wird nichts.
 */
export function initReader(wasmBinary: ArrayBuffer): Promise<unknown> {
  prepared ??= prepareZXingModule({
    overrides: {
      wasmBinary,
      locateFile: (path: string) => path,
    },
    fireImmediately: true,
  })
    .then((mod) => {
      initialized = true;
      return mod;
    })
    .catch((error: unknown) => {
      prepared = null; // später erneut versuchen dürfen
      initialized = false;
      throw error;
    });
  return prepared;
}

export function isReaderInitialized(): boolean {
  return initialized;
}

export function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((value, i) => value === b[i]);
}

/** Liest den Code aus den Pixeln und vergleicht mit dem erwarteten Inhalt. */
export async function readback(pixels: Pixels, expected: string): Promise<ReadbackResult> {
  if (prepared === null) return { status: 'unavailable' };
  await prepared;
  // zxing erkennt Pixeldaten an width/height/data; ImageData selbst gibt es in Node nicht.
  const input = pixels as unknown as Parameters<typeof readBarcodes>[0];
  const results = await readBarcodes(input, readerOptions);
  const first = results.find((r) => r.isValid && r.format === 'QRCode');
  if (first === undefined) return { status: 'not-found' };
  return bytesEqual(first.bytes, new TextEncoder().encode(expected)) ? { status: 'ok' } : { status: 'mismatch' };
}
