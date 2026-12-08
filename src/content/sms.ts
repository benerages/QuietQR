import type { ContentType, FieldError, Message } from './types.ts';
import { checkText, phoneField, str, validateRequiredPhone } from './validate.ts';

const MAX_MESSAGE = 1000;

/** SMS nach RFC 5724: sms:<Nummer>?body=<Text> */
export const smsContent: ContentType = {
  id: 'sms',
  labelKey: 'type.sms',
  fields: [
    phoneField('field.sms.number'),
    { name: 'message', labelKey: 'field.sms.message', kind: 'textarea', maxLength: MAX_MESSAGE },
  ],
  defaults: { number: '', message: '' },

  encode(values) {
    const errors: FieldError[] = [];
    const warnings: Message[] = [];
    const number = validateRequiredPhone(values, errors, warnings);
    const text = str(values, 'message');
    checkText(errors, 'message', text, { maxLength: MAX_MESSAGE, multiline: true });
    if (errors.length > 0) return { ok: false, errors };

    const payload = `sms:${number}${text !== '' ? `?body=${encodeURIComponent(text)}` : ''}`;
    return { ok: true, payload, display: payload, warnings };
  },
};
