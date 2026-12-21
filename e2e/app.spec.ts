import { readFile } from 'node:fs/promises';
import { inflateSync } from 'node:zlib';
import { type Download, expect, type Page, test } from '@playwright/test';
import { contentTypes } from '../src/content/index.ts';
import { decodeImageFile, logoPng, utf8 } from './helpers.ts';

/** Sammelt Konsolenfehler, Laufzeitfehler und Anfragen an fremde Origins. */
function watch(page: Page): { problems: string[] } {
  const problems: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') problems.push(`${m.type()}: ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  page.on('request', (r) => {
    const url = new URL(r.url());
    if (!['127.0.0.1:4173'].includes(url.host) && !['data:', 'blob:'].includes(url.protocol)) {
      problems.push(`fremde Anfrage: ${r.url()}`);
    }
  });
  return { problems };
}

async function downloadBytes(page: Page, button: string): Promise<{ name: string; bytes: Uint8Array }> {
  const [download] = await Promise.all([page.waitForEvent('download'), page.click(button)]);
  return { name: download.suggestedFilename(), bytes: new Uint8Array(await readFile(await pathOf(download))) };
}

async function pathOf(download: Download): Promise<string> {
  const path = await download.path();
  if (path === null) throw new Error('Download fehlgeschlagen');
  return path;
}

/** Rendert ein exportiertes SVG in einer leeren Seite und liest es zurück. */
async function decodeSvg(page: Page, svg: Uint8Array): Promise<Uint8Array | null> {
  const other = await page.context().newPage();
  const base64 = Buffer.from(svg).toString('base64');
  await other.setContent(
    `<body style="margin:0;background:#fff"><img id="i" width="600" height="600" src="data:image/svg+xml;base64,${base64}"></body>`,
  );
  await other.locator('#i').evaluate((img: HTMLImageElement) => img.decode());
  const png = await other.locator('#i').screenshot();
  await other.close();
  return decodeImageFile(new Uint8Array(png));
}

/** Liest alle PNG-Chunks (Typ und Nutzdaten) nach der 8-Byte-Signatur. */
function pngChunks(bytes: Uint8Array): { type: string; data: Uint8Array }[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const chunks: { type: string; data: Uint8Array }[] = [];
  let offset = 8;
  while (offset + 12 <= bytes.length) {
    const length = view.getUint32(offset);
    const type = Buffer.from(bytes.subarray(offset + 4, offset + 8)).toString('ascii');
    chunks.push({ type, data: bytes.subarray(offset + 8, offset + 8 + length) });
    offset += 12 + length;
  }
  return chunks;
}

/** Entpackt alle FlateDecode-Ströme eines PDFs. */
function inflatePdfStreams(pdf: Uint8Array): string[] {
  const text = Buffer.from(pdf).toString('latin1');
  const streams: string[] = [];
  for (const match of text.matchAll(/\/Length (\d+) \/Filter \/FlateDecode >>\nstream\n/g)) {
    const start = (match.index ?? 0) + match[0].length;
    const compressed = Buffer.from(text.slice(start, start + Number(match[1])), 'latin1');
    streams.push(inflateSync(compressed).toString('latin1'));
  }
  return streams;
}

const verified = 'Readback check passed';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test('lädt unter strikter CSP ohne Fehler und ohne fremde Anfragen', async ({ page }) => {
  const { problems } = watch(page);
  const response = await page.goto('/');
  expect(response?.headers()['content-security-policy']).toContain("default-src 'none'");
  await page.fill('#f-url-url', 'https://example.ch/');
  await expect(page.locator('#export .note.ok')).toContainText(verified);
  // Trusted Types: HTML-Senken sind blockiert.
  const blocked = await page.evaluate(() => {
    try {
      document.body.innerHTML = '<b>x</b>';
      return false;
    } catch {
      return true;
    }
  });
  expect(blocked).toBe(true);
  // Die absichtliche innerHTML-Probe erzeugt genau eine erwartete Meldung.
  expect(problems.filter((p) => !p.includes('TrustedHTML'))).toEqual([]);
});

