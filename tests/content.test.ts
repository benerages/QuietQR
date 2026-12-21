import { describe, expect, it } from 'vitest';
import { type ContentResult, contentTypes, type FieldValues } from '../src/content/index.ts';
import { escapeVcard } from '../src/content/vcard.ts';
import { escapeWifi } from '../src/content/wifi.ts';

function encode(type: keyof typeof contentTypes, values: FieldValues): ContentResult {
  return contentTypes[type].encode({ ...contentTypes[type].defaults, ...values });
}

function payload(type: keyof typeof contentTypes, values: FieldValues): string {
  const result = encode(type, values);
  if (!result.ok) throw new Error(`Unerwarteter Fehler: ${JSON.stringify(result.errors)}`);
  return result.payload;
}

function errorKeys(type: keyof typeof contentTypes, values: FieldValues): string[] {
  const result = encode(type, values);
  return result.ok ? [] : result.errors.map((e) => e.key);
}

describe('URL', () => {
  it('ergänzt https:// und normalisiert', () => {
    expect(payload('url', { url: 'Example.ch/Pfad?a=1' })).toBe('https://example.ch/Pfad?a=1');
  });

  it('behandelt host:port nicht als Schema', () => {
    expect(payload('url', { url: 'nas.lan:8443/app' })).toBe('https://nas.lan:8443/app');
  });

  it.each([
    'javascript:alert(1)',
    'data:text/html,<b>x</b>',
    'file:///etc/passwd',
    'vbscript:x',
    'ftp://a.ch',
    'JaVaScRiPt:alert(1)',
  ])('lehnt %s ab', (url) => {
    expect(errorKeys('url', { url })).toEqual(['error.url.scheme']);
  });

  it('lehnt Zugangsdaten in der URL ab', () => {
    expect(errorKeys('url', { url: 'https://bank.ch@evil.example/' })).toEqual(['error.url.credentials']);
  });

  it('lehnt Leer- und Steuerzeichen ab', () => {
    expect(errorKeys('url', { url: 'https://a.ch/x y' })).toEqual(['error.url.whitespace']);
    expect(errorKeys('url', { url: 'https://a.ch/\u202Etxt' })).toContain('error.controlChars');
  });

  it('warnt bei http und zeigt Punycode bei internationalen Domains', () => {
    const http = encode('url', { url: 'http://a.ch' });
    expect(http.ok && http.warnings.map((w) => w.key)).toEqual(['warning.url.http']);
    const idn = encode('url', { url: 'https://bücher.ch' });
    expect(idn.ok && idn.payload).toBe('https://xn--bcher-kva.ch/');
    expect(idn.ok && idn.warnings[0]?.params?.['host']).toBe('xn--bcher-kva.ch');
  });

  it('verlangt eine Eingabe', () => {
    expect(errorKeys('url', { url: '   ' })).toEqual(['error.required']);
  });
});

describe('Freitext', () => {
  it('übernimmt Text inkl. Umlaute und Zeilenumbrüche (CRLF → LF)', () => {
    expect(payload('text', { text: 'Grüezi\r\nmitenand' })).toBe('Grüezi\nmitenand');
  });

  it.each([
    'javascript:alert(1)',
    "javascript:alert('hello world')",
    'javascript: alert(1)',
    'data:text/html,<h1>Hallo Welt</h1>',
    'data: text/html,<b>x</b>',
    'file:///Users/me/My Documents/x.txt',
    'vbscript: msgbox 1',
    'ftp://example.ch/a b',
  ])('lehnt unerlaubtes Schema %s ab (auch mit Leerzeichen)', (text) => {
    expect(errorKeys('text', { text })).toEqual(['error.text.scheme']);
  });

  it('erlaubt normalen Text mit Doppelpunkt', () => {
    expect(payload('text', { text: 'Achtung: Treffpunkt 12:30' })).toBe('Achtung: Treffpunkt 12:30');
    expect(payload('text', { text: 'Hinweis:\nBitte anrufen' })).toBe('Hinweis:\nBitte anrufen');
  });

  it('lehnt Steuerzeichen ab', () => {
    expect(errorKeys('text', { text: 'a\u0000b' })).toEqual(['error.controlChars']);
  });
});

