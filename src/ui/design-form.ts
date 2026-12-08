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
import { el, replaceChildren, setAttributes, setPressed } from './dom.ts';
import type { Store } from './state.ts';

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgEl(tag: string, attrs: Readonly<Record<string, string>>): SVGElement {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
}

/** Miniatur-Vorschau für Modulformen (reines DOM-SVG, kein Markup-String). */
function moduleIcon(shape: ModuleShape): SVGElement {
  const svg = svgEl('svg', { viewBox: '0 0 18 18', width: '24', height: '24', 'aria-hidden': 'true' });
  const coords = [
    [1, 1],
    [10, 1],
    [1, 10],
    [10, 10],
  ] as const;
  for (const [x, y] of coords) {
    if (shape === 'dots') {
      svg.append(svgEl('circle', { cx: String(x + 3.5), cy: String(y + 3.5), r: '3.4', fill: 'currentColor' }));
    } else {
      const attrs: Record<string, string> = {
        x: String(x),
        y: String(y),
        width: '7',
        height: '7',
        fill: 'currentColor',
      };
      if (shape === 'rounded') attrs['rx'] = '2.3';
      svg.append(svgEl('rect', attrs));
    }
  }
  return svg;
}

/** Miniatur-Vorschau für Positionsmarker (reines DOM-SVG). */
function finderIcon(shape: FinderShape): SVGElement {
  const svg = svgEl('svg', { viewBox: '0 0 18 18', width: '24', height: '24', 'aria-hidden': 'true' });
  if (shape === 'circle') {
    svg.append(
      svgEl('circle', { cx: '9', cy: '9', r: '7.5', fill: 'none', stroke: 'currentColor', 'stroke-width': '2.2' }),
      svgEl('circle', { cx: '9', cy: '9', r: '3.2', fill: 'currentColor' }),
    );
  } else {
    const outerRx = shape === 'rounded' ? '3.5' : '0';
    const innerRx = shape === 'rounded' ? '1.6' : '0';
    svg.append(
      svgEl('rect', {
        x: '2',
        y: '2',
        width: '14',
        height: '14',
        rx: outerRx,
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': '2.2',
      }),
      svgEl('rect', { x: '6', y: '6', width: '6', height: '6', rx: innerRx, fill: 'currentColor' }),
    );
  }
  return svg;
}

