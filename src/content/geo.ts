import type { ContentType, FieldError } from './types.ts';
import { fieldError, str } from './validate.ts';

/** Akzeptiert Punkt oder Komma als Dezimaltrennzeichen, höchstens 7 Nachkommastellen (~1 cm). */
function parseCoordinate(raw: string, limit: number): number | null {
  const text = raw.replace(',', '.');
  if (!/^[+-]?\d{1,3}(?:\.\d{1,7})?$/.test(text)) return null;
  const value = Number(text);
  return Number.isFinite(value) && Math.abs(value) <= limit ? value : null;
}

/** Ohne Exponentialschreibweise und ohne überflüssige Nullen. */
function formatCoordinate(value: number): string {
  return value
    .toFixed(7)
    .replace(/\.?0+$/, '')
    .replace(/^-0$/, '0');
}

/** Geo-URI nach RFC 5870: geo:<Breite>,<Länge> (WGS 84). */
export const geoContent: ContentType = {
  id: 'geo',
  labelKey: 'type.geo',
  fields: [
    { name: 'lat', labelKey: 'field.geo.lat', kind: 'text', required: true, maxLength: 16, inputMode: 'decimal' },
    {
      name: 'lon',
      labelKey: 'field.geo.lon',
      kind: 'text',
      required: true,
      maxLength: 16,
      inputMode: 'decimal',
      helpKey: 'help.geo',
    },
  ],
  defaults: { lat: '', lon: '' },

  encode(values) {
    const errors: FieldError[] = [];
    const latRaw = str(values, 'lat');
    const lonRaw = str(values, 'lon');
    const lat = latRaw === '' ? null : parseCoordinate(latRaw, 90);
    const lon = lonRaw === '' ? null : parseCoordinate(lonRaw, 180);

    if (latRaw === '') errors.push(fieldError('lat', 'error.required'));
    else if (lat === null) errors.push(fieldError('lat', 'error.geo.lat'));
    if (lonRaw === '') errors.push(fieldError('lon', 'error.required'));
    else if (lon === null) errors.push(fieldError('lon', 'error.geo.lon'));
    if (errors.length > 0 || lat === null || lon === null) return { ok: false, errors };

    const payload = `geo:${formatCoordinate(lat)},${formatCoordinate(lon)}`;
    return { ok: true, payload, display: payload, warnings: [] };
  },
};
