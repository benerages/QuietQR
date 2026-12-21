import type { ContentType, FieldError, FieldSpec, Message } from './types.ts';
import {
  checkText,
  fieldError,
  isValidEmail,
  isValidPhone,
  message,
  normalizePhone,
  parseWebUrl,
  str,
} from './validate.ts';

/** Maskierung von Textwerten nach RFC 2426 (vCard 3.0), Abschnitt 4. */
export function escapeVcard(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n?|\n/g, '\\n');
}

const MAX = 200;
const MAX_POSTAL = 20;
const MAX_WEBSITE = 500;

const textField = (name: string, labelKey: FieldSpec['labelKey'], autocomplete: string): FieldSpec => ({
  name,
  labelKey,
  kind: 'text',
  autocomplete,
});

/**
 * Kontakt als vCard 3.0 – das Format mit der breitesten Unterstützung durch
 * Kamera-Apps (iOS und Android). Zeilenende CRLF, Zeichensatz UTF-8.
 * Auf das Falten langer Zeilen wird verzichtet: Es spart keinen Platz im
 * QR-Code und wird von gängigen Scannern nicht benötigt.
 */
export const vcardContent: ContentType = {
  id: 'vcard',
  labelKey: 'type.vcard',
  fields: [
    textField('firstName', 'field.vcard.firstName', 'off'),
    textField('lastName', 'field.vcard.lastName', 'off'),
    textField('org', 'field.vcard.org', 'off'),
    textField('title', 'field.vcard.title', 'off'),
    { ...textField('mobile', 'field.vcard.mobile', 'off'), inputMode: 'tel' },
    { ...textField('phone', 'field.vcard.phone', 'off'), inputMode: 'tel' },
    { ...textField('email', 'field.vcard.email', 'off'), inputMode: 'email' },
    { ...textField('website', 'field.vcard.website', 'off'), inputMode: 'url' },
    textField('street', 'field.vcard.street', 'off'),
    textField('postalCode', 'field.vcard.postalCode', 'off'),
    textField('city', 'field.vcard.city', 'off'),
    textField('country', 'field.vcard.country', 'off'),
  ],
  defaults: {
    firstName: '',
    lastName: '',
    org: '',
    title: '',
    mobile: '',
    phone: '',
    email: '',
    website: '',
    street: '',
    postalCode: '',
    city: '',
    country: '',
  },

  encode(values) {
    const errors: FieldError[] = [];
    const warnings: Message[] = [];

    const v = {
      firstName: str(values, 'firstName'),
      lastName: str(values, 'lastName'),
      org: str(values, 'org'),
      title: str(values, 'title'),
      street: str(values, 'street'),
      postalCode: str(values, 'postalCode'),
      city: str(values, 'city'),
      country: str(values, 'country'),
    };
    for (const [name, value] of Object.entries(v)) {
      checkText(errors, name, value, { maxLength: name === 'postalCode' ? MAX_POSTAL : MAX });
    }
    if (v.firstName === '' && v.lastName === '' && v.org === '') {
      errors.push(fieldError(null, 'error.vcard.name'));
    }

    const phones: { name: string; type: string; value: string }[] = [];
    for (const [name, type] of [
      ['mobile', 'CELL'],
      ['phone', 'WORK,VOICE'],
    ] as const) {
      const raw = str(values, name);
      if (raw === '') continue;
      const normalized = normalizePhone(raw);
      if (!isValidPhone(normalized)) errors.push(fieldError(name, 'error.phone'));
      else phones.push({ name, type, value: normalized });
    }
    if (phones.some((phone) => !phone.value.startsWith('+'))) warnings.push(message('warning.phone.international'));

    const email = str(values, 'email');
    if (email !== '' && !isValidEmail(email)) errors.push(fieldError('email', 'error.email'));

    let website = '';
    const websiteInput = str(values, 'website');
    if (websiteInput !== '') {
      const before = errors.length;
      checkText(errors, 'website', websiteInput, { maxLength: MAX_WEBSITE });
      if (errors.length === before) {
        const parsed = parseWebUrl(websiteInput);
        if (parsed.ok) {
          website = parsed.href;
          warnings.push(...parsed.warnings);
        } else {
          errors.push(fieldError('website', parsed.key, parsed.params));
        }
      }
    }

    if (errors.length > 0) return { ok: false, errors };

    const fullName = [v.firstName, v.lastName].filter((s) => s !== '').join(' ') || v.org;
    const lines = [
      'BEGIN:VCARD',
      'VERSION:3.0',
      `N:${escapeVcard(v.lastName)};${escapeVcard(v.firstName)};;;`,
      `FN:${escapeVcard(fullName)}`,
    ];
    if (v.org !== '') lines.push(`ORG:${escapeVcard(v.org)}`);
    if (v.title !== '') lines.push(`TITLE:${escapeVcard(v.title)}`);
    for (const phone of phones) lines.push(`TEL;TYPE=${phone.type}:${phone.value}`);
    if (email !== '') lines.push(`EMAIL;TYPE=INTERNET:${email}`);
    // RFC 2426 (Abschnitt 3.6.8): URL hat den Typ URI, nicht TEXT – keine Backslash-Maskierung.
    // parseWebUrl garantiert bereits, dass keine Zeilenumbrüche oder Steuerzeichen enthalten sind.
    if (website !== '') lines.push(`URL:${website}`);
    if (v.street !== '' || v.postalCode !== '' || v.city !== '' || v.country !== '') {
      // ADR: Postfach;Adresszusatz;Strasse;Ort;Region;PLZ;Land
      lines.push(
        `ADR;TYPE=WORK:;;${escapeVcard(v.street)};${escapeVcard(v.city)};;${escapeVcard(v.postalCode)};${escapeVcard(v.country)}`,
      );
    }
    lines.push('END:VCARD');

    const payload = lines.join('\r\n');
    return { ok: true, payload, display: lines.join('\n'), warnings };
  },
};
