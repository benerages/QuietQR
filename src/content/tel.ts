import type { ContentType, FieldError, Message } from './types.ts';
import { phoneField, validateRequiredPhone } from './validate.ts';

export const telContent: ContentType = {
  id: 'tel',
  labelKey: 'type.tel',
  fields: [phoneField('field.tel.number')],
  defaults: { number: '' },

  encode(values) {
    const errors: FieldError[] = [];
    const warnings: Message[] = [];
    const number = validateRequiredPhone(values, errors, warnings);
    if (errors.length > 0) return { ok: false, errors };

    const payload = `tel:${number}`;
    return { ok: true, payload, display: payload, warnings };
  },
};
