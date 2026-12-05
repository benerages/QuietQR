import { describe, expect, it } from 'vitest';
import { de } from '../src/i18n/de.ts';
import { locales } from '../src/i18n/index.ts';

describe('i18n', () => {
  const referenceKeys = Object.keys(de).sort();

  it('jede Sprache hat genau die Schlüssel der Referenzsprache', () => {
    for (const [locale, messages] of Object.entries(locales)) {
      expect(Object.keys(messages).sort(), locale).toEqual(referenceKeys);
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
});