test('URL: PNG, SVG und PDF werden exportiert und sind lesbar', async ({ page }) => {
  const { problems } = watch(page);
  const url = 'https://example.ch/quietqr/e2e?a=1&b=zwei';
  await page.fill('#f-url-url', url);
  await expect(page.locator('#export')).toContainText(verified);

  for (const size of ['512', '4096']) {
    await page.selectOption('#export-png-size', size);
    const png = await downloadBytes(page, '#export-png');
    expect(png.name).toMatch(/^quietqr-url-\d+px\.png$/);
    expect(await decodeImageFile(png.bytes)).toEqual(utf8(url));
  }

  await page.selectOption('#export-print-size', '30');
  await expect(page.locator('#export-print-info')).toContainText('one module measures');
  const svg = await downloadBytes(page, '#export-svg');
  expect(svg.name).toBe('quietqr-url-30mm.svg');
  expect(Buffer.from(svg.bytes).toString('utf8')).toContain('width="30mm" height="30mm"');
  expect(Buffer.from(svg.bytes).toString('utf8')).not.toContain('<script');
  expect(await decodeSvg(page, svg.bytes)).toEqual(utf8(url));

  await page.selectOption('#export-print-size', '100');
  const pdf = await downloadBytes(page, '#export-pdf');
  expect(pdf.name).toBe('quietqr-url-100mm.pdf');
  const text = Buffer.from(pdf.bytes).toString('latin1');
  expect(text.startsWith('%PDF-1.4')).toBe(true);
  expect(text.endsWith('%%EOF\n')).toBe(true);
  expect(text).not.toContain('example.ch');

  await expect(page.locator('#export [role=status]').last()).toContainText('quietqr-url-100mm.pdf');
  expect(text).toContain('/MediaBox [0 0 283.4646 283.4646]');
  expect(problems).toEqual([]);
});

test('WLAN mit Sonderzeichen und Umlauten wird exakt zurückgelesen', async ({ page }) => {
  await page.click('#type-wifi');
  const values = { ssid: 'Café;Netz,"1"', security: 'wpa2', password: 'pa:ss;w,o"rd\\x', hidden: false };
  await page.fill('#f-wifi-ssid', values.ssid);
  await page.fill('#f-wifi-password', values.password);
  await expect(page.locator('#export')).toContainText(verified);
  // Erwarteter Inhalt aus demselben Kodierer (die Anzeige maskiert das Passwort).
  const encoded = contentTypes.wifi.encode(values);
  if (!encoded.ok) throw new Error('Kodierung fehlgeschlagen');
  const payload = encoded.payload;
  expect(payload).toContain('P:pa\\:ss\\;w\\,o\\"rd\\\\x;');
  const png = await downloadBytes(page, '#export-png');
  expect(await decodeImageFile(png.bytes)).toEqual(utf8(payload));
});

test('WLAN-Passwort leckt nicht in PNG, SVG oder entpackte PDF-Daten', async ({ page }) => {
  await page.click('#type-wifi');
  const ssid = 'PrivatNetz-741852';
  const secret = 'Sup3rS3cr3tWifi#741852';
  await page.fill('#f-wifi-ssid', ssid);
  await page.fill('#f-wifi-password', secret);
  await expect(page.locator('#export')).toContainText(verified);

  const png = await downloadBytes(page, '#export-png');
  const svg = await downloadBytes(page, '#export-svg');
  const pdf = await downloadBytes(page, '#export-pdf');

  // PNG: keine Text-Metadaten-Chunks, kein Geheimnis in Roh- oder entpackten Bilddaten.
  const chunks = pngChunks(png.bytes);
  expect(chunks.some((c) => ['tEXt', 'zTXt', 'iTXt'].includes(c.type))).toBe(false);
  const pngIdat = Buffer.concat(chunks.filter((c) => c.type === 'IDAT').map((c) => c.data));
  const pngInflated = inflateSync(pngIdat).toString('latin1');
  const pngRaw = Buffer.from(png.bytes).toString('latin1');

  // SVG & PDF (roh und entpackte Ströme).
  const svgText = Buffer.from(svg.bytes).toString('utf8');
  const pdfRaw = Buffer.from(pdf.bytes).toString('latin1');
  const pdfStreams = inflatePdfStreams(pdf.bytes);
  expect(pdfStreams.length).toBeGreaterThan(0);

  for (const needle of [secret, ssid, 'WIFI:']) {
    expect(png.name).not.toContain(needle);
    expect(svg.name).not.toContain(needle);
    expect(pdf.name).not.toContain(needle);
    expect(pngRaw).not.toContain(needle);
    expect(pngInflated).not.toContain(needle);
    expect(svgText).not.toContain(needle);
    expect(pdfRaw).not.toContain(needle);
    for (const stream of pdfStreams) expect(stream).not.toContain(needle);
  }

  const encoded = contentTypes.wifi.encode({ ssid, security: 'wpa2', password: secret, hidden: false });
  if (!encoded.ok) throw new Error('Kodierung fehlgeschlagen');
  expect(await decodeImageFile(png.bytes)).toEqual(utf8(encoded.payload));
});

