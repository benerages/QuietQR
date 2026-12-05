import type { ContentType, FieldError } from './types.ts';
import { checkText, fieldError, isAllowedScheme, schemeOf, str } from './validate.ts';

export const textContent: ContentType = {
  id: 'text',
  labelKey: 'type.text',
  fields: [
    {
      name: 'text',
      labelKey: 'field.text',
      kind: 'textarea',
      required: true,
      maxLength: 3000,
      helpKey: 'help.text',
    },
  ],
  defaults: { text: '' },

  encode(values) {
    const text = str(values, 'text');
    const errors: FieldError[] = [];
    checkText(errors, 'text', text, { required: true, maxLength: 3000, multiline: true });
    if (errors.length > 0) return { ok: false, errors };

    // Ein Freitext, der nur aus einem «Schema:…»-Ausdruck besteht, würde von
    // Scannern als Link geöffnet. Dann gilt dieselbe Positivliste wie für URLs.
    const scheme = schemeOf(text);
    if (scheme !== null && !/\s/.test(text) && !isAllowedScheme(scheme)) {
      return { ok: false, errors: [fieldError('text', 'error.text.scheme', { scheme })] };
    }
    return { ok: true, payload: text, display: text, warnings: [] };
  },
};
