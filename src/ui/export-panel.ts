import { downloadBlob } from '../export/download.ts';
import { type ExportFormat, exportFilename } from '../export/filename.ts';
import { buildPdf } from '../export/pdf.ts';
import {
  DEFAULT_PRINT_MM,
  isPrintSize,
  MIN_MODULE_MM,
  moduleSizeMm,
  type PrintSizeMm,
  printSizesMm,
} from '../export/print-size.ts';
import {
  bitmapToPdfImage,
  canvasPixels,
  canvasToBlob,
  logoBitmap,
  pixelsPerModule,
  renderCanvas,
} from '../export/raster.ts';
import { svgString } from '../export/svg-string.ts';
import { type MessageKey, t } from '../i18n/index.ts';
import type { Design } from '../render/design.ts';
import type { LogoImage, SvgModel } from '../render/svg-model.ts';
import { ensureReader } from '../verify/load-wasm.ts';
import { isExportAllowed, type ReadbackResult, readback } from '../verify/readback.ts';
import { suggestions } from '../verify/suggestions.ts';
import { el, replaceChildren } from './dom.ts';

export const pngTargets = [512, 1024, 2048, 4096] as const;
const DEFAULT_PNG_TARGET = 1024;
/** Auflösung der automatischen Prüfung (Pixel pro Modul). */
const CHECK_PPM = 5;
const CHECK_DELAY_MS = 250;
/** Obergrenze der Kantenlänge für die Rücklese-Prüfung (verhindert 64-MB-Readback auf dem Hauptthread). */
const VERIFY_MAX_SIDE = 1024;

/** Skaliert sehr grosse Export-Canvases (2048/4096 px) für die Rücklese-Prüfung herunter. */
function readPixelsForVerify(source: HTMLCanvasElement): ImageData {
  if (source.width <= VERIFY_MAX_SIDE && source.height <= VERIFY_MAX_SIDE) return canvasPixels(source);
  const scale = VERIFY_MAX_SIDE / Math.max(source.width, source.height);
  const sample = document.createElement('canvas');
  sample.width = Math.max(1, Math.round(source.width * scale));
  sample.height = Math.max(1, Math.round(source.height * scale));
  try {
    const ctx = sample.getContext('2d', { alpha: false });
    if (ctx === null) throw new Error('Canvas nicht verfügbar.');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, sample.width, sample.height);
    return ctx.getImageData(0, 0, sample.width, sample.height);
  } finally {
    sample.width = 0;
    sample.height = 0;
  }
}

/** Arbeitsschritt, in dem ein Export scheitern kann. */
type ExportStep = 'logo' | 'render' | 'file';

const exportFailureKeys: Readonly<Record<ExportStep, MessageKey>> = {
  logo: 'export.failed.logo',
  render: 'export.failed.render',
  file: 'export.failed.file',
};

export interface ExportInput {
  /** null, solange kein gültiger Code vorliegt. */
  readonly model: SvgModel | null;
  readonly payload: string;
  readonly design: Readonly<Design>;
  readonly logo: LogoImage | null;
  readonly typeId: string;
  readonly title: string;
}

export class ExportPanel {
  readonly element: HTMLElement;
  private readonly verifyStatus: HTMLElement;
  private readonly verifyAlert: HTMLElement;
  private readonly exportStatus: HTMLElement;
  private readonly pngSize: HTMLSelectElement;
  private readonly pngActual: HTMLElement;
  private readonly printSize: HTMLSelectElement;
  private readonly printInfo: HTMLElement;
  private readonly buttons: HTMLButtonElement[];
  private input: ExportInput | null = null;
  private generation = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private check: Promise<ReadbackResult> | null = null;
  /** Ergebnis der Prüfung für den aktuellen Stand; Export nur bei «ok». */
  private result: ReadbackResult | null = null;
  private busy = false;

