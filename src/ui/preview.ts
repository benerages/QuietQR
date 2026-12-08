import type { ContentResult } from '../content/index.ts';
import { t } from '../i18n/index.ts';
import type { EccLevel, EncodeResult } from '../qr/encode.ts';
import { createSvgElement } from '../render/svg-dom.ts';
import type { LogoImage, SvgModel } from '../render/svg-model.ts';
import { el, replaceChildren } from './dom.ts';

export interface PreviewInput {
  readonly content: ContentResult;
  readonly qr: EncodeResult | null;
  /** Bereits berechnetes Modell (gleiches Modell wie für Export und Prüfung). */
  readonly model: SvgModel | null;
  readonly logo: LogoImage | null;
  /** Fehlerkorrektur nach Logo-Regel (mit Logo immer H). */
  readonly requestedEcc: EccLevel;
  readonly enlargedForLogo: boolean;
  /** true, wenn im Formular mindestens ein Fehler sichtbar markiert ist. */
  readonly hasVisibleError: boolean;
}

export class Preview {
  readonly element: HTMLElement;
  private readonly frame: HTMLElement;
  private readonly status: HTMLElement;
  private readonly info: HTMLElement;
  private readonly notes: HTMLElement;
  private readonly payload: HTMLElement;
  private readonly payloadDetails: HTMLDetailsElement;
  private renderedModel: SvgModel | null = null;

  constructor() {
    this.frame = el('div', { className: 'qr-frame' });
    this.status = el('p', { className: 'preview-status', attrs: { 'aria-live': 'polite' } });
    this.info = el('p', { className: 'preview-info muted' });
    this.notes = el('ul', { className: 'notes' });
    this.payload = el('pre', { className: 'payload' });
    this.payloadDetails = el('details', { className: 'payload-details' }, [
      el('summary', { text: t('preview.payload') }),
      this.payload,
    ]);
    this.element = el('div', { className: 'preview' }, [
      this.frame,
      this.status,
      this.info,
      this.notes,
      this.payloadDetails,
    ]);
  }

  update({ content, qr, model, logo, requestedEcc, enlargedForLogo, hasVisibleError }: PreviewInput): void {
    if (!content.ok || qr === null) {
      this.showEmpty(hasVisibleError ? t('preview.invalid') : t('preview.empty'));
      return;
    }
    if (!qr.ok) {
      const message =
        qr.reason === 'too-long'
          ? t('error.qr.tooLong', { bytes: qr.bytes, max: qr.maxBytes, ecc: requestedEcc })
          : qr.reason === 'empty'
            ? t('preview.empty')
            : t('error.qr.invalidText');
      this.showEmpty(message, true);
      return;
    }

    if (model === null) {
      this.showEmpty(t('error.qr.invalidText'), true);
      return;
    }

    const { matrix } = qr;
    if (this.renderedModel !== model) {
      replaceChildren(this.frame, [createSvgElement(model, t('preview.svgTitle'))]);
      this.renderedModel = model;
    }
    this.frame.classList.remove('empty');
    this.status.textContent = '';
    this.status.classList.remove('error');
    // Eine höhere Stufe als gewählt ist der Normalfall (gratis, gleiche Grösse) und erscheint
    // deshalb nur in der Infozeile, nicht als eigener Hinweis.
    const info = { version: matrix.version, size: matrix.size, ecc: matrix.ecc };
    this.info.textContent =
      matrix.ecc === requestedEcc
        ? t('preview.info', info)
        : t('preview.infoRaised', { ...info, requested: requestedEcc });

    const notes = content.warnings.map((w) => t(w.key, w.params));
    if (logo !== null) {
      if (model.logo === null) notes.unshift(t('preview.logo.noSpace'));
      else if (model.logo.reduced) {
        notes.unshift(t('preview.logo.reduced', { percent: Math.round(model.logo.areaPercent) }));
      }
      if (enlargedForLogo) notes.unshift(t('preview.logo.enlarged', { version: matrix.version }));
    }
    replaceChildren(
      this.notes,
      notes.map((text) => el('li', { className: 'note warning', text })),
    );

    this.payload.textContent = content.display;
    this.payloadDetails.hidden = false;
  }

  private showEmpty(message: string, isError = false): void {
    this.renderedModel = null;
    replaceChildren(this.frame, []);
    this.frame.classList.add('empty');
    this.status.textContent = message;
    this.status.classList.toggle('error', isError);
    this.info.textContent = '';
    replaceChildren(this.notes, []);
    this.payload.textContent = '';
    this.payloadDetails.hidden = true;
  }
}
