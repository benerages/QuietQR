import type { QrMatrix } from '../qr/encode.ts';
import { isHexColor } from './color.ts';
import { clampQuietZone, type Design, type FinderShape, type ModuleShape } from './design.ts';
import {
  fitLogo,
  inBox,
  type LogoPlacement,
  type LogoPlate,
  logoInset,
  type ModuleRect,
  placeLogo,
} from './logo-layout.ts';

/**
 * Bereits normalisiertes Logo: ein von der Anwendung selbst neu gerendertes PNG
 * (siehe src/logo/). Fremdes Markup oder externe Verweise gelangen nie hierher.
 */
export interface LogoImage {
  /** data:image/png;base64,… */
  readonly dataUrl: string;
  /** Pixelmasse des normalisierten PNG. */
  readonly width: number;
  readonly height: number;
}

export interface SvgLogo {
  /** Tatsächlich ausgesparte Fläche in Prozent der Symbolfläche. */
  readonly areaPercent: number;
  /** true, wenn das Logo wegen der Fehlerkorrektur verkleinert wurde. */
  readonly reduced: boolean;
  /** Weisse Fläche hinter dem Logo (null = keine). */
  readonly plate: (ModuleRect & { readonly radius: number }) | null;
  readonly image: ModuleRect & { readonly href: string };
}

/**
 * Reines Datenmodell der Grafik in Moduleinheiten (1 Modul = 1 Einheit).
 * Pfade bestehen ausschliesslich aus Zahlen und Pfadbefehlen, Farben sind
 * geprüfte #rrggbb-Werte – es fliesst kein Nutzertext in die Grafik.
 */
export interface SvgModel {
  /** Kantenlänge inklusive Ruhezone, in Modulen. */
  readonly size: number;
  readonly foreground: string;
  readonly background: string;
  /** Datenmodule (fill-rule nonzero). */
  readonly modulesPath: string;
  /** Positionsmarker (fill-rule evenodd für die Ringe). */
  readonly findersPath: string;
  readonly crisp: boolean;
  readonly logo: SvgLogo | null;
}

/** Weiss nach Vorgabe; bewusst fest, unabhängig von der Hintergrundfarbe. */
export const LOGO_PLATE_COLOR = '#ffffff';

const pngDataUrl = /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/;

/** Nur selbst erzeugte PNG-Data-URLs sind zulässig (Verteidigung in der Tiefe). */
export function isPngDataUrl(value: string): boolean {
  return pngDataUrl.test(value);
}

const FINDER = 7;

/** Zahlen kompakt und ohne Exponentialschreibweise formatieren. */
export function n(value: number): string {
  const rounded = Math.round(value * 1000) / 1000;
  return Object.is(rounded, -0) ? '0' : String(rounded);
}

export function isFinderModule(size: number, x: number, y: number): boolean {
  const inLeft = x < FINDER;
  const inTop = y < FINDER;
  const inRight = x >= size - FINDER;
  const inBottom = y >= size - FINDER;
  return (inLeft && inTop) || (inRight && inTop) || (inLeft && inBottom);
}

function roundedRect(x: number, y: number, w: number, h: number, r: number): string {
  return (
    `M${n(x + r)} ${n(y)}H${n(x + w - r)}A${n(r)} ${n(r)} 0 0 1 ${n(x + w)} ${n(y + r)}` +
    `V${n(y + h - r)}A${n(r)} ${n(r)} 0 0 1 ${n(x + w - r)} ${n(y + h)}` +
    `H${n(x + r)}A${n(r)} ${n(r)} 0 0 1 ${n(x)} ${n(y + h - r)}` +
    `V${n(y + r)}A${n(r)} ${n(r)} 0 0 1 ${n(x + r)} ${n(y)}Z`
  );
}

function rect(x: number, y: number, w: number, h: number): string {
  return `M${n(x)} ${n(y)}h${n(w)}v${n(h)}h${n(-w)}Z`;
}

function circle(cx: number, cy: number, r: number): string {
  return `M${n(cx - r)} ${n(cy)}a${n(r)} ${n(r)} 0 1 0 ${n(2 * r)} 0a${n(r)} ${n(r)} 0 1 0 ${n(-2 * r)} 0Z`;
}

function finderPath(x: number, y: number, shape: FinderShape): string {
  switch (shape) {
    case 'square':
      return rect(x, y, 7, 7) + rect(x + 1, y + 1, 5, 5) + rect(x + 2, y + 2, 3, 3);
    case 'rounded':
      return roundedRect(x, y, 7, 7, 2) + roundedRect(x + 1, y + 1, 5, 5, 1.5) + roundedRect(x + 2, y + 2, 3, 3, 1);
    case 'circle':
      return circle(x + 3.5, y + 3.5, 3.5) + circle(x + 3.5, y + 3.5, 2.5) + circle(x + 3.5, y + 3.5, 1.5);
  }
}

/** Dunkles Datenmodul, das gezeichnet wird (kein Positionsmarker, nicht ausgespart). */
type Visible = (x: number, y: number) => boolean;

