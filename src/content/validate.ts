import type { MessageKey } from '../i18n/index.ts';
import type { FieldError, FieldSpec, FieldValue, FieldValues, Message } from './types.ts';

/**
 * Schemas, die überhaupt in einem QR-Code vorkommen dürfen (Positivliste).
 * Alles andere – insbesondere javascript:, data:, file:, vbscript:, blob: –
 * wird abgelehnt.
 */
export const allowedSchemes = ['https', 'http', 'mailto', 'tel', 'sms', 'geo', 'wifi'] as const;

const schemePattern = /^([a-z][a-z0-9+.-]*):/i;

export function schemeOf(text: string): string | null {
  return schemePattern.exec(text)?.[1]?.toLowerCase() ?? null;
}

export function isAllowedScheme(scheme: string): boolean {
  return (allowedSchemes as readonly string[]).includes(scheme.toLowerCase());
}

/** Steuerzeichen (C0, DEL, C1) sowie Unicode-Zeilen-/Absatztrenner und Bidi-Steuerzeichen. */
// biome-ignore lint/suspicious/noControlCharactersInRegex: Steuerzeichen sollen hier gezielt erkannt werden.
const controlChars = /[\u0000-\u001F\u007F-\u009F\u2028\u2029\u202A-\u202E\u2066-\u2069]/;
// biome-ignore lint/suspicious/noControlCharactersInRegex: siehe oben.
const controlCharsExceptNewlineTab = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u2028\u2029\u202A-\u202E\u2066-\u2069]/;

export function hasControlChars(text: string, allowNewlines = false): boolean {
  return (allowNewlines ? controlCharsExceptNewlineTab : controlChars).test(text);
}

/** Einheitliche Normalisierung: Unicode NFC, Zeilenumbrüche als \n. */
export function normalizeText(text: string): string {
  return text.normalize('NFC').replace(/\r\n?/g, '\n');
}

export const utf8 = new TextEncoder();

export function byteLength(text: string): number {
  return utf8.encode(text).length;
}

/** Liest einen Textwert (getrimmt und normalisiert). */
export function str(values: FieldValues, name: string, trim = true): string {
  const raw: FieldValue | undefined = values[name];
  const value = typeof raw === 'string' ? normalizeText(raw) : '';
  return trim ? value.trim() : value;
}

export function bool(values: FieldValues, name: string): boolean {
  return values[name] === true;
}

export function fieldError(
  field: string | null,
  key: MessageKey,
  params?: Readonly<Record<string, string | number>>,
): FieldError {
  return params === undefined ? { field, key } : { field, key, params };
}

export function message(key: MessageKey, params?: Readonly<Record<string, string | number>>): Message {
  return params === undefined ? { key } : { key, params };
}

/** Prüft allgemeine Textfelder: Pflicht, Länge, Steuerzeichen. */
export function checkText(
  errors: FieldError[],
  field: string,
  value: string,
  options: { required?: boolean; maxLength: number; multiline?: boolean },
): void {
  if (value.length === 0) {
    if (options.required === true) errors.push(fieldError(field, 'error.required'));
    return;
  }
  if ([...value].length > options.maxLength) {
    errors.push(fieldError(field, 'error.tooLong', { max: options.maxLength }));
  }
  if (hasControlChars(value, options.multiline === true)) {
    errors.push(fieldError(field, 'error.controlChars'));
  }
}

/* ---------------------------------------------------------------------------
 * Telefonnummern
 * ------------------------------------------------------------------------ */

/** Entfernt übliche Trennzeichen und «(0)» nach Landesvorwahl; Ergebnis ist +Ziffern oder nur Ziffern. */
export function normalizePhone(raw: string): string {
  // Internationale Schreibweise wie «+41 (0)44 …», «0041 (0)44 …» oder «(+49) (0) 30 …»:
  // Die eingeklammerte nationale Verkehrsausscheidungsziffer «(0)» entfällt.
  const withoutTrunk = raw.replace(/^(\(?\s*(?:\+|00)\s*\d{1,3}\s*\)?)[\s./-]*\(\s*0\s*\)/, '$1');
  return withoutTrunk.replace(/[\s\u00A0().\-/]/g, '');
}

