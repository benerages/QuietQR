import { type MessageKey, t } from '../i18n/index.ts';
import { type EccLevel, eccLevels } from '../qr/encode.ts';
import { checkContrast, isHexColor } from '../render/color.ts';
import {
  clampQuietZone,
  type Design,
  type FinderShape,
  finderShapes,
  type ModuleShape,
  moduleShapes,
  QUIET_ZONE_MAX,
  QUIET_ZONE_MIN,
} from '../render/design.ts';
import { el, replaceChildren, setAttributes } from './dom.ts';
import type { Store } from './state.ts';

function field(id: string, labelKey: MessageKey, control: HTMLElement, help?: HTMLElement): HTMLElement {
  return el('div', { className: 'field' }, [
    el('label', { text: t(labelKey), attrs: { for: id } }),
    control,
    ...(help ? [help] : []),
  ]);
}

function selectOf<T extends string>(
  id: string,
  values: readonly T[],
  labelKey: (value: T) => MessageKey,
  current: T,
  onChange: (value: T) => void,
): HTMLSelectElement {
  const select = el(
    'select',
    { attrs: { id, name: id } },
    values.map((value) => el('option', { text: t(labelKey(value)), attrs: { value } })),
  );
  select.value = current;
  select.addEventListener('change', () => {
    const value = values.find((v) => v === select.value);
    if (value !== undefined) onChange(value);
  });
  return select;
}

export class DesignForm {
  readonly element: HTMLElement;
  private readonly contrastStatus: HTMLElement;
  private readonly eccSelect: HTMLSelectElement;
  private readonly eccNote: HTMLElement;

  constructor(store: Store) {
    const design = store.current.design;

    const colorInput = (id: string, value: string, key: 'foreground' | 'background'): HTMLInputElement => {
      const input = el('input', { attrs: { type: 'color', id, name: id, value } });
      input.addEventListener('input', () => {
        if (isHexColor(input.value)) store.setDesign({ [key]: input.value.toLowerCase() } as Partial<Design>);
      });
      return input;
    };

    const quietZone = el('input', {
      attrs: {
        type: 'number',
        id: 'design-quiet-zone',
        name: 'design-quiet-zone',
        min: String(QUIET_ZONE_MIN),
        max: String(QUIET_ZONE_MAX),
        step: '1',
        inputmode: 'numeric',
        value: String(design.quietZone),
        'aria-describedby': 'design-quiet-zone-help',
      },
    });
    quietZone.addEventListener('change', () => {
      const value = clampQuietZone(Number(quietZone.value));
      quietZone.value = String(value);
      store.setDesign({ quietZone: value });
    });

    this.contrastStatus = el('div', { className: 'contrast-status', attrs: { role: 'status' } });

    this.eccSelect = selectOf<EccLevel>(
      'design-ecc',
      eccLevels,
      (v) => `option.ecc.${v}`,
      design.ecc,
      (v) => store.setDesign({ ecc: v }),
    );
    this.eccNote = el('p', {
      className: 'field-help',
      text: t('logo.eccNote'),
      attrs: { id: 'design-ecc-note', hidden: true },
    });

    this.element = el('div', { className: 'design-form' }, [
      el('div', { className: 'field-grid' }, [
        field('design-fg', 'design.foreground', colorInput('design-fg', design.foreground, 'foreground')),
        field('design-bg', 'design.background', colorInput('design-bg', design.background, 'background')),
      ]),
      this.contrastStatus,
      el('div', { className: 'field-grid' }, [
        field(
          'design-module',
          'design.moduleShape',
          selectOf<ModuleShape>(
            'design-module',
            moduleShapes,
            (v) => `option.module.${v}`,
            design.moduleShape,
            (v) => store.setDesign({ moduleShape: v }),
          ),
        ),
        field(
          'design-finder',
          'design.finderShape',
          selectOf<FinderShape>(
            'design-finder',
            finderShapes,
            (v) => `option.finder.${v}`,
            design.finderShape,
            (v) => store.setDesign({ finderShape: v }),
          ),
        ),
        field('design-ecc', 'design.ecc', this.eccSelect, this.eccNote),
        field(
          'design-quiet-zone',
          'design.quietZone',
          quietZone,
          el('p', { className: 'field-help', text: t('help.quietZone'), attrs: { id: 'design-quiet-zone-help' } }),
        ),
      ]),
    ]);
  }

  update(design: Readonly<Design>, hasLogo: boolean): void {
    // Mit Logo gilt immer H; die eigene Wahl bleibt erhalten und gilt wieder ohne Logo.
    this.eccSelect.disabled = hasLogo;
    this.eccSelect.value = hasLogo ? 'H' : design.ecc;
    this.eccNote.hidden = !hasLogo;
    setAttributes(this.eccSelect, { 'aria-describedby': hasLogo ? 'design-ecc-note' : undefined });

    const check = checkContrast(design.foreground, design.background);
    replaceChildren(
      this.contrastStatus,
      check.messages.map((m) =>
        el('p', {
          className: m.key === 'contrast.ok' ? 'note ok' : 'note warning',
          text: t(m.key, m.params),
        }),
      ),
    );
  }
}