  constructor(initial?: { readonly pngSize?: number; readonly printSize?: PrintSizeMm }) {
    this.verifyStatus = el('p', { className: 'note', attrs: { role: 'status' } });
    this.verifyAlert = el('div', { className: 'verify-alert', attrs: { role: 'alert', hidden: true } });
    this.exportStatus = el('p', { className: 'note muted', attrs: { role: 'status' } });

    this.pngSize = el(
      'select',
      { attrs: { id: 'export-png-size', name: 'export-png-size', 'aria-describedby': 'export-png-actual' } },
      pngTargets.map((px) => el('option', { text: t('export.pngOption', { px }), attrs: { value: String(px) } })),
    );
    const pngTarget =
      initial?.pngSize !== undefined && (pngTargets as readonly number[]).includes(initial.pngSize)
        ? initial.pngSize
        : DEFAULT_PNG_TARGET;
    this.pngSize.value = String(pngTarget);
    this.pngActual = el('p', { className: 'field-help', attrs: { id: 'export-png-actual' } });
    this.pngSize.addEventListener('change', () => {
      this.updatePngActual();
      // Ein PNG-Export kann nur an seiner Grösse scheitern (z. B. Speicher). Die Sperre gilt weiter,
      // bis die neue Prüfung besteht.
      if (this.result !== null && !isExportAllowed(this.result)) this.restartCheck();
    });

    this.printSize = el(
      'select',
      { attrs: { id: 'export-print-size', name: 'export-print-size', 'aria-describedby': 'export-print-info' } },
      printSizesMm.map((mm) => el('option', { text: t('export.printOption', { mm }), attrs: { value: String(mm) } })),
    );
    this.printSize.value = String(initial?.printSize ?? DEFAULT_PRINT_MM);
    this.printInfo = el('p', { className: 'field-help', attrs: { id: 'export-print-info' } });
    this.printSize.addEventListener('change', () => this.updatePrintInfo());

    const button = (format: ExportFormat, key: MessageKey, primary: boolean): HTMLButtonElement => {
      const b = el('button', {
        className: primary ? 'primary export-btn-main' : 'secondary export-btn-sub',
        text: t(key),
        attrs: { type: 'button', id: `export-${format}` },
      });
      b.addEventListener('click', () => void this.export(format));
      return b;
    };
    const pngButton = button('png', 'export.png', true);
    const svgButton = button('svg', 'export.svg', false);
    const pdfButton = button('pdf', 'export.pdf', false);
    this.buttons = [pngButton, svgButton, pdfButton];

    this.element = el('div', { className: 'export-panel' }, [
      this.verifyStatus,
      this.verifyAlert,
      el('div', { className: 'export-actions' }, [
        pngButton,
        el('div', { className: 'export-secondary-row' }, [svgButton, pdfButton]),
      ]),
      el('div', { className: 'field-grid' }, [
        el('div', { className: 'field' }, [
          el('label', { text: t('export.pngSize'), attrs: { for: 'export-png-size' } }),
          this.pngSize,
          this.pngActual,
        ]),
        el('div', { className: 'field' }, [
          el('label', { text: t('export.printSize'), attrs: { for: 'export-print-size' } }),
          this.printSize,
          this.printInfo,
        ]),
      ]),
      el('p', { className: 'field-help', text: t('export.vectorHelp') }),
      this.exportStatus,
    ]);
  }

  get selectedOptions(): { readonly pngSize: number; readonly printSize: PrintSizeMm } {
    return { pngSize: Number(this.pngSize.value), printSize: this.selectedPrintSize() };
  }

  dispose(): void {
    this.generation++;
    clearTimeout(this.timer);
  }

  update(input: ExportInput): void {
    const changed = this.input?.model !== input.model || this.input?.payload !== input.payload;
    this.input = input;
    this.updateButtons();
    this.updatePngActual();
    this.updatePrintInfo();
    if (changed) this.restartCheck();
  }

