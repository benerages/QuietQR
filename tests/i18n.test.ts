import { describe, expect, it } from 'vitest';
import { de } from '../src/i18n/de.ts';
import { en } from '../src/i18n/en.ts';
import { defaultLocale, getLocale, locales, setLocale, t } from '../src/i18n/index.ts';

describe('i18n', () => {
  const referenceKeys = Object.keys(en).sort();

  it('Englisch ist die Standardsprache, Deutsch ist verfügbar', () => {
    expect(defaultLocale).toBe('en');
    expect(Object.keys(locales)).toEqual(['en', 'de']);
  });

  it('jede Sprache hat genau die Schlüssel der Referenzsprache', () => {
    for (const [locale, messages] of Object.entries(locales)) {
      expect(Object.keys(messages).sort(), locale).toEqual(referenceKeys);
    }
  });

  it('alle Platzhalter stimmen zwischen den Sprachen überein', () => {
    const placeholders = (text: string): string[] =>
      [...text.matchAll(/\{([a-zA-Z]+)\}/g)].map((m) => m[1] ?? '').sort();
    for (const key of referenceKeys) {
      const ref = placeholders(en[key as keyof typeof en]);
      for (const [locale, messages] of Object.entries(locales)) {
        expect(placeholders(messages[key as keyof typeof en]), `${locale}.${key}`).toEqual(ref);
      }
    }
  });

  it('kein Text ist leer', () => {
    for (const messages of Object.values(locales)) {
      for (const [key, value] of Object.entries(messages)) {
        expect(value.trim(), key).not.toBe('');
      }
    }
  });

  it('deutsche Texte verwenden die Schweizer Schreibweise (kein «ß»)', () => {
    for (const [key, value] of Object.entries(de)) {
      expect(value, key).not.toContain('ß');
    }
  });

  it('Umschalten zwischen Englisch und Deutsch funktioniert', () => {
    const previous = getLocale();
    try {
      setLocale('en');
      expect(t('section.content.heading')).toBe('Content');
      setLocale('de');
      expect(t('section.content.heading')).toBe('Inhalt');
    } finally {
      setLocale(previous);
    }
  });
});
