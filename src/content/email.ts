import type { ContentType, FieldError } from './types.ts';
import { checkText, fieldError, isValidEmail, str } from './validate.ts';

/** RFC 6068: Zeilenumbrüche im Text als CRLF, alles prozentkodiert. */
function encodeMailtoText(text: string): string {
  return encodeURIComponent(text.replace(/\n/g, '\r\n'));
}

export const emailContent: ContentType = {
  id: 'email',
  labelKey: 'type.email',
  fields: [
    {
      name: 'to',
      labelKey: 'field.email.to',
      kind: 'text',
      required: true,
      maxLength: 254,
      inputMode: 'email',
      autocomplete: 'off',
    },
    { name: 'subject', labelKey: 'field.email.subject', kind: 'text', maxLength: 200 },
    { name: 'body', labelKey: 'field.email.body', kind: 'textarea', maxLength: 1500 },
  ],
  defaults: { to: '', subject: '', body: '' },

  encode(values) {
    const errors: FieldError[] = [];
    const to = str(values, 'to');
    const subject = str(values, 'subject');
    const body = str(values, 'body');

    if (to === '') errors.push(fieldError('to', 'error.required'));
    else if (!isValidEmail(to)) errors.push(fieldError('to', 'error.email'));
    checkText(errors, 'subject', subject, { maxLength: 200 });
    checkText(errors, 'body', body, { maxLength: 1500, multiline: true });
    if (errors.length > 0) return { ok: false, errors };

    const [local = '', domain = ''] = [to.slice(0, to.lastIndexOf('@')), to.slice(to.lastIndexOf('@') + 1)];
    const query: string[] = [];
    if (subject !== '') query.push(`subject=${encodeMailtoText(subject)}`);
    if (body !== '') query.push(`body=${encodeMailtoText(body)}`);

    const payload = `mailto:${encodeURIComponent(local)}@${domain}${query.length > 0 ? `?${query.join('&')}` : ''}`;
    return { ok: true, payload, display: payload, warnings: [] };
  },
};
