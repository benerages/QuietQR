import { type ContentResult, type ContentTypeId, contentTypeIds, contentTypes } from '../content/index.ts';
import { t } from '../i18n/index.ts';
import { el, replaceChildren } from './dom.ts';
import { createField, type FieldControl } from './fields.ts';
import type { AppState, Store } from './state.ts';

export class ContentForm {
  readonly element: HTMLElement;
  private readonly typeButtons = new Map<ContentTypeId, HTMLButtonElement>();
  private readonly fieldsContainer: HTMLElement;
  private readonly generalError: HTMLElement;
  private controls: FieldControl[] = [];
  private renderedType: ContentTypeId | null = null;

  constructor(private readonly store: Store) {
    const typeGrid = el(
      'div',
      {
        className: 'type-grid',
        attrs: { id: 'content-type', role: 'group', 'aria-label': t('content.type') },
      },
      contentTypeIds.map((id) => {
        const active = id === store.current.typeId;
        const btn = el('button', {
          className: active ? 'type-pill active' : 'type-pill',
          text: t(contentTypes[id].labelKey),
          attrs: {
            type: 'button',
            id: `type-${id}`,
            'aria-pressed': String(active),
          },
        });
        btn.addEventListener('click', () => store.setType(id));
        this.typeButtons.set(id, btn);
        return btn;
      }),
    );

    this.generalError = el('p', { className: 'field-error', attrs: { hidden: true } });
    this.fieldsContainer = el('div', { className: 'fields' });
    this.element = el('div', { className: 'content-form' }, [typeGrid, this.fieldsContainer, this.generalError]);
  }

  update(state: Readonly<AppState>, result: ContentResult): void {
    for (const [id, btn] of this.typeButtons) {
      const active = id === state.typeId;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
    if (this.renderedType !== state.typeId) this.rebuild(state);

    const values = state.values[state.typeId];
    const touched = state.touched[state.typeId];
    const errors = result.ok ? [] : result.errors;

    for (const control of this.controls) {
      control.updateVisibility(values);
      const error = errors.find((e) => e.field === control.spec.name);
      control.setError(error && touched.has(control.spec.name) ? t(error.key, error.params) : null);
    }

    const general = errors.find((e) => e.field === null);
    const showGeneral = general !== undefined && touched.size > 0;
    this.generalError.textContent = showGeneral ? t(general.key, general.params) : '';
    this.generalError.hidden = !showGeneral;
  }

  private rebuild(state: Readonly<AppState>): void {
    const type = contentTypes[state.typeId];
    const values = state.values[state.typeId];
    this.controls = type.fields.map((spec) =>
      createField(`f-${type.id}`, spec, values[spec.name] ?? '', {
        onInput: (name, value) => this.store.setValue(name, value),
        onBlur: (name) => this.store.touch(name),
      }),
    );
    replaceChildren(
      this.fieldsContainer,
      this.controls.map((c) => c.element),
    );
    this.renderedType = state.typeId;
  }
}
