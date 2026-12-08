import { type MessageKey, t } from '../i18n/index.ts';
import { LOGO_MAX_BYTES, LOGO_MAX_DIMENSION } from '../logo/inspect.ts';
import { type LoadError, loadLogo } from '../logo/load.ts';
import type { Design } from '../render/design.ts';
import { clampLogoArea, LOGO_AREA_MAX, LOGO_AREA_MIN, type LogoPlate, logoPlates } from '../render/logo-layout.ts';
import type { LogoImage } from '../render/svg-model.ts';
import { el } from './dom.ts';
import type { Store } from './state.ts';

const SVG_NS = 'http://www.w3.org/2000/svg';
const limits = { maxMb: LOGO_MAX_BYTES / (1024 * 1024), maxPx: LOGO_MAX_DIMENSION };

const errorKeys: Readonly<Record<LoadError, MessageKey>> = {
  empty: 'error.logo.empty',
  'too-large': 'error.logo.tooLarge',
  svg: 'error.logo.svg',
  unsupported: 'error.logo.unsupported',
  invalid: 'error.logo.invalid',
  dimensions: 'error.logo.dimensions',
  decode: 'error.logo.decode',
};

function uploadIcon(): SVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '22');
  svg.setAttribute('height', '22');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.8');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  for (const d of ['M12 15V4', 'M7.5 8.5L12 4l4.5 4.5', 'M4 17v2a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-2']) {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}

export class LogoForm {
  readonly element: HTMLElement;
  private readonly status: HTMLElement;
  private readonly error: HTMLElement;
  private readonly removeButton: HTMLButtonElement;
  private readonly options: HTMLElement;
  private readonly sizeInput: HTMLInputElement;
  private readonly sizeOutput: HTMLOutputElement;
  /** Nur das Ergebnis der zuletzt gewählten Datei übernehmen. */
  private generation = 0;
  private errorCode: LoadError | null = null;

