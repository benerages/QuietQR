import type { ContentType, FieldError, Message } from './types.ts';
import { fieldError, isValidPhone, message, normalizePhone, str } from './validate.ts';

export const telContent: ContentType = {
  id: 'tel',
  labelKey: 'type.tel',
  fields: [
    {
      name: 'number',
      labelKey: 'field.tel.number',
      kind: 'text',
      required: true,
      maxLength: 30,
      inputMode: 'tel',
      autocomplete: 'off',
      helpKey: 'help.phone',
    },
  ],
  defaults: { number: '' },

  encode(values) {
    const errors: FieldError[] = [];
    const warnings: Message[] = [];
    const raw = str(values, 'number');
    const number = normalizePhone(raw);

    if (raw === '') errors.push(fieldError('number', 'error.required'));
    else if (!isValidPhone(number)) errors.push(fieldError('number', 'error.phone'));
    else if (!number.startsWith('+')) warnings.push(message('warning.phone.international'));
    if (errors.length > 0) return { ok: false, errors };

    const payload = `tel:${number}`;
    return { ok: true, payload, display: payload, warnings };
  },
};
