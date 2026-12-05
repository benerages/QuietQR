/**
 * Lädt ein Logo vollständig lokal im Browser:
 *
 * 1. Dateigrösse prüfen (vor dem Einlesen).
 * 2. Magic Bytes und Abmessungen aus dem Header prüfen (vor dem Dekodieren).
 * 3. Mit createImageBitmap dekodieren und die tatsächlichen Abmessungen erneut prüfen.
 * 4. Auf eine Canvas zeichnen und als *neues* PNG exportieren. Dadurch fallen
 *    Metadaten (EXIF, GPS, ICC-Kommentare, eingebettete Daten) weg, und es
 *    gelangt nur noch ein selbst erzeugtes PNG in Vorschau und Export.
 *
 * Nichts davon verlässt den Browser; das Ergebnis liegt nur im Arbeitsspeicher.
 */
import { isPngDataUrl, type LogoImage } from '../render/svg-model.ts';
import {
  checkFileSize,
  type InspectError,
  inspectImage,
  LOGO_MAX_DIMENSION,
  mimeOf,
  normalizedSize,
} from './inspect.ts';

export type LoadError = InspectError | 'decode';

export type LoadResult =
  | { readonly ok: true; readonly logo: LogoImage }
  | { readonly ok: false; readonly error: LoadError };

function readAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener('load', () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Unerwartetes Ergebnis.'));
    });
    reader.addEventListener('error', () => reject(reader.error ?? new Error('Lesefehler.')));
    reader.readAsDataURL(blob);
  });
}

function canvasToPng(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
}

export async function loadLogo(file: Blob): Promise<LoadResult> {
  const sizeError = checkFileSize(file.size);
  if (sizeError !== null) return { ok: false, error: sizeError };

  let bytes: Uint8Array<ArrayBuffer>;
  try {
    bytes = new Uint8Array(await file.arrayBuffer());
  } catch {
    return { ok: false, error: 'decode' };
  }
  const header = inspectImage(bytes);
  if (!header.ok) return { ok: false, error: header.error };

  // Neuer Blob mit dem *erkannten* Typ – der vom Browser gemeldete Typ zählt nicht.
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(new Blob([bytes], { type: mimeOf[header.format] }));
  } catch {
    return { ok: false, error: 'decode' };
  }

  const canvas = document.createElement('canvas');
  try {
    // Zweite Prüfung nach dem Dekodieren (Header und Inhalt könnten abweichen).
    if (
      bitmap.width < 1 ||
      bitmap.height < 1 ||
      bitmap.width > LOGO_MAX_DIMENSION ||
      bitmap.height > LOGO_MAX_DIMENSION
    ) {
      return { ok: false, error: 'dimensions' };
    }
    const target = normalizedSize(bitmap.width, bitmap.height);
    canvas.width = target.width;
    canvas.height = target.height;
    const context = canvas.getContext('2d');
    if (context === null) return { ok: false, error: 'decode' };
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
    context.drawImage(bitmap, 0, 0, target.width, target.height);

    const png = await canvasToPng(canvas);
    if (png === null) return { ok: false, error: 'decode' };
    const dataUrl = await readAsDataUrl(png);
    if (!isPngDataUrl(dataUrl)) return { ok: false, error: 'decode' };
    return { ok: true, logo: { dataUrl, width: target.width, height: target.height } };
  } catch {
    return { ok: false, error: 'decode' };
  } finally {
    bitmap.close();
    // Speicher der Canvas sofort freigeben.
    canvas.width = 0;
    canvas.height = 0;
  }
}