  /** Verwirft das bisherige Ergebnis (Export gesperrt) und prüft den aktuellen Stand neu. */
  private restartCheck(): void {
    const input = this.input;
    if (input === null) return;
    this.generation++;
    this.check = null;
    this.result = null;
    this.updateButtons();
    clearTimeout(this.timer);
    this.exportStatus.textContent = '';
    if (input.model === null) {
      this.verifyStatus.textContent = t('export.unavailable');
      this.showAlert(null, input);
      return;
    }
    this.verifyStatus.textContent = t('verify.running');
    this.showAlert(null, input);
    const generation = this.generation;
    this.timer = setTimeout(() => void this.runCheck(generation), CHECK_DELAY_MS);
  }

  private updateButtons(): void {
    // Gesperrt, solange kein Code vorliegt, die Prüfung läuft oder der Code nachweislich
    // unlesbar ist. Lädt das Prüfmodul nicht, wird nur gewarnt (Entscheid Nutzer).
    const disabled = this.busy || this.input?.model == null || !isExportAllowed(this.result);
    for (const b of this.buttons) b.disabled = disabled;
  }

  private updatePngActual(): void {
    const model = this.input?.model;
    if (!model) {
      this.pngActual.textContent = '';
      return;
    }
    const ppm = pixelsPerModule(model.size, Number(this.pngSize.value));
    this.pngActual.textContent = t('export.pngActual', { px: ppm * model.size, ppm });
  }

  private selectedPrintSize(): PrintSizeMm {
    const value = Number(this.printSize.value);
    return isPrintSize(value) ? value : DEFAULT_PRINT_MM;
  }

  private updatePrintInfo(): void {
    const model = this.input?.model;
    if (!model) {
      this.printInfo.textContent = '';
      this.printInfo.className = 'field-help';
      return;
    }
    const module = moduleSizeMm(this.selectedPrintSize(), model.size);
    const small = module < MIN_MODULE_MM;
    this.printInfo.textContent = small
      ? `${t('export.printModule', { module: module.toFixed(2) })} ${t('export.printSmall', { min: MIN_MODULE_MM })}`
      : t('export.printModule', { module: module.toFixed(2) });
    this.printInfo.className = small ? 'field-help note warning' : 'field-help';
  }

  /** Startet (oder liefert) die Prüfung für den aktuellen Stand. */
  private currentCheck(): Promise<ReadbackResult> {
    const input = this.input;
    if (input?.model == null) return Promise.resolve({ status: 'error' });
    this.check ??= this.verify(input, CHECK_PPM);
    return this.check;
  }

  private async runCheck(generation: number): Promise<void> {
    let result: ReadbackResult;
    try {
      result = await this.currentCheck();
    } catch {
      result = { status: 'error' };
    }
    if (generation === this.generation) this.showResult(result);
  }

  /**
   * Rastert und liest zurück.
   * Nur ein Ladefehler des WASM-Moduls liefert «unavailable» (Export mit Warnung erlaubt);
   * Fehler beim Rastern oder Dekodieren liefern «error» (Export bleibt gesperrt).
   */
  private async verify(input: ExportInput, ppm: number, canvas?: HTMLCanvasElement): Promise<ReadbackResult> {
    const model = input.model;
    if (model === null) return { status: 'error' };
    try {
      await ensureReader();
    } catch {
      return { status: 'unavailable' };
    }
    let target = canvas;
    try {
      if (target === undefined) {
        const bitmap = input.logo ? await logoBitmap(input.logo) : null;
        target = renderCanvas(model, ppm, bitmap);
      }
      return await readback(readPixelsForVerify(target), input.payload);
    } catch {
      return { status: 'error' };
    } finally {
      if (canvas === undefined && target !== undefined) {
        target.width = 0;
        target.height = 0;
      }
    }
  }