describe('WLAN', () => {
  it('maskiert Sonderzeichen gemäss Spezifikation', () => {
    expect(escapeWifi('a\\b;c,d:e"f')).toBe('a\\\\b\\;c\\,d\\:e\\"f');
  });

  it('erzeugt WPA2-Code ohne H:true bei sichtbarem Netz', () => {
    expect(payload('wifi', { ssid: 'Heim;Netz', password: 'geheim:12345' })).toBe(
      'WIFI:T:WPA;S:Heim\\;Netz;P:geheim\\:12345;;',
    );
  });

  it('setzt H:true nur bei verstecktem Netz', () => {
    expect(payload('wifi', { ssid: 'X', password: '12345678', hidden: true })).toBe(
      'WIFI:T:WPA;S:X;P:12345678;H:true;;',
    );
  });

  it('WPA3 verwendet T:SAE, Mischbetrieb T:WPA', () => {
    expect(payload('wifi', { ssid: 'X', security: 'wpa3', password: 'äöü12345' })).toBe('WIFI:T:SAE;S:X;P:äöü12345;;');
    expect(payload('wifi', { ssid: 'X', security: 'wpa2wpa3', password: '12345678' })).toBe(
      'WIFI:T:WPA;S:X;P:12345678;;',
    );
  });

  it('offenes Netz ohne Passwort, mit Warnung', () => {
    const result = encode('wifi', { ssid: 'Gast', security: 'open', password: 'ignoriert' });
    expect(result.ok && result.payload).toBe('WIFI:T:nopass;S:Gast;;');
    expect(result.ok && result.warnings.map((w) => w.key)).toContain('warning.wifi.open');
  });

  it('maskiert das Passwort in der Anzeige', () => {
    const result = encode('wifi', { ssid: 'X', password: 'supergeheim' });
    expect(result.ok && result.display).not.toContain('supergeheim');
  });

  it('prüft WPA2-Passwortregeln', () => {
    expect(errorKeys('wifi', { ssid: 'X', password: 'kurz' })).toEqual(['error.wifi.passwordWpa2']);
    expect(errorKeys('wifi', { ssid: 'X', password: 'ümlaut123' })).toEqual(['error.wifi.passwordWpa2']);
    expect(errorKeys('wifi', { ssid: 'X', password: 'x'.repeat(64) })).toEqual(['error.wifi.passwordWpa2']);
    expect(payload('wifi', { ssid: 'X', password: 'ab'.repeat(32) })).toContain('P:abab');
  });

  it('begrenzt die SSID auf 32 Byte', () => {
    expect(errorKeys('wifi', { ssid: 'ä'.repeat(17), password: '12345678' })).toEqual(['error.wifi.ssidLength']);
  });
});