export function isValidPhone(normalized: string): boolean {
  return /^\+?[0-9]{3,20}$/.test(normalized);
}

/** Gemeinsame Felddefinition für Telefonnummern (Telefon und SMS). */
export function phoneField(labelKey: MessageKey): FieldSpec {
  return {
    name: 'number',
    labelKey,
    kind: 'text',
    required: true,
    inputMode: 'tel',
    autocomplete: 'off',
    helpKey: 'help.phone',
  };
}

/** Prüft eine Pflicht-Telefonnummer und ergänzt ggf. Fehler bzw. Landesvorwahl-Hinweis. */
export function validateRequiredPhone(
  values: FieldValues,
  errors: FieldError[],
  warnings: Message[],
  field = 'number',
): string {
  const raw = str(values, field);
  const number = normalizePhone(raw);
  if (raw === '') errors.push(fieldError(field, 'error.required'));
  else if (!isValidPhone(number)) errors.push(fieldError(field, 'error.phone'));
  else if (!number.startsWith('+')) warnings.push(message('warning.phone.international'));
  return number;
}

/* ---------------------------------------------------------------------------
 * E-Mail-Adressen (bewusst konservativ: nur ASCII, keine Kommentare/Quotes)
 * ------------------------------------------------------------------------ */

const emailPattern =
  /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@(?=.{1,253}$)[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;

export function isValidEmail(address: string): boolean {
  return address.length <= 254 && emailPattern.test(address) && !address.includes('..');
}

/* ---------------------------------------------------------------------------
 * Web-Adressen (für URL-Typ und vCard)
 * ------------------------------------------------------------------------ */

export type WebUrlResult =
  | { readonly ok: true; readonly href: string; readonly warnings: readonly Message[] }
  | { readonly ok: false; readonly key: MessageKey; readonly params?: Readonly<Record<string, string>> };

/**
 * Validiert eine Web-Adresse. Ohne Schema wird https:// ergänzt.
 * Erlaubt sind nur http und https; Zugangsdaten in der URL werden abgelehnt.
 * Rückgabe ist die normalisierte Form (Punycode-Hostname, kodierte Zeichen).
 */
export function parseWebUrl(input: string): WebUrlResult {
  if (/\s/.test(input) || hasControlChars(input)) {
    return { ok: false, key: 'error.url.whitespace' };
  }

  const scheme = schemeOf(input);
  // «beispiel.ch:8080/pfad» sieht wie ein Schema aus; ein Schema ohne «//» und
  // mit Ziffern danach behandeln wir als Host mit Port.
  const looksLikeHostPort = scheme !== null && /^[^:/]+:\d+(?:[/?#]|$)/.test(input);
  const candidate = scheme === null || looksLikeHostPort ? `https://${input}` : input;

  const effectiveScheme = schemeOf(candidate) ?? '';
  if (effectiveScheme !== 'https' && effectiveScheme !== 'http') {
    return { ok: false, key: 'error.url.scheme', params: { scheme: effectiveScheme } };
  }

  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    return { ok: false, key: 'error.url.invalid' };
  }

  if (url.username !== '' || url.password !== '') {
    return { ok: false, key: 'error.url.credentials' };
  }
  if (url.hostname === '') {
    return { ok: false, key: 'error.url.invalid' };
  }

  const warnings: Message[] = [];
  if (url.protocol === 'http:') warnings.push(message('warning.url.http'));
  if (url.hostname.split('.').some((label) => label.startsWith('xn--'))) {
    warnings.push(message('warning.url.idn', { host: url.hostname }));
  }
  return { ok: true, href: url.href, warnings };
}
