import type { Message } from '../content/types.ts';

export interface Rgb {
  readonly r: number;
  readonly g: number;
  readonly b: number;
}

const hexPattern = /^#[0-9a-f]{6}$/i;

/** Nur das Format #rrggbb ist erlaubt – damit gelangt nie freier Text in SVG/CSS. */
export function isHexColor(value: string): boolean {
  return hexPattern.test(value);
}

export function parseHex(value: string): Rgb | null {
  if (!isHexColor(value)) return null;
  return {
    r: Number.parseInt(value.slice(1, 3), 16),
    g: Number.parseInt(value.slice(3, 5), 16),
    b: Number.parseInt(value.slice(5, 7), 16),
  };
}

/** Relative Leuchtdichte nach WCAG 2.x. */
export function luminance({ r, g, b }: Rgb): number {
  const channel = (c: number): number => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

export function contrastRatio(a: Rgb, b: Rgb): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

export type ContrastLevel = 'ok' | 'low' | 'too-low';

export interface ContrastCheck {
  readonly ratio: number;
  readonly level: ContrastLevel;
  readonly inverted: boolean;
  readonly messages: readonly Message[];
}

/**
 * Schwellen: unter 3:1 sehr wahrscheinlich nicht scannbar, unter 4.5:1 riskant.
 * Massgebend bleibt der Rücklesetest (src/verify/); dies ist eine Frühwarnung.
 */
export function checkContrast(foreground: string, background: string): ContrastCheck {
  const fg = parseHex(foreground) ?? { r: 0, g: 0, b: 0 };
  const bg = parseHex(background) ?? { r: 255, g: 255, b: 255 };
  const ratio = contrastRatio(fg, bg);
  const inverted = luminance(fg) > luminance(bg);
  const level: ContrastLevel = ratio < 3 ? 'too-low' : ratio < 4.5 ? 'low' : 'ok';
  const ratioText = ratio.toFixed(1);

  const messages: Message[] = [];
  if (level === 'too-low') messages.push({ key: 'contrast.tooLow', params: { ratio: ratioText } });
  else if (level === 'low') messages.push({ key: 'contrast.low', params: { ratio: ratioText } });
  else messages.push({ key: 'contrast.ok', params: { ratio: ratioText } });
  if (inverted) messages.push({ key: 'contrast.inverted' });

  return { ratio, level, inverted, messages };
}