function squareModules(matrix: QrMatrix, offset: number, visible: Visible): string {
  const parts: string[] = [];
  for (let y = 0; y < matrix.size; y++) {
    let x = 0;
    while (x < matrix.size) {
      if (!visible(x, y)) {
        x++;
        continue;
      }
      const start = x;
      while (x < matrix.size && visible(x, y)) x++;
      parts.push(rect(start + offset, y + offset, x - start, 1));
    }
  }
  return parts.join('');
}

/** Ecken nur dort runden, wo beide angrenzenden Seiten frei sind (verbundener Look). */
function roundedModule(x: number, y: number, offset: number, visible: Visible): string {
  const r = 0.5;
  const dark = (dx: number, dy: number): boolean => visible(x + dx, y + dy);
  const up = dark(0, -1);
  const down = dark(0, 1);
  const left = dark(-1, 0);
  const right = dark(1, 0);
  const tl = !up && !left;
  const tr = !up && !right;
  const br = !down && !right;
  const bl = !down && !left;
  const X = x + offset;
  const Y = y + offset;

  let d = `M${n(X + (tl ? r : 0))} ${n(Y)}H${n(X + 1 - (tr ? r : 0))}`;
  if (tr) d += `A${n(r)} ${n(r)} 0 0 1 ${n(X + 1)} ${n(Y + r)}`;
  d += `V${n(Y + 1 - (br ? r : 0))}`;
  if (br) d += `A${n(r)} ${n(r)} 0 0 1 ${n(X + 1 - r)} ${n(Y + 1)}`;
  d += `H${n(X + (bl ? r : 0))}`;
  if (bl) d += `A${n(r)} ${n(r)} 0 0 1 ${n(X)} ${n(Y + 1 - r)}`;
  d += `V${n(Y + (tl ? r : 0))}`;
  if (tl) d += `A${n(r)} ${n(r)} 0 0 1 ${n(X + r)} ${n(Y)}`;
  return `${d}Z`;
}

function shapedModules(
  matrix: QrMatrix,
  offset: number,
  shape: Exclude<ModuleShape, 'square'>,
  visible: Visible,
): string {
  const parts: string[] = [];
  for (let y = 0; y < matrix.size; y++) {
    for (let x = 0; x < matrix.size; x++) {
      if (!visible(x, y)) continue;
      parts.push(
        shape === 'dots' ? circle(x + offset + 0.5, y + offset + 0.5, 0.45) : roundedModule(x, y, offset, visible),
      );
    }
  }
  return parts.join('');
}

function shift(rect: ModuleRect, offset: number): ModuleRect {
  return { x: rect.x + offset, y: rect.y + offset, width: rect.width, height: rect.height };
}

function buildLogo(placement: LogoPlacement, logo: LogoImage, plateKind: LogoPlate, offset: number): SvgLogo {
  const { box } = placement;
  const aspect = logo.width / logo.height;
  const image = shift(fitLogo(box, aspect, logoInset(plateKind)), offset);
  const plate = plateKind === 'none' ? null : { ...shift(box, offset), radius: plateKind === 'border' ? 1 : 0 };
  return {
    areaPercent: placement.areaPercent,
    reduced: placement.reduced,
    plate,
    image: { ...image, href: logo.dataUrl },
  };
}

export function buildSvgModel(matrix: QrMatrix, design: Design, logo: LogoImage | null = null): SvgModel {
  if (!isHexColor(design.foreground) || !isHexColor(design.background)) {
    throw new Error('Ungültige Farbe.');
  }
  if (
    logo !== null &&
    (!isPngDataUrl(logo.dataUrl) ||
      !(Number.isFinite(logo.width) && logo.width > 0 && Number.isFinite(logo.height) && logo.height > 0))
  ) {
    throw new Error('Ungültiges Logo.');
  }
  const quiet = clampQuietZone(design.quietZone);
  const size = matrix.size + 2 * quiet;
  const far = matrix.size - FINDER + quiet;

  const placement =
    logo === null ? null : placeLogo(matrix.version, matrix.ecc, design.logoArea, logo.width / logo.height);
  const box = placement?.box ?? null;
  const visible: Visible = (x, y) => matrix.isDark(x, y) && !isFinderModule(matrix.size, x, y) && !inBox(box, x, y);

  const modulesPath =
    design.moduleShape === 'square'
      ? squareModules(matrix, quiet, visible)
      : shapedModules(matrix, quiet, design.moduleShape, visible);

  const findersPath =
    finderPath(quiet, quiet, design.finderShape) +
    finderPath(far, quiet, design.finderShape) +
    finderPath(quiet, far, design.finderShape);

  return {
    size,
    foreground: design.foreground.toLowerCase(),
    background: design.background.toLowerCase(),
    modulesPath,
    findersPath,
    crisp: design.moduleShape === 'square' && design.finderShape === 'square',
    logo: placement !== null && logo !== null ? buildLogo(placement, logo, design.logoPlate, quiet) : null,
  };
}