function field(id: string, labelKey: MessageKey, control: HTMLElement, ...help: HTMLElement[]): HTMLElement {
  return el('div', { className: 'field' }, [el('label', { text: t(labelKey), attrs: { for: id } }), control, ...help]);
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
  private readonly fgInput: HTMLInputElement;
  private readonly bgInput: HTMLInputElement;
  private readonly fgHex: HTMLElement;
  private readonly bgHex: HTMLElement;
  private readonly moduleButtons = new Map<ModuleShape, HTMLButtonElement>();
  private readonly finderButtons = new Map<FinderShape, HTMLButtonElement>();
  private readonly contrastStatus: HTMLElement;
  private readonly eccSelect: HTMLSelectElement;
  private readonly eccNote: HTMLElement;
  private readonly eccHelp: HTMLElement;

  constructor(store: Store) {
    const design = store.current.design;

    const colorControl = (
      id: string,
      labelKey: MessageKey,
      value: string,
      key: 'foreground' | 'background',
    ): { container: HTMLElement; input: HTMLInputElement; hex: HTMLElement } => {
      const input = el('input', { attrs: { type: 'color', id, name: id, value } });
      const hex = el('code', { className: 'color-hex', text: value });
      input.addEventListener('input', () => {
        if (isHexColor(input.value)) {
          store.setDesign({ [key]: input.value.toLowerCase() } as Partial<Design>);
        }
      });
      const container = el('label', { className: 'color-chip', attrs: { for: id } }, [
        input,
        el('span', { className: 'color-meta' }, [el('span', { className: 'color-name', text: t(labelKey) }), hex]),
      ]);
      return { container, input, hex };
    };

    const fg = colorControl('design-fg', 'design.foreground', design.foreground, 'foreground');
    const bg = colorControl('design-bg', 'design.background', design.background, 'background');
    this.fgInput = fg.input;
    this.bgInput = bg.input;
    this.fgHex = fg.hex;
    this.bgHex = bg.hex;

    const swapButton = el('button', {
      className: 'swap-btn',
      text: '\u21C4',
      attrs: { type: 'button', id: 'design-swap', 'aria-label': t('design.swapColors'), title: t('design.swapColors') },
    });
    swapButton.addEventListener('click', () => {
      const current = store.current.design;
      store.setDesign({ foreground: current.background, background: current.foreground });
    });

    const visualGroup = <T extends string>(
      groupId: string,
      labelKey: MessageKey,
      values: readonly T[],
      optionKey: (value: T) => MessageKey,
      icon: (value: T) => SVGElement,
      current: T,
      map: Map<T, HTMLButtonElement>,
      onSelect: (value: T) => void,
    ): HTMLElement => {
      const labelId = `${groupId}-label`;
      const buttons = values.map((value) => {
        const active = value === current;
        const btn = el(
          'button',
          {
            className: active ? 'visual-card active' : 'visual-card',
            attrs: { type: 'button', id: `${groupId}-${value}`, 'aria-pressed': String(active) },
          },
          [icon(value), el('span', { text: t(optionKey(value)) })],
        );
        btn.addEventListener('click', () => onSelect(value));
        map.set(value, btn);
        return btn;
      });
      return el('div', { className: 'field' }, [
        el('span', { className: 'field-label', text: t(labelKey), attrs: { id: labelId } }),
        el('div', { className: 'visual-grid', attrs: { role: 'group', 'aria-labelledby': labelId } }, buttons),
      ]);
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
    // Die Wahl ist eine Mindeststufe: qrcodegen erhöht sie, wenn das ohne grössere Version geht.
    this.eccHelp = el('p', { className: 'field-help', text: t('help.ecc'), attrs: { id: 'design-ecc-help' } });

    this.element = el('div', { className: 'design-form' }, [
      el('div', { className: 'color-strip' }, [fg.container, swapButton, bg.container]),
      this.contrastStatus,
      el('div', { className: 'visual-sections' }, [
        visualGroup(
          'design-module',
          'design.moduleShape',
          moduleShapes,
          (v) => `option.module.${v}`,
          moduleIcon,
          design.moduleShape,
          this.moduleButtons,
          (v) => store.setDesign({ moduleShape: v }),
        ),
        visualGroup(
          'design-finder',
          'design.finderShape',
          finderShapes,
          (v) => `option.finder.${v}`,
          finderIcon,
          design.finderShape,
          this.finderButtons,
          (v) => store.setDesign({ finderShape: v }),
        ),
      ]),
      el('div', { className: 'field-grid' }, [
        field('design-ecc', 'design.ecc', this.eccSelect, this.eccHelp, this.eccNote),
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
    this.fgInput.value = design.foreground;
    this.bgInput.value = design.background;
    this.fgHex.textContent = design.foreground;
    this.bgHex.textContent = design.background;

    for (const [shape, btn] of this.moduleButtons) setPressed(btn, shape === design.moduleShape);
    for (const [shape, btn] of this.finderButtons) setPressed(btn, shape === design.finderShape);

    // Mit Logo gilt immer H; die eigene Wahl bleibt erhalten und gilt wieder ohne Logo.
    this.eccSelect.disabled = hasLogo;
    this.eccSelect.value = hasLogo ? 'H' : design.ecc;
    this.eccNote.hidden = !hasLogo;
    this.eccHelp.hidden = hasLogo;
    setAttributes(this.eccSelect, { 'aria-describedby': hasLogo ? 'design-ecc-note' : 'design-ecc-help' });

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
