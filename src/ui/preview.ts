import type { ContentResult } from '../content/index.ts';
import { t } from '../i18n/index.ts';
import type { EncodeResult } from '../qr/encode.ts';
import type { Design } from '../render/design.ts';
import { createSvgElement } from '../render/svg-dom.ts';
import { buildSvgModel } from '../render/svg-model.ts';
import { el, replaceChildren } from './dom.ts';

export interface PreviewInput {
  readonly content: ContentResult;
  readonly qr: EncodeResult | null;
  readonly design: Readonly<Design>;
  /** true, solange noch kein Feld ausgefüllt wurde. */
  readonly pristine: boolean;
}

export class Preview {
  readonly element: HTMLElement;
  private readonly frame: HTMLElement;
  private readonly status: HTMLElement;
  private readonly info: HTMLElement;
  private readonly notes: HTMLElement;
  private readonly payload: HTMLElement;
  private readonly payloadDetails: HTMLDetailsElement;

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

  update({ content, qr, design, pristine }: PreviewInput): void {
    if (!content.ok || qr === null) {
      this.showEmpty(pristine ? t('preview.empty') : t('preview.invalid'));
      return;
    }
    if (!qr.ok) {
      const message =
        qr.reason === 'too-long'
          ? t('error.qr.tooLong', { bytes: qr.bytes, max: qr.maxBytes, ecc: design.ecc })
          : qr.reason === 'empty'
            ? t('preview.empty')
            : t('error.qr.invalidText');
      this.showEmpty(message, true);
      return;
    }

    const { matrix } = qr;
    const model = buildSvgModel(matrix, design);
    replaceChildren(this.frame, [createSvgElement(model, t('preview.svgTitle'))]);
    this.frame.classList.remove('empty');
    this.status.textContent = '';
    this.status.classList.remove('error');
    this.info.textContent = t('preview.info', { version: matrix.version, size: matrix.size, ecc: matrix.ecc });

    const notes = content.warnings.map((w) => t(w.key, w.params));
    if (matrix.ecc !== design.ecc) notes.unshift(t('preview.eccBoosted', { ecc: matrix.ecc }));
    replaceChildren(
      this.notes,
      notes.map((text) => el('li', { className: 'note warning', text })),
    );

    this.payload.textContent = content.display;
    this.payloadDetails.hidden = false;
  }

  private showEmpty(message: string, isError = false): void {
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
