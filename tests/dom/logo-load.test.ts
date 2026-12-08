/**
 * Fehlerpfade von loadLogo. Vitest läuft unter Node; die Browser-APIs
 * (createImageBitmap, Canvas, FileReader) werden je Test nachgebildet.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LOGO_MAX_BYTES, LOGO_MAX_DIMENSION } from '../../src/logo/inspect.ts';
import { loadLogo } from '../../src/logo/load.ts';

const u32be = (v: number): number[] => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255];

/** Minimaler PNG-Header (Signatur + IHDR) mit den angegebenen Abmessungen. */
function pngHeader(width: number, height: number): Uint8Array<ArrayBuffer> {
  return new Uint8Array([
    0x89,
    0x50,
    0x4e,
    0x47,
    0x0d,
    0x0a,
    0x1a,
    0x0a,
    ...u32be(13),
    ...[...'IHDR'].map((c) => c.charCodeAt(0)),
    ...u32be(width),
    ...u32be(height),
    8,
    6,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
  ]);
}

const PNG_DATA_URL = `data:image/png;base64,${btoa(String.fromCharCode(...pngHeader(1, 1)))}`;

interface BrowserStubs {
  readonly bitmap?: { width: number; height: number };
  readonly decodeFails?: boolean;
  readonly noContext?: boolean;
  readonly toBlobNull?: boolean;
  readonly dataUrl?: string;
}

/** Bildet die Browser-APIs nach; liefert die Bitmap-Attrappe für Prüfungen. */
function stubBrowser(options: BrowserStubs = {}): { close: ReturnType<typeof vi.fn> } {
  const close = vi.fn();
  const { width = 64, height = 32 } = options.bitmap ?? {};
  vi.stubGlobal(
    'createImageBitmap',
    vi.fn(async () => {
      if (options.decodeFails) throw new DOMException('Dekodieren fehlgeschlagen', 'InvalidStateError');
      return { width, height, close };
    }),
  );
  vi.stubGlobal('document', {
    createElement: () => ({
      width: 0,
      height: 0,
      getContext: () =>
        options.noContext ? null : { drawImage: vi.fn(), imageSmoothingEnabled: false, imageSmoothingQuality: 'low' },
      toBlob: (callback: (blob: Blob | null) => void) =>
        callback(options.toBlobNull ? null : new Blob([new Uint8Array([1])], { type: 'image/png' })),
    }),
  });
  vi.stubGlobal(
    'FileReader',
    class {
      result: string | null = null;
      error: DOMException | null = null;
      private readonly handlers = new Map<string, () => void>();
      addEventListener(type: string, handler: () => void): void {
        this.handlers.set(type, handler);
      }
      readAsDataURL(): void {
        this.result = options.dataUrl ?? PNG_DATA_URL;
        queueMicrotask(() => this.handlers.get('load')?.());
      }
    },
  );
  return { close };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Logo laden: Fehlerpfade', () => {
  it('lehnt leere und zu grosse Dateien vor dem Einlesen ab', async () => {
    stubBrowser();
    expect(await loadLogo(new Blob([]))).toEqual({ ok: false, error: 'empty' });
    const tooLarge = { size: LOGO_MAX_BYTES + 1, arrayBuffer: vi.fn() } as unknown as Blob;
    expect(await loadLogo(tooLarge)).toEqual({ ok: false, error: 'too-large' });
    expect(tooLarge.arrayBuffer).not.toHaveBeenCalled();
  });

  it('meldet einen Lesefehler als «decode»', async () => {
    stubBrowser();
    const broken = { size: 10, arrayBuffer: () => Promise.reject(new Error('Lesefehler')) } as unknown as Blob;
    expect(await loadLogo(broken)).toEqual({ ok: false, error: 'decode' });
  });

  it('lehnt SVG und unbekannte Formate anhand der Magic Bytes ab, ohne zu dekodieren', async () => {
    stubBrowser();
    expect(await loadLogo(new Blob(['<svg xmlns="http://www.w3.org/2000/svg"/>']))).toEqual({
      ok: false,
      error: 'svg',
    });
    expect(await loadLogo(new Blob(['GIF89a......']))).toEqual({ ok: false, error: 'unsupported' });
    expect(createImageBitmap).not.toHaveBeenCalled();
  });

  it('meldet ein nicht dekodierbares Bild als «decode»', async () => {
    stubBrowser({ decodeFails: true });
    expect(await loadLogo(new Blob([pngHeader(64, 32)]))).toEqual({ ok: false, error: 'decode' });
  });

  it('prüft die Abmessungen nach dem Dekodieren erneut und gibt die Bitmap frei', async () => {
    const { close } = stubBrowser({ bitmap: { width: LOGO_MAX_DIMENSION + 1, height: 10 } });
    expect(await loadLogo(new Blob([pngHeader(64, 32)]))).toEqual({ ok: false, error: 'dimensions' });
    expect(close).toHaveBeenCalledOnce();
  });

  it('meldet fehlende Canvas und gescheiterte PNG-Erzeugung als «decode»', async () => {
    const noContext = stubBrowser({ noContext: true });
    expect(await loadLogo(new Blob([pngHeader(64, 32)]))).toEqual({ ok: false, error: 'decode' });
    expect(noContext.close).toHaveBeenCalledOnce();

    vi.unstubAllGlobals();
    const noBlob = stubBrowser({ toBlobNull: true });
    expect(await loadLogo(new Blob([pngHeader(64, 32)]))).toEqual({ ok: false, error: 'decode' });
    expect(noBlob.close).toHaveBeenCalledOnce();
  });

  it('akzeptiert als Ergebnis nur eine PNG-Data-URL', async () => {
    stubBrowser({ dataUrl: 'data:image/svg+xml;base64,PHN2Zy8+' });
    expect(await loadLogo(new Blob([pngHeader(64, 32)]))).toEqual({ ok: false, error: 'decode' });
  });

  it('liefert im Erfolgsfall das neu gerenderte PNG', async () => {
    stubBrowser({ bitmap: { width: 64, height: 32 } });
    expect(await loadLogo(new Blob([pngHeader(64, 32)]))).toEqual({
      ok: true,
      logo: { dataUrl: PNG_DATA_URL, width: 64, height: 32 },
    });
  });
});
