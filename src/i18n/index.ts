import { de } from './de.ts';
import { en, type MessageKey, type Messages } from './en.ts';

/**
 * Registrierte Sprachen. Englisch ist Hauptsprache, Deutsch Sekundärsprache.
 * Weitere Sprachen werden hier ergänzt und müssen den Typ `Messages` erfüllen.
 */
export const locales = {
  en,
  de,
} as const satisfies Record<string, Messages>;

export type Locale = keyof typeof locales;

export const localeLabels: Readonly<Record<Locale, string>> = {
  en: 'English',
  de: 'Deutsch',
};

export const localeIds: readonly Locale[] = ['en', 'de'];

export const defaultLocale: Locale = 'en';

let current: Locale = defaultLocale;

export function setLocale(locale: Locale): void {
  current = locale;
}

export function getLocale(): Locale {
  return current;
}

export type MessageParams = Readonly<Record<string, string | number>>;

/**
 * Liefert den übersetzten Text. Platzhalter {name} werden durch die Parameter
 * ersetzt. Das Ergebnis ist reiner Text und wird nur per textContent ausgegeben.
 */
export function t(key: MessageKey, params?: MessageParams): string {
  const template: string = locales[current][key];
  if (params === undefined) return template;
  return template.replace(/\{([a-zA-Z]+)\}/g, (placeholder, name: string) => {
    const value = params[name];
    return value === undefined ? placeholder : String(value);
  });
}

export type { MessageKey, Messages };