test('Logo: ECC H, Export lesbar, SVG enthält nur das neu gerenderte PNG', async ({ page }) => {
  const { problems } = watch(page);
  const url = 'https://example.ch/mit-logo';
  await page.fill('#f-url-url', url);
  await page.setInputFiles('#logo-file', { name: 'logo.png', mimeType: 'image/png', buffer: logoPng() });
  await expect(page.locator('.logo-form')).toContainText('Logo loaded');
  await expect(page.locator('#design-ecc')).toBeDisabled();
  await expect(page.locator('.preview-info')).toContainText('Error correction H');
  await expect(page.locator('#export')).toContainText(verified);

  for (const plate of ['none', 'background', 'border']) {
    await page.selectOption('#logo-plate', plate);
    await expect(page.locator('#export')).toContainText(verified);
    const png = await downloadBytes(page, '#export-png');
    expect(await decodeImageFile(png.bytes)).toEqual(utf8(url));
  }

  const svg = Buffer.from((await downloadBytes(page, '#export-svg')).bytes).toString('utf8');
  const hrefs = [...svg.matchAll(/href="([^"]+)"/g)].map((m) => m[1] ?? '');
  expect(hrefs.length).toBe(2);
  for (const href of hrefs) expect(href).toMatch(/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/);
  expect(await decodeSvg(page, Buffer.from(svg))).toEqual(utf8(url));

  const pdf = Buffer.from((await downloadBytes(page, '#export-pdf')).bytes).toString('latin1');
  expect(pdf).toContain('/Subtype /Image');
  expect(pdf).toContain('/SMask');
  expect(problems).toEqual([]);
});

test('SVG als Logo wird abgelehnt, auch mit falscher Endung', async ({ page }) => {
  await page.fill('#f-url-url', 'https://example.ch/');
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
  await page.setInputFiles('#logo-file', { name: 'logo.png', mimeType: 'image/png', buffer: svg });
  await expect(page.locator('.logo-form [role=alert]')).toContainText(
    'SVG files are not supported for security reasons',
  );
  await expect(page.locator('.qr-frame svg image')).toHaveCount(0);
});

test('kleine Druckgrösse: Hinweis auf zu kleine Module', async ({ page }) => {
  await page.fill('#f-url-url', `https://example.ch/${'x'.repeat(200)}`);
  await page.selectOption('#export-print-size', '20');
  await expect(page.locator('#export-print-info')).toContainText('hard for smartphones to read');
  await page.selectOption('#export-print-size', '100');
  await expect(page.locator('#export-print-info')).not.toContainText('hard for smartphones to read');
});

test('unlesbarer Code: Warnung mit Vorschlägen und gesperrter Export', async ({ page }) => {
  await page.fill('#f-url-url', 'https://example.ch/');
  await expect(page.locator('#export')).toContainText(verified);
  await page.locator('#design-fg').fill('#f4f4f4');
  const alert = page.locator('#export [role=alert]');
  await expect(alert).toBeVisible();
  await expect(alert).toContainText('could not be read');
  await expect(alert).toContainText('Increase contrast');
  await expect(alert).toContainText('Export is blocked');
  await expect(page.locator('#export')).not.toContainText(verified);
  for (const id of ['#export-png', '#export-svg', '#export-pdf']) await expect(page.locator(id)).toBeDisabled();
  // Wieder lesbar → Export wieder frei.
  await page.locator('#design-fg').fill('#000000');
  await expect(page.locator('#export .note.ok')).toContainText(verified);
  for (const id of ['#export-png', '#export-svg', '#export-pdf']) await expect(page.locator(id)).toBeEnabled();
});