describe('vCard', () => {
  it('maskiert nach RFC 2426 (inkl. CR, CRLF und LF)', () => {
    expect(escapeVcard('a\\b;c,d\ne\r\nf\rg')).toBe('a\\\\b\\;c\\,d\\ne\\nf\\ng');
  });

  it('lehnt Zeilenumbrüche in Textfeldern ab (Schutz vor Zeilen-Injection)', () => {
    expect(errorKeys('vcard', { firstName: 'Anna\nURL:https://evil.example' })).toEqual(['error.controlChars']);
    expect(errorKeys('vcard', { firstName: 'Anna\rURL:https://evil.example' })).toEqual(['error.controlChars']);
  });

  it('erzeugt eine vollständige vCard 3.0 mit CRLF', () => {
    const vcard = payload('vcard', {
      firstName: 'Anna',
      lastName: 'Muster; AG',
      org: 'Beispiel, GmbH',
      mobile: '+41 79 123 45 67',
      email: 'anna@example.ch',
      website: 'example.ch',
      street: 'Bahnhofstrasse 1',
      postalCode: '9000',
      city: 'St. Gallen',
      country: 'Schweiz',
    });
    expect(vcard.split('\r\n')).toEqual([
      'BEGIN:VCARD',
      'VERSION:3.0',
      'N:Muster\\; AG;Anna;;;',
      'FN:Anna Muster\\; AG',
      'ORG:Beispiel\\, GmbH',
      'TEL;TYPE=CELL:+41791234567',
      'EMAIL;TYPE=INTERNET:anna@example.ch',
      'URL:https://example.ch/',
      'ADR;TYPE=WORK:;;Bahnhofstrasse 1;St. Gallen;;9000;Schweiz',
      'END:VCARD',
    ]);
  });

  it('verlangt einen Namen oder eine Organisation', () => {
    expect(errorKeys('vcard', { email: 'a@b.ch' })).toEqual(['error.vcard.name']);
  });

  it('prüft Telefon, E-Mail und Website', () => {
    expect(errorKeys('vcard', { firstName: 'A', mobile: 'abc', email: 'x@', website: 'javascript:x' })).toEqual([
      'error.phone',
      'error.email',
      'error.url.scheme',
    ]);
    expect(errorKeys('vcard', { firstName: 'A', website: `https://example.ch/${'a'.repeat(500)}` })).toEqual([
      'error.tooLong',
    ]);
  });

  it('warnt genau einmal bei Telefonnummern ohne Landesvorwahl', () => {
    const warnings = (values: FieldValues): string[] => {
      const result = encode('vcard', { firstName: 'A', ...values });
      return result.ok ? result.warnings.map((w) => w.key) : ['ungültig'];
    };
    expect(warnings({ mobile: '079 123 45 67', phone: '044 123 45 67' })).toEqual(['warning.phone.international']);
    expect(warnings({ mobile: '+41 79 123 45 67' })).toEqual([]);
    expect(warnings({ phone: '044 123 45 67', website: 'http://a.ch' })).toEqual([
      'warning.phone.international',
      'warning.url.http',
    ]);
  });

  it('maskiert Kommas und Semikolons in URL nicht (RFC 2426 Typ URI)', () => {
    const vcard = payload('vcard', { firstName: 'A', website: 'https://example.ch/a,b;c' });
    expect(vcard.split('\r\n')).toContain('URL:https://example.ch/a,b;c');
  });
});

describe('E-Mail', () => {
  it('kodiert Betreff und Text nach RFC 6068', () => {
    expect(payload('email', { to: 'info@example.ch', subject: 'Grüezi & Hallo', body: 'Zeile 1\nZeile 2' })).toBe(
      'mailto:info@example.ch?subject=Gr%C3%BCezi%20%26%20Hallo&body=Zeile%201%0D%0AZeile%202',
    );
  });

  it('verhindert Header-Injection über den Betreff', () => {
    const result = payload('email', { to: 'a@b.ch', subject: 'x&bcc=evil@x.ch' });
    expect(result).toBe('mailto:a@b.ch?subject=x%26bcc%3Devil%40x.ch');
  });

  it('lehnt ungültige Adressen ab', () => {
    for (const to of ['a', 'a@b', 'a b@c.ch', 'a@b..ch', 'a@-b.ch', 'a@b.ch\nx@y.ch']) {
      expect(errorKeys('email', { to }), to).not.toEqual([]);
    }
  });
});

