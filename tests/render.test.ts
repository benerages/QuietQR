import { describe, expect, it } from 'vitest';
import { encodeQr, type QrMatrix } from '../src/qr/encode.ts';
import { checkContrast, contrastRatio, isHexColor, parseHex } from '../src/render/color.ts';
import { clampQuietZone, defaultDesign, finderShapes, moduleShapes } from '../src/render/design.ts';
import { buildSvgModel, isFinderModule } from '../src/render/svg-model.ts';

function matrix(text = 'https://example.ch/'): QrMatrix {
  const result = encodeQr(text, 'M');
  if (!result.ok) throw new Error('encode failed');
  return result.matrix;
}

describe('Farben und Kontrast', () => {
  it('akzeptiert nur #rrggbb', () => {
    expect(isHexColor('#00ff7A')).toBe(true);
    for (const bad of ['#fff', 'red', '#00ff7a;x', 'url(#a)', '#00ff7a"', '']) expect(isHexColor(bad), bad).toBe(false);
  });

  it('berechnet den WCAG-Kontrast', () => {
    const black = parseHex('#000000');
    const white = parseHex('#ffffff');
    expect(black && white && contrastRatio(black, white)).toBeCloseTo(21, 5);
  });

  it('stuft ein und erkennt invertierte Farben', () => {
    expect(checkContrast('#000000', '#ffffff').level).toBe('ok');
    expect(checkContrast('#777777', '#ffffff').level).toBe('low');
    expect(checkContrast('#bbbbbb', '#ffffff').level).toBe('too-low');
    const inverted = checkContrast('#ffffff', '#000000');
    expect(inverted.inverted).toBe(true);
    expect(inverted.messages.map((m) => m.key)).toContain('contrast.inverted');
  });
});

describe('Ruhezone', () => {
  it('erzwingt 4 bis 16 Module', () => {
    expect(clampQuietZone(0)).toBe(4);
    expect(clampQuietZone(2)).toBe(4);
    expect(clampQuietZone(7.4)).toBe(7);
    expect(clampQuietZone(99)).toBe(16);
    expect(clampQuietZone(Number.NaN)).toBe(4);
  });
});

describe('SVG-Modell', () => {
  it('berücksichtigt die Ruhezone in der Gesamtgrösse', () => {
    const m = matrix();
    expect(buildSvgModel(m, { ...defaultDesign, quietZone: 4 }).size).toBe(m.size + 8);
    expect(buildSvgModel(m, { ...defaultDesign, quietZone: 1 }).size).toBe(m.size + 8);
    expect(buildSvgModel(m, { ...defaultDesign, quietZone: 10 }).size).toBe(m.size + 20);
  });

  it('erkennt die drei Positionsmarker-Bereiche', () => {
    expect(isFinderModule(21, 0, 0)).toBe(true);
    expect(isFinderModule(21, 20, 0)).toBe(true);
    expect(isFinderModule(21, 0, 20)).toBe(true);
    expect(isFinderModule(21, 20, 20)).toBe(false);
    expect(isFinderModule(21, 10, 10)).toBe(false);
  });

  it('erzeugt für alle Formen nur Zahlen und Pfadbefehle', () => {
    const m = matrix();
    for (const moduleShape of moduleShapes) {
      for (const finderShape of finderShapes) {
        const model = buildSvgModel(m, { ...defaultDesign, moduleShape, finderShape });
        expect(model.modulesPath, `${moduleShape}/${finderShape}`).toMatch(/^[MmHhVvAaZz0-9 .-]+$/);
        expect(model.findersPath).toMatch(/^[MmHhVvAaZz0-9 .-]+$/);
        expect(model.modulesPath).not.toMatch(/e[+-]?\d/);
      }
    }
  });

  it('weist ungültige Farben zurück', () => {
    expect(() => buildSvgModel(matrix(), { ...defaultDesign, foreground: 'red"/><script>' })).toThrow();
  });
});