test('Prüfmodul nicht ladbar: Warnung, Export aber möglich', async ({ page }) => {
  await page.route('**/*.wasm', (route) => route.abort());
  await page.goto('/');
  const url = 'https://example.ch/ungeprueft';
  await page.fill('#f-url-url', url);
  const alert = page.locator('#export [role=alert]');
  await expect(alert).toContainText('readback check unavailable');
  await expect(alert).not.toContainText('Export is blocked');
  for (const id of ['#export-png', '#export-svg', '#export-pdf']) await expect(page.locator(id)).toBeEnabled();
  const png = await downloadBytes(page, '#export-png');
  expect(await decodeImageFile(png.bytes)).toEqual(utf8(url));
});

test('ohne gültigen Inhalt ist der Export gesperrt', async ({ page }) => {
  for (const id of ['#export-png', '#export-svg', '#export-pdf']) await expect(page.locator(id)).toBeDisabled();
});

test('Fokuswechsel aus leerem optionalem Feld auf Export-Button lädt direkt herunter', async ({ page }) => {
  await page.click('#type-vcard');
  await page.fill('#f-vcard-firstName', 'Anna');
  await expect(page.locator('#export .note.ok')).toContainText(verified);
  // In unberührtes optionales Feld klicken und direkt auf PNG-Export klicken (blur darf Klick nicht schlucken).
  await page.click('#f-vcard-lastName');
  const png = await downloadBytes(page, '#export-png');
  expect(png.name).toMatch(/^quietqr-vcard-\d+px\.png$/);
});

test('Sprachumschaltung: Englisch Standard, Deutsch wählbar unter Erhalt der Eingaben', async ({ page }) => {
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('#content-heading')).toHaveText('Content');
  await page.fill('#f-url-url', 'https://example.ch/');
  await expect(page.locator('#export .note.ok')).toContainText(verified);

  await page.click('#lang-de');
  await expect(page.locator('html')).toHaveAttribute('lang', 'de');
  await expect(page.locator('#content-heading')).toHaveText('Inhalt');
  await expect(page.locator('#f-url-url')).toHaveValue('https://example.ch/');
  await expect(page.locator('#export .note.ok')).toContainText('Rücklesetest bestanden');

  await page.click('#lang-en');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('#content-heading')).toHaveText('Content');

  await page.click('#theme-dark');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.click('#theme-light');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
});

test('Typwechsel mit fokussiertem Feld markiert das gleichnamige Feld des neuen Typs nicht', async ({ page }) => {
  // Safari/iOS: Ein angetippter Knopf erhält keinen Fokus; das Eingabefeld wird erst beim
  // Neuaufbau entfernt und löst dann «blur» aus. SMS und Telefon teilen den Feldnamen «number».
  const switchKeepingFocus = (id: string) =>
    page.evaluate((target) => (document.getElementById(target) as HTMLButtonElement).click(), id);

  await page.click('#type-sms');
  await page.focus('#f-sms-number');
  await page.keyboard.type('+41 79 123 45 67');
  await switchKeepingFocus('type-tel');
  await expect(page.locator('#f-tel-number')).toBeVisible();
  await page.waitForTimeout(100);
  await expect(page.locator('#f-tel-number')).not.toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('.field-error:not([hidden])')).toHaveCount(0);

  await page.focus('#f-tel-number');
  await switchKeepingFocus('type-sms');
  await expect(page.locator('#f-sms-number')).toHaveValue('+41 79 123 45 67');
  await page.waitForTimeout(100);
  await expect(page.locator('.field-error:not([hidden])')).toHaveCount(0);
});

test('Fehlerkorrektur: Wahl ist Mindeststufe, Anhebung nur in der Infozeile', async ({ page }) => {
  await expect(page.locator('label[for=design-ecc]')).toHaveText('Minimum error correction');
  await expect(page.locator('#design-ecc-help')).toBeVisible();
  // Kurzer Inhalt: M wird ohne grösseren Code auf Q angehoben.
  await page.fill('#f-url-url', 'https://example.ch/');
  await expect(page.locator('.preview-info')).toContainText('Error correction Q (selected: M)');
  await expect(page.locator('.preview')).not.toContainText('automatically raised');
  // Gewählte Stufe passt genau: keine Angabe «selected».
  await page.selectOption('#design-ecc', 'H');
  await expect(page.locator('.preview-info')).toContainText('Error correction H');
  await expect(page.locator('.preview-info')).not.toContainText('selected');
});

