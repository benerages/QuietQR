import type { ContentType, FieldError } from './types.ts';
import { checkText, fieldError, parseWebUrl, str } from './validate.ts';

export const urlContent: ContentType = {
  id: 'url',
  labelKey: 'type.url',
  fields: [
    {
      name: 'url',
      labelKey: 'field.url',
      kind: 'text',
      required: true,
      maxLength: 2000,
      inputMode: 'url',
      autocomplete: 'url',
      helpKey: 'help.url',
    },
  ],
  defaults: { url: '' },

  encode(values) {
    const input = str(values, 'url');
    const errors: FieldError[] = [];
    checkText(errors, 'url', input, { required: true, maxLength: 2000 });
    if (errors.length > 0) return { ok: false, errors };

    const parsed = parseWebUrl(input);
    if (!parsed.ok) return { ok: false, errors: [fieldError('url', parsed.key, parsed.params)] };
    return { ok: true, payload: parsed.href, display: parsed.href, warnings: parsed.warnings };
  },
};
