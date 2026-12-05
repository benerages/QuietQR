/**
 * Verbindet Inhalt, Gestaltung und Logo zu einer QR-Matrix.
 *
 * Mit Logo:
 * - Fehlerkorrektur immer H.
 * - Mindestversion, damit die Aussparung die Strukturelemente nicht berührt.
 * - Einzelne Versionen haben eine für Logos ungünstige Blockaufteilung
 *   (z. B. 13, 15, 18). Wird das Logo dort stark verkleinert, wird bis zu
 *   MAX_EXTRA_VERSIONS grössere Version gewählt, sofern das Logo dadurch
 *   deutlich (≥ 25 %) mehr Fläche erhält.
 */
import { type EccLevel, type EncodeResult, encodeQr } from '../qr/encode.ts';
import type { Design } from './design.ts';
import { clampLogoArea, effectiveEcc, minVersionForLogo, placeLogo } from './logo-layout.ts';

const MAX_EXTRA_VERSIONS = 2;
const MIN_GAIN = 1.25;

export interface DesignEncodeResult {
  readonly qr: EncodeResult;
  /** Angeforderte Fehlerkorrektur nach Logo-Regel (Basis für «automatisch erhöht»). */
  readonly requestedEcc: EccLevel;
  /** Version wurde wegen des Logos über das inhaltlich Nötige hinaus erhöht. */
  readonly enlargedForLogo: boolean;
}

/**
 * @param logoAspect Seitenverhältnis (Breite/Höhe) des Logos oder null ohne Logo.
 */
export function encodeForDesign(
  payload: string,
  design: Readonly<Design>,
  logoAspect: number | null,
): DesignEncodeResult {
  const requestedEcc = effectiveEcc(design.ecc, logoAspect !== null);
  if (logoAspect === null) {
    return { qr: encodeQr(payload, requestedEcc), requestedEcc, enlargedForLogo: false };
  }

  const area = clampLogoArea(design.logoArea);
  const first = encodeQr(payload, requestedEcc, minVersionForLogo(area, logoAspect));
  if (!first.ok) return { qr: first, requestedEcc, enlargedForLogo: false };

  const areaOf = (result: EncodeResult): number =>
    result.ok ? (placeLogo(result.matrix.version, result.matrix.ecc, area, logoAspect)?.areaPercent ?? 0) : 0;

  let best: EncodeResult = first;
  const firstPlacement = placeLogo(first.matrix.version, first.matrix.ecc, area, logoAspect);
  let bestArea = firstPlacement?.areaPercent ?? 0;
  if (firstPlacement === null || firstPlacement.reduced) {
    for (let extra = 1; extra <= MAX_EXTRA_VERSIONS; extra++) {
      const version = first.matrix.version + extra;
      if (version > 40) break;
      const candidate = encodeQr(payload, requestedEcc, version);
      const candidateArea = areaOf(candidate);
      if (candidate.ok && candidateArea >= bestArea * MIN_GAIN && candidateArea > 0) {
        best = candidate;
        bestArea = candidateArea;
      }
    }
  }

  let enlargedForLogo = false;
  if (best.ok) {
    const plain = encodeQr(payload, requestedEcc);
    enlargedForLogo = plain.ok && best.matrix.version > plain.matrix.version;
  }
  return { qr: best, requestedEcc, enlargedForLogo };
}