test('zu lange Eingabe wird gemeldet, nicht still gekürzt', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const paste = async (selector: string, text: string) => {
    await page.evaluate((value) => navigator.clipboard.writeText(value), text);
    await page.focus(selector);
    await page.keyboard.press('ControlOrMeta+V');
  };

  const url = `https://example.ch/?token=${'a'.repeat(2100)}`;
  await paste('#f-url-url', url);
  await expect(page.locator('#f-url-url')).toHaveValue(url);
  await expect(page.locator('#f-url-url-error')).toHaveText('At most 2000 characters.');
  await expect(page.locator('#export-png')).toBeDisabled();

  await page.click('#type-wifi');
  await page.fill('#f-wifi-ssid', 'Heimnetz');
  await page.selectOption('#f-wifi-security', 'wpa3');
  await paste('#f-wifi-password', 'x'.repeat(129));
  await expect(page.locator('#f-wifi-password-error')).toHaveText('At most 128 characters.');
  await expect(page.locator('#export-png')).toBeDisabled();
});

test('Text lässt sich in ein Eingabefeld ziehen', async ({ page }) => {
  await page.locator('#content-heading').selectText();
  await page.locator('#content-heading').dragTo(page.locator('#f-url-url'), { sourcePosition: { x: 8, y: 8 } });
  await expect(page.locator('#f-url-url')).toHaveValue('Content');
});

test('daneben abgelegte Dateien und Links ersetzen die Seite nicht', async ({ page }) => {
  // Liefert je Ereignis, ob das Standardverhalten des Browsers (Öffnen bzw. Einfügen) unterdrückt ist.
  const prevented = (selector: string, kind: 'file' | 'link') =>
    page.evaluate(
      ([target, dragged]) => {
        const dataTransfer = new DataTransfer();
        if (dragged === 'file') dataTransfer.items.add(new File(['x'], 'x.txt', { type: 'text/plain' }));
        else dataTransfer.setData('text/uri-list', 'https://example.ch/');
        return ['dragover', 'drop'].map((type) => {
          const event = new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer });
          document.querySelector(target)?.dispatchEvent(event);
          return event.defaultPrevented;
        });
      },
      [selector, kind] as const,
    );
  expect(await prevented('#content-heading', 'file')).toEqual([true, true]);
  expect(await prevented('#content-heading', 'link')).toEqual([true, true]);
  expect(await prevented('#f-url-url', 'file')).toEqual([true, true]);
  expect(await prevented('#design-ecc', 'link')).toEqual([true, true]);
  expect(await prevented('#f-url-url', 'link')).toEqual([false, false]);
});

test('Prüffehler beim PNG-Export: andere PNG-Grösse prüft neu und gibt den Export frei', async ({ page }) => {
  const url = 'https://example.ch/';
  const buttons = ['#export-png', '#export-svg', '#export-pdf'];
  await page.fill('#f-url-url', url);
  await expect(page.locator('#export .note.ok')).toContainText(verified);

  // Canvas-Auslesen schlägt fehl, solange der Schalter gesetzt ist (z. B. zu wenig Speicher).
  await page.evaluate(() => {
    const original = CanvasRenderingContext2D.prototype.getImageData;
    document.documentElement.dataset['failReadback'] = '1';
    CanvasRenderingContext2D.prototype.getImageData = function (...args: Parameters<typeof original>) {
      const { dataset } = document.documentElement;
      dataset['readbacks'] = String(Number(dataset['readbacks'] ?? 0) + 1);
      if (dataset['failReadback'] === '1') throw new Error('kein Speicher');
      return original.apply(this, args);
    };
  });
  await page.selectOption('#export-png-size', '4096');
  await page.click('#export-png');
  const alert = page.locator('#export [role=alert]');
  await expect(alert).toContainText('choose a different PNG size');
  for (const id of buttons) await expect(page.locator(id)).toBeDisabled();

  // Fehler besteht weiter: Die Grössenwahl allein hebt die Sperre nicht auf.
  await page.selectOption('#export-png-size', '2048');
  await expect(page.locator('html')).toHaveAttribute('data-readbacks', '2');
  await expect(alert).toContainText('internal error');
  for (const id of buttons) await expect(page.locator(id)).toBeDisabled();

  await page.evaluate(() => {
    document.documentElement.dataset['failReadback'] = '0';
  });
  await page.selectOption('#export-png-size', '512');
  await expect(page.locator('#export .note.ok')).toContainText(verified);
  for (const id of buttons) await expect(page.locator(id)).toBeEnabled();
  const png = await downloadBytes(page, '#export-png');
  expect(await decodeImageFile(png.bytes)).toEqual(utf8(url));
});