  constructor(
    private readonly store: Store,
    initialError: LoadError | null = null,
  ) {
    const design = store.current.design;

    const fileInput = el('input', {
      className: 'sr-only',
      attrs: {
        type: 'file',
        id: 'logo-file',
        name: 'logo-file',
        // Nur ein Hinweis für den Dateidialog; geprüft wird per Magic Bytes.
        accept: 'image/png,image/jpeg,image/webp',
        'aria-describedby': 'logo-file-help',
      },
    });
    fileInput.addEventListener('change', () => {
      const file = fileInput.files?.[0];
      // Auswahl sofort zurücksetzen: keine Referenz auf die Datei behalten,
      // und dieselbe Datei kann erneut gewählt werden.
      fileInput.value = '';
      if (file !== undefined) void this.handleFile(file);
    });

    const chooseButton = el('button', {
      className: 'secondary logo-choose',
      text: t('logo.choose'),
      attrs: { type: 'button' },
    });
    chooseButton.addEventListener('click', () => fileInput.click());

    this.status = el('p', { className: 'note', attrs: { role: 'status' } });
    this.error = el('p', { className: 'field-error', attrs: { role: 'alert', hidden: true } });
    if (initialError !== null) {
      this.showError(initialError);
    } else if (store.current.logo !== null) {
      this.status.textContent = t('logo.loaded', {
        width: store.current.logo.width,
        height: store.current.logo.height,
      });
    }

    this.removeButton = el('button', {
      className: 'secondary',
      text: t('logo.remove'),
      attrs: { type: 'button', hidden: true },
    });
    this.removeButton.addEventListener('click', () => {
      this.generation++;
      store.setLogo(null);
      this.showStatus(t('logo.removed'));
      chooseButton.focus();
    });

    const dropzone = el('div', { className: 'logo-dropzone' }, [
      el('div', { className: 'logo-drop-info' }, [
        el('span', { className: 'logo-drop-icon' }, [uploadIcon()]),
        el('div', {}, [
          el('label', { className: 'logo-drop-title', text: t('logo.dropTitle'), attrs: { for: 'logo-file' } }),
          el('p', { className: 'field-help', text: t('logo.help', limits), attrs: { id: 'logo-file-help' } }),
        ]),
      ]),
      el('div', { className: 'logo-drop-actions' }, [fileInput, chooseButton, this.removeButton]),
    ]);

    dropzone.addEventListener('dragover', (event) => {
      event.preventDefault();
      dropzone.classList.add('dragging');
    });
    dropzone.addEventListener('dragleave', () => {
      dropzone.classList.remove('dragging');
    });
    dropzone.addEventListener('drop', (event) => {
      event.preventDefault();
      dropzone.classList.remove('dragging');
      const file = event.dataTransfer?.files[0];
      if (file !== undefined) void this.handleFile(file);
    });

    this.sizeInput = el('input', {
      attrs: {
        type: 'range',
        id: 'logo-size',
        name: 'logo-size',
        min: String(LOGO_AREA_MIN),
        max: String(LOGO_AREA_MAX),
        step: '1',
        value: String(design.logoArea),
        'aria-describedby': 'logo-size-help',
      },
    });
    this.sizeOutput = el('output', { attrs: { for: 'logo-size', 'aria-hidden': 'true' } });
    this.sizeInput.addEventListener('input', () => {
      store.setDesign({ logoArea: clampLogoArea(Number(this.sizeInput.value)) });
    });

    const plateSelect = el(
      'select',
      { attrs: { id: 'logo-plate', name: 'logo-plate' } },
      logoPlates.map((value) => el('option', { text: t(`option.plate.${value}`), attrs: { value } })),
    );
    plateSelect.value = design.logoPlate;
    plateSelect.addEventListener('change', () => {
      const value = logoPlates.find((p): p is LogoPlate => p === plateSelect.value);
      if (value !== undefined) store.setDesign({ logoPlate: value });
    });

    this.options = el('div', { className: 'field-grid', attrs: { hidden: true } }, [
      el('div', { className: 'field' }, [
        el('label', { text: t('logo.size'), attrs: { for: 'logo-size' } }),
        el('div', { className: 'range-row' }, [this.sizeInput, this.sizeOutput]),
        el('p', { className: 'field-help', text: t('logo.sizeHelp'), attrs: { id: 'logo-size-help' } }),
      ]),
      el('div', { className: 'field' }, [
        el('label', { text: t('logo.plate'), attrs: { for: 'logo-plate' } }),
        plateSelect,
      ]),
    ]);

    this.element = el('div', { className: 'logo-form' }, [dropzone, this.status, this.error, this.options]);
  }

  get lastError(): LoadError | null {
    return this.errorCode;
  }

  dispose(): void {
    this.generation++;
  }

  update(design: Readonly<Design>, logo: LogoImage | null): void {
    const text = t('logo.sizeValue', { percent: design.logoArea });
    this.sizeOutput.textContent = text;
    this.sizeInput.setAttribute('aria-valuetext', text);
    this.options.hidden = logo === null;
    this.removeButton.hidden = logo === null;
  }

  private async handleFile(file: File): Promise<void> {
    const generation = ++this.generation;
    this.showStatus(t('logo.loading'));
    const result = await loadLogo(file);
    if (generation !== this.generation) return; // inzwischen neue Auswahl, entfernt oder Sprache gewechselt

    if (result.ok) {
      this.store.setLogo(result.logo);
      this.showStatus(t('logo.loaded', { width: result.logo.width, height: result.logo.height }));
    } else {
      this.showError(result.error);
    }
  }

  private showStatus(text: string): void {
    this.errorCode = null;
    this.status.textContent = text;
    this.error.textContent = '';
    this.error.hidden = true;
  }

  private showError(code: LoadError): void {
    this.errorCode = code;
    this.status.textContent = '';
    this.error.textContent = t(errorKeys[code], limits);
    this.error.hidden = false;
  }
}
