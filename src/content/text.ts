import type { ContentType, FieldError } from './types.ts';
import { checkText, fieldError, isAllowedScheme, schemeOf, str } from './validate.ts';

/** Schemas, die auch mit Leerzeichen nach dem Doppelpunkt gefährlich sind. */
const dangerousSchemes = new Set(['javascript', 'vbscript', 'data', 'file', 'blob']);
const MAX_TEXT = 3000;

export const textContent: ContentType = {
  id: 'text',
  labelKey: 'type.text',
  fields: [
    {
      name: 'text',
      labelKey: 'field.text',
      kind: 'textarea',
      required: true,
      maxLength: MAX_TEXT,
      helpKey: 'help.text',
    },
  ],
  defaults: { text: '' },

  encode(values) {
    const text = str(values, 'text');
    const errors: FieldError[] = [];
    checkText(errors, 'text', text, { required: true, maxLength: MAX_TEXT, multiline: true });
    if (errors.length > 0) return { ok: false, errors };

    // Ein Freitext, der wie ein «Schema:…»-Ausdruck beginnt, würde von Scannern
    // als Link geöffnet. Normale Sätze («Achtung: Text») haben ein Leerzeichen
    // direkt nach dem Doppelpunkt – ausser bei gefährlichen Schemas.
    const scheme = schemeOf(text);
    const afterColon = scheme !== null ? text[scheme.length + 1] : undefined;
    const looksLikeUri =
      scheme !== null && (dangerousSchemes.has(scheme) || (afterColon !== undefined && !/\s/.test(afterColon)));
    if (looksLikeUri && !isAllowedScheme(scheme)) {
      return { ok: false, errors: [fieldError('text', 'error.text.scheme', { scheme })] };
    }
    return { ok: true, payload: text, display: text, warnings: [] };
  },
};
