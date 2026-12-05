import type { ContentType, FieldError, Message } from './types.ts';
import { checkText, fieldError, isValidPhone, message, normalizePhone, str } from './validate.ts';

/** SMS nach RFC 5724: sms:<Nummer>?body=<Text> */
export const smsContent: ContentType = {
  id: 'sms',
  labelKey: 'type.sms',
  fields: [
    {
      name: 'number',
      labelKey: 'field.sms.number',
      kind: 'text',
      required: true,
      maxLength: 30,
      inputMode: 'tel',
      autocomplete: 'off',
      helpKey: 'help.phone',
    },
    { name: 'message', labelKey: 'field.sms.message', kind: 'textarea', maxLength: 1000 },
  ],
  defaults: { number: '', message: '' },

  encode(values) {
    const errors: FieldError[] = [];
    const warnings: Message[] = [];
    const raw = str(values, 'number');
    const text = str(values, 'message');
    const number = normalizePhone(raw);

    if (raw === '') errors.push(fieldError('number', 'error.required'));
    else if (!isValidPhone(number)) errors.push(fieldError('number', 'error.phone'));
    else if (!number.startsWith('+')) warnings.push(message('warning.phone.international'));
    checkText(errors, 'message', text, { maxLength: 1000, multiline: true });
    if (errors.length > 0) return { ok: false, errors };

    const payload = `sms:${number}${text !== '' ? `?body=${encodeURIComponent(text)}` : ''}`;
    return { ok: true, payload, display: payload, warnings };
  },
};
