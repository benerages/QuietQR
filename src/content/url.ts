import type { ContentType, FieldError } from './types.ts';
import { checkText, fieldError, parseWebUrl, str } from './validate.ts';

const MAX_URL = 2000;

export const urlContent: ContentType = {
  id: 'url',
  labelKey: 'type.url',
  fields: [
    {
      name: 'url',
      labelKey: 'field.url',
      kind: 'text',
      required: true,
      maxLength: MAX_URL,
      inputMode: 'url',
      autocomplete: 'url',
      helpKey: 'help.url',
    },
  ],
  defaults: { url: '' },

  encode(values) {
    const input = str(values, 'url');
    const errors: FieldError[] = [];
    checkText(errors, 'url', input, { required: true, maxLength: MAX_URL });
    if (errors.length > 0) return { ok: false, errors };

    const parsed = parseWebUrl(input);
    if (!parsed.ok) return { ok: false, errors: [fieldError('url', parsed.key, parsed.params)] };
    return { ok: true, payload: parsed.href, display: parsed.href, warnings: parsed.warnings };
  },
};