describe('SMS und Telefon', () => {
  it('normalisiert Nummern und kodiert den Text', () => {
    expect(payload('sms', { number: '+41 (79) 123-45-67', message: 'Bin da & warte' })).toBe(
      'sms:+41791234567?body=Bin%20da%20%26%20warte',
    );
    expect(payload('tel', { number: '+41 71 000 00 00' })).toBe('tel:+41710000000');
  });

  it('entfernt die eingeklammerte Verkehrsausscheidungsziffer «(0)» nach der Landesvorwahl', () => {
    expect(payload('tel', { number: '+41 (0)44 123 45 67' })).toBe('tel:+41441234567');
    expect(payload('tel', { number: '+49 (0) 30 1234567' })).toBe('tel:+49301234567');
    expect(payload('sms', { number: '+41(0)79 123 45 67', message: '' })).toBe('sms:+41791234567');
    // Nationale Schreibweise und andere Klammern bleiben unverändert.
    expect(payload('tel', { number: '(044) 123 45 67' })).toBe('tel:0441234567');
    expect(payload('tel', { number: '+41 (79) 123 45 67' })).toBe('tel:+41791234567');
  });

  it.each([
    ['0041 (0)44 668 18 00', '0041446681800'],
    ['00 41 (0) 44 668 18 00', '0041446681800'],
    ['(0041) (0)44 668 18 00', '0041446681800'],
    ['(+41) (0)44 668 18 00', '+41446681800'],
    ['+41.(0)44.668.18.00', '+41446681800'],
  ])('entfernt «(0)» auch in der Schreibweise %s', (number, expected) => {
    expect(payload('tel', { number })).toBe(`tel:${expected}`);
    expect(payload('sms', { number })).toBe(`sms:${expected}`);
    expect(payload('vcard', { firstName: 'A', phone: number })).toContain(`TEL;TYPE=WORK,VOICE:${expected}\r\n`);
  });

  it('warnt ohne Ländervorwahl', () => {
    const result = encode('tel', { number: '079 123 45 67' });
    expect(result.ok && result.warnings.map((w) => w.key)).toEqual(['warning.phone.international']);
  });

  it('lehnt ungültige Nummern ab', () => {
    expect(errorKeys('tel', { number: '12' })).toEqual(['error.phone']);
    expect(errorKeys('tel', { number: '+41 79 123;45' })).toEqual(['error.phone']);
  });
});

describe('Geo', () => {
  it('akzeptiert Punkt und Komma', () => {
    expect(payload('geo', { lat: '47,4769', lon: '9.4914' })).toBe('geo:47.4769,9.4914');
    expect(payload('geo', { lat: '-33.8688000', lon: '151.2093' })).toBe('geo:-33.8688,151.2093');
    expect(payload('geo', { lat: '0', lon: '-0.0' })).toBe('geo:0,0');
  });

  it('prüft Wertebereiche und Format', () => {
    expect(errorKeys('geo', { lat: '91', lon: '0' })).toEqual(['error.geo.lat']);
    expect(errorKeys('geo', { lat: '0', lon: '181' })).toEqual(['error.geo.lon']);
    expect(errorKeys('geo', { lat: '1e2', lon: '0' })).toEqual(['error.geo.lat']);
    expect(errorKeys('geo', { lat: '', lon: '' })).toEqual(['error.required', 'error.required']);
  });
});

describe('Längenlimits', () => {
  // Das Eingabefeld kürzt nicht (kein natives maxlength): Jedes Textfeld muss zu lange Werte selbst ablehnen.
  const textFields = Object.values(contentTypes).flatMap((type) =>
    type.fields
      .filter((field) => ['text', 'textarea', 'password'].includes(field.kind))
      .map((field) => ({ type: type.id, field: field.name })),
  );

  it.each(textFields)('$type.$field: zu lange Eingabe ergibt einen Fehler am Feld', ({ type, field }) => {
    const result = encode(type, { [field]: '1'.repeat(5000) });
    expect(result.ok ? [] : result.errors.map((e) => e.field)).toContain(field);
  });

  it('WPA3-Passwort: zu lange Eingabe ergibt einen Fehler', () => {
    expect(errorKeys('wifi', { ssid: 'X', security: 'wpa3', password: 'x'.repeat(129) })).toEqual(['error.tooLong']);
  });
});
