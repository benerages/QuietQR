import type { EccLevel } from '../qr/encode.ts';
import { LOGO_AREA_DEFAULT, type LogoPlate } from './logo-layout.ts';

export const moduleShapes = ['square', 'rounded', 'dots'] as const;
export type ModuleShape = (typeof moduleShapes)[number];

export const finderShapes = ['square', 'rounded', 'circle'] as const;
export type FinderShape = (typeof finderShapes)[number];

export const QUIET_ZONE_MIN = 4;
export const QUIET_ZONE_MAX = 16;

export interface Design {
  readonly foreground: string;
  readonly background: string;
  readonly moduleShape: ModuleShape;
  readonly finderShape: FinderShape;
  readonly quietZone: number;
  readonly ecc: EccLevel;
  /** Gewünschte Logo-Fläche in Prozent (wirksam nur mit Logo). */
  readonly logoArea: number;
  readonly logoPlate: LogoPlate;
}

export const defaultDesign: Design = {
  foreground: '#000000',
  background: '#ffffff',
  moduleShape: 'square',
  finderShape: 'square',
  quietZone: 4,
  ecc: 'M',
  logoArea: LOGO_AREA_DEFAULT,
  logoPlate: 'none',
};

/** Begrenzt die Ruhezone auf den erlaubten Bereich (mindestens 4 Module). */
export function clampQuietZone(value: number): number {
  if (!Number.isFinite(value)) return QUIET_ZONE_MIN;
  return Math.min(QUIET_ZONE_MAX, Math.max(QUIET_ZONE_MIN, Math.round(value)));
}
