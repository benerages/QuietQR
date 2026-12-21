import type { FieldSpec, FieldValue, FieldValues } from '../content/index.ts';
import { t } from '../i18n/index.ts';
import { el, setAttributes } from './dom.ts';

export interface FieldControl {
  readonly spec: FieldSpec;
  readonly element: HTMLElement;
  setError(message: string | null): void;
  updateVisibility(values: FieldValues): void;
}

export interface FieldEvents {
  onInput(name: string, value: FieldValue): void;
  onBlur(name: string): void;
}

/** Baut ein beschriftetes, barrierearmes Eingabefeld. */
export function createField(prefix: string, spec: FieldSpec, value: FieldValue, events: FieldEvents): FieldControl {
  const id = `${prefix}-${spec.name}`;
  const helpId = `${id}-help`;
  const errorId = `${id}-error`;

  const error = el('p', { className: 'field-error', attrs: { id: errorId, hidden: true } });
  const help = spec.helpKey ? el('p', { className: 'field-help', text: t(spec.helpKey), attrs: { id: helpId } }) : null;
  const describedBy = (hasError: boolean): string =>
    [help ? helpId : '', hasError ? errorId : ''].filter((s) => s !== '').join(' ');

  let input: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
  let wrapper: HTMLElement;
  const extra: HTMLElement[] = [];

  if (spec.kind === 'checkbox') {
    const checkbox = el('input', { attrs: { type: 'checkbox', id, name: spec.name } });
    checkbox.checked = value === true;
    checkbox.addEventListener('change', () => events.onInput(spec.name, checkbox.checked));
    input = checkbox;
    wrapper = el('div', { className: 'field field-checkbox' }, [
      checkbox,
      el('label', { text: t(spec.labelKey), attrs: { for: id } }),
    ]);
  } else {
    const label = el('label', { attrs: { for: id } }, [
      document.createTextNode(t(spec.labelKey)),
      ...(spec.required === true || spec.kind === 'select'
        ? []
        : [el('span', { className: 'optional', text: ` ${t('field.optional')}` })]),
    ]);

    if (spec.kind === 'select') {
      const select = el(
        'select',
        { attrs: { id, name: spec.name } },
        (spec.options ?? []).map((option) =>
          el('option', { text: t(option.labelKey), attrs: { value: option.value } }),
        ),
      );
      select.value = typeof value === 'string' ? value : '';
      select.addEventListener('change', () => events.onInput(spec.name, select.value));
      input = select;
    } else if (spec.kind === 'textarea') {
      const textarea = el('textarea', { attrs: { id, name: spec.name, rows: '4', spellcheck: 'false' } });
      textarea.value = typeof value === 'string' ? value : '';
      textarea.addEventListener('input', () => events.onInput(spec.name, textarea.value));
      input = textarea;
    } else {
      const text = el('input', {
        attrs: {
          id,
          name: spec.name,
          type: spec.kind === 'password' ? 'password' : 'text',
          spellcheck: 'false',
          autocapitalize: 'off',
          autocomplete: spec.autocomplete ?? 'off',
          inputmode: spec.inputMode,
        },
      });
      text.value = typeof value === 'string' ? value : '';
      text.addEventListener('input', () => events.onInput(spec.name, text.value));
      input = text;

      if (spec.kind === 'password') {
        const toggle = el('button', {
          className: 'secondary',
          text: t('password.show'),
          attrs: { type: 'button', 'aria-controls': id, 'aria-pressed': 'false' },
        });
        toggle.addEventListener('click', () => {
          const show = text.type === 'password';
          text.type = show ? 'text' : 'password';
          toggle.textContent = t(show ? 'password.hide' : 'password.show');
          toggle.setAttribute('aria-pressed', String(show));
        });
        extra.push(toggle);
      }
    }

    // Bewusst kein natives maxlength: Der Browser würde eingefügten Text still kürzen, und der
    // gekürzte Inhalt käme unbemerkt in den Code. Zu lange Eingaben meldet der Encoder.
    if (spec.required === true) input.setAttribute('aria-required', 'true');

    const control = extra.length > 0 ? el('div', { className: 'input-row' }, [input, ...extra]) : input;
    wrapper = el('div', { className: 'field' }, [label, control]);
  }

  if (help) wrapper.append(help);
  wrapper.append(error);
  input.addEventListener('blur', () => events.onBlur(spec.name));
  const initialDescription = describedBy(false);
  if (initialDescription !== '') input.setAttribute('aria-describedby', initialDescription);

  return {
    spec,
    element: wrapper,
    setError(message) {
      error.textContent = message ?? '';
      error.hidden = message === null;
      setAttributes(input, { 'aria-invalid': message === null ? undefined : 'true' });
      const description = describedBy(message !== null);
      setAttributes(input, { 'aria-describedby': description === '' ? undefined : description });
    },
    updateVisibility(values) {
      wrapper.hidden = spec.visibleWhen ? !spec.visibleWhen(values) : false;
    },
  };
}
