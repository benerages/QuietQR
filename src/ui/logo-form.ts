import { type MessageKey, t } from '../i18n/index.ts';
import { LOGO_MAX_BYTES, LOGO_MAX_DIMENSION } from '../logo/inspect.ts';
import { type LoadError, loadLogo } from '../logo/load.ts';
import type { Design } from '../render/design.ts';
import { clampLogoArea, LOGO_AREA_MAX, LOGO_AREA_MIN, type LogoPlate, logoPlates } from '../render/logo-layout.ts';
import type { LogoImage } from '../render/svg-model.ts';
import { el } from './dom.ts';
import type { Store } from './state.ts';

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

  constructor(private readonly store: Store) {
    const design = store.current.design;

    const fileInput = el('input', {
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

    this.status = el('p', { className: 'note', attrs: { role: 'status' } });
    this.error = el('p', { className: 'field-error', attrs: { role: 'alert', hidden: true } });

    this.removeButton = el('button', {
      className: 'secondary',
      text: t('logo.remove'),
      attrs: { type: 'button', hidden: true },
    });
    this.removeButton.addEventListener('click', () => {
      this.generation++;
      store.setLogo(null);
      this.showStatus(t('logo.removed'));
      fileInput.focus();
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

    this.element = el('div', { className: 'logo-form' }, [
      el('div', { className: 'field' }, [
        el('label', { text: t('logo.file'), attrs: { for: 'logo-file' } }),
        el('div', { className: 'input-row' }, [fileInput, this.removeButton]),
        el('p', { className: 'field-help', text: t('logo.help', limits), attrs: { id: 'logo-file-help' } }),
        this.status,
        this.error,
      ]),
      this.options,
    ]);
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
    const result = await loadLogo(file).catch(() => ({ ok: false as const, error: 'decode' as const }));
    if (generation !== this.generation) return; // inzwischen neue Auswahl oder entfernt

    if (result.ok) {
      this.store.setLogo(result.logo);
      this.showStatus(t('logo.loaded', { width: result.logo.width, height: result.logo.height }));
    } else {
      this.showError(t(errorKeys[result.error], limits));
    }
  }

  private showStatus(text: string): void {
    this.status.textContent = text;
    this.error.textContent = '';
    this.error.hidden = true;
  }

  private showError(text: string): void {
    this.status.textContent = '';
    this.error.textContent = text;
    this.error.hidden = false;
  }
}
