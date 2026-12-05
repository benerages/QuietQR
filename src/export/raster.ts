/**
 * Rastert das Modell auf eine Canvas – für den PNG-Export und die
 * Rücklese-Prüfung. Gezeichnet wird mit Path2D direkt aus den Pfaden des
 * Modells; das Logo kommt aus dem selbst erzeugten PNG. Kein SVG-als-Bild,
 * keine Fremdquellen.
 */
import type { LogoImage, SvgModel } from '../render/svg-model.ts';
import { LOGO_PLATE_COLOR } from '../render/svg-model.ts';
import type { PdfImage } from './pdf.ts';

/** Grösste Kantenlänge einer Export-Canvas. */
export const RASTER_MAX = 4096;

function dataUrlBytes(dataUrl: string): Uint8Array {
  const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

let cached: { readonly dataUrl: string; readonly bitmap: Promise<ImageBitmap> } | null = null;

function releaseCached(): void {
  if (cached === null) return;
  const old = cached.bitmap;
  cached = null;
  // Verzögert schliessen, damit laufende synchrone drawImage-Aufrufe im selben Turn noch fertig werden.
  void old.then(
    (bitmap) => setTimeout(() => bitmap.close(), 0),
    () => {},
  );
}

/** Gibt ein zwischengespeichertes Logo-ImageBitmap frei (z. B. wenn das Logo entfernt wird). */
export function clearLogoBitmapCache(): void {
  releaseCached();
}

/** Dekodiert das normalisierte Logo (zwischengespeichert für das aktuelle Logo). */
export function logoBitmap(logo: LogoImage): Promise<ImageBitmap> {
  if (cached?.dataUrl !== logo.dataUrl) {
    releaseCached();
    const blob = new Blob([dataUrlBytes(logo.dataUrl) as BlobPart], { type: 'image/png' });
    const promise = createImageBitmap(blob).catch((error: unknown) => {
      if (cached?.bitmap === promise) cached = null;
      throw error;
    });
    cached = { dataUrl: logo.dataUrl, bitmap: promise };
  }
  return cached.bitmap;
}

/** Pixel pro Modul für eine gewünschte Kantenlänge (ganzzahlig → scharfe Kanten). */
export function pixelsPerModule(modelSize: number, target: number): number {
  return Math.max(1, Math.floor(Math.min(target, RASTER_MAX) / modelSize));
}

export function renderCanvas(model: SvgModel, ppm: number, logo: ImageBitmap | null): HTMLCanvasElement {
  const side = model.size * ppm;
  if (side > RASTER_MAX) throw new Error('Bild zu gross.');
  const canvas = document.createElement('canvas');
  canvas.width = side;
  canvas.height = side;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (ctx === null) throw new Error('Canvas nicht verfügbar.');

  ctx.scale(ppm, ppm);
  ctx.fillStyle = model.background;
  ctx.fillRect(0, 0, model.size, model.size);
  ctx.fillStyle = model.foreground;
  if (model.modulesPath !== '') ctx.fill(new Path2D(model.modulesPath));
  ctx.fill(new Path2D(model.findersPath), 'evenodd');

  if (model.logo !== null) {
    const { plate, image } = model.logo;
    if (plate !== null) {
      ctx.fillStyle = LOGO_PLATE_COLOR;
      ctx.beginPath();
      ctx.roundRect(plate.x, plate.y, plate.width, plate.height, plate.radius);
      ctx.fill();
    }
    if (logo !== null) {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(logo, image.x, image.y, image.width, image.height);
    }
  }
  return canvas;
}

export function canvasPixels(canvas: HTMLCanvasElement): ImageData {
  const ctx = canvas.getContext('2d');
  if (ctx === null) throw new Error('Canvas nicht verfügbar.');
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

export function canvasToBlob(canvas: HTMLCanvasElement, type: 'image/png'): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Export fehlgeschlagen.'))), type),
  );
}

/** Zerlegt das Logo in RGB und Alpha für den PDF-Export. */
export function bitmapToPdfImage(bitmap: ImageBitmap): PdfImage {
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext('2d');
  if (ctx === null) throw new Error('Canvas nicht verfügbar.');
  ctx.drawImage(bitmap, 0, 0);
  const { data } = ctx.getImageData(0, 0, bitmap.width, bitmap.height);
  const pixels = bitmap.width * bitmap.height;
  const rgb = new Uint8Array(pixels * 3);
  const alpha = new Uint8Array(pixels);
  let opaque = true;
  for (let i = 0; i < pixels; i++) {
    rgb[i * 3] = data[i * 4] ?? 0;
    rgb[i * 3 + 1] = data[i * 4 + 1] ?? 0;
    rgb[i * 3 + 2] = data[i * 4 + 2] ?? 0;
    const a = data[i * 4 + 3] ?? 255;
    alpha[i] = a;
    if (a !== 255) opaque = false;
  }
  canvas.width = 0;
  canvas.height = 0;
  return { width: bitmap.width, height: bitmap.height, rgb, alpha: opaque ? null : alpha };
}