  private showResult(result: ReadbackResult): void {
    const input = this.input;
    if (input === null) return;
    this.result = result;
    this.updateButtons();
    if (result.status === 'ok') {
      this.showAlert(null, input);
      this.verifyStatus.textContent = t('verify.ok');
      this.verifyStatus.className = 'note ok';
      return;
    }
    this.verifyStatus.textContent = '';
    const key: MessageKey =
      result.status === 'mismatch'
        ? 'verify.mismatch'
        : result.status === 'not-found'
          ? 'verify.notFound'
          : result.status === 'unavailable'
            ? 'verify.unavailable'
            : 'verify.error';
    this.showAlert(key, input);
  }

  private showAlert(key: MessageKey | null, input: ExportInput): void {
    this.verifyStatus.className = 'note';
    if (key === null) {
      replaceChildren(this.verifyAlert, []);
      this.verifyAlert.hidden = true;
      return;
    }
    const children: Node[] = [el('p', { className: 'verify-title', text: t(key) })];
    if (key !== 'verify.unavailable') children.push(el('p', { text: t('verify.blocked') }));
    if (key !== 'verify.unavailable') {
      children.push(
        el('p', { text: t('verify.suggestions') }),
        el(
          'ul',
          {},
          suggestions(input.design, input.logo !== null).map((s) => el('li', { text: t(s) })),
        ),
      );
    }
    replaceChildren(this.verifyAlert, children);
    this.verifyAlert.hidden = false;
  }

  private async export(format: ExportFormat): Promise<void> {
    const input = this.input;
    const model = input?.model;
    if (input == null || model == null || this.busy) return;
    const generation = this.generation;
    this.busy = true;
    this.updateButtons();
    this.exportStatus.textContent = t('export.busy');
    // Arbeitsschritt für eine aussagekräftige Fehlermeldung (ohne Inhalte des Codes).
    let step: ExportStep = 'render';
    try {
      let blob: Blob;
      let filename: string;
      let result: ReadbackResult;
      if (format === 'png') {
        // Geprüft wird genau die Grafik, die heruntergeladen wird.
        const ppm = pixelsPerModule(model.size, Number(this.pngSize.value));
        step = 'logo';
        const bitmap = input.logo ? await logoBitmap(input.logo) : null;
        step = 'render';
        const canvas = renderCanvas(model, ppm, bitmap);
        try {
          result = await this.verify(input, ppm, canvas);
          if (!isExportAllowed(result)) {
            this.block(result, generation);
            return;
          }
          step = 'file';
          blob = await canvasToBlob(canvas, 'image/png');
        } finally {
          canvas.width = 0;
          canvas.height = 0;
        }
        filename = exportFilename(input.typeId, 'png', ppm * model.size);
      } else {
        // SVG und PDF entstehen aus demselben Modell wie die geprüfte Rastergrafik.
        result = await this.currentCheck();
        if (!isExportAllowed(result)) {
          this.block(result, generation);
          return;
        }
        const sizeMm = this.selectedPrintSize();
        if (format === 'svg') {
          step = 'file';
          blob = new Blob([svgString(model, input.title, sizeMm)], { type: 'image/svg+xml' });
        } else {
          step = 'logo';
          const image = input.logo ? bitmapToPdfImage(await logoBitmap(input.logo)) : null;
          step = 'file';
          blob = new Blob([(await buildPdf(model, image, sizeMm)) as BlobPart], { type: 'application/pdf' });
        }
        filename = exportFilename(input.typeId, format, sizeMm);
      }
      // Inzwischen geändert? Dann nicht den alten Stand herunterladen.
      if (generation !== this.generation) {
        this.exportStatus.textContent = '';
        return;
      }
      this.showResult(result);
      downloadBlob(blob, filename);
      this.exportStatus.textContent = t('export.done', { file: filename });
    } catch {
      if (generation === this.generation) this.exportStatus.textContent = t(exportFailureKeys[step]);
    } finally {
      this.busy = false;
      this.updateButtons();
    }
  }

  /** Rücklesetest nicht bestanden: keine Datei, deutliche Meldung. */
  private block(result: ReadbackResult, generation: number): void {
    if (generation !== this.generation) return;
    this.showResult(result);
    this.exportStatus.textContent = t('export.blocked');
  }
}
