/**
 * Eigenständige SVG-Datei aus dem Modell – als String, ohne DOM.
 *
 * Alle Werte stammen aus dem geprüften Modell (Zahlen, #rrggbb, selbst
 * erzeugte PNG-Data-URL). Trotzdem wird jeder Wert XML-maskiert und die
 * Data-URL erneut geprüft (Verteidigung in der Tiefe). Es gibt keine
 * externen Verweise, keine Skripte und keine Inhalte des QR-Codes als Text.
 */
import { isHexColor } from '../render/color.ts';
import { isPngDataUrl, LOGO_PLATE_COLOR, n, type SvgModel } from '../render/svg-model.ts';
import { isPrintSize, type PrintSizeMm } from './print-size.ts';

export function xmlEscape(value: string): string {
  return value.replace(/[&<>"']/g, (c) =>
    c === '&' ? '&amp;' : c === '<' ? '&lt;' : c === '>' ? '&gt;' : c === '"' ? '&quot;' : '&apos;',
  );
}

function attrs(values: Readonly<Record<string, string>>): string {
  return Object.entries(values)
    .map(([name, value]) => ` ${name}="${xmlEscape(value)}"`)
    .join('');
}

export function svgString(model: SvgModel, title: string, sizeMm: PrintSizeMm): string {
  if (!isHexColor(model.foreground) || !isHexColor(model.background)) throw new Error('Ungültige Farbe.');
  if (!isPrintSize(sizeMm)) throw new Error('Ungültige Druckgrösse.');
  const size = String(model.size);
  const root: Record<string, string> = {
    xmlns: 'http://www.w3.org/2000/svg',
    'xmlns:xlink': 'http://www.w3.org/1999/xlink',
    version: '1.1',
    // Gewählte Druckgrösse, gleich wie beim PDF-Export.
    width: `${sizeMm}mm`,
    height: `${sizeMm}mm`,
    viewBox: `0 0 ${size} ${size}`,
  };
  if (model.crisp) root['shape-rendering'] = 'crispEdges';

  const parts: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<svg${attrs(root)}>`,
    `<title>${xmlEscape(title)}</title>`,
    `<rect${attrs({ width: size, height: size, fill: model.background })}/>`,
  ];
  if (model.modulesPath !== '') parts.push(`<path${attrs({ d: model.modulesPath, fill: model.foreground })}/>`);
  parts.push(`<path${attrs({ d: model.findersPath, fill: model.foreground, 'fill-rule': 'evenodd' })}/>`);

  if (model.logo !== null) {
    const { plate, image } = model.logo;
    if (plate !== null) {
      const plateAttrs: Record<string, string> = {
        x: n(plate.x),
        y: n(plate.y),
        width: n(plate.width),
        height: n(plate.height),
        fill: LOGO_PLATE_COLOR,
      };
      if (plate.radius > 0) {
        plateAttrs['rx'] = n(plate.radius);
        plateAttrs['shape-rendering'] = 'geometricPrecision';
      }
      parts.push(`<rect${attrs(plateAttrs)}/>`);
    }
    if (!isPngDataUrl(image.href)) throw new Error('Ungültiges Logo.');
    // href (SVG 2) und xlink:href (ältere Grafikprogramme) zeigen auf dieselbe Data-URL.
    parts.push(
      `<image${attrs({
        x: n(image.x),
        y: n(image.y),
        width: n(image.width),
        height: n(image.height),
        preserveAspectRatio: 'xMidYMid meet',
        href: image.href,
        'xlink:href': image.href,
      })}/>`,
    );
  }
  parts.push('</svg>', '');
  return parts.join('\n');
}
