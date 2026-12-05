import type { MessageKey } from '../i18n/index.ts';
import { checkContrast } from '../render/color.ts';
import type { Design } from '../render/design.ts';

/** Verbesserungsvorschläge nach fehlgeschlagenem Rücklesetest, passend zur Gestaltung. */
export function suggestions(design: Readonly<Design>, hasLogo: boolean): MessageKey[] {
  const keys: MessageKey[] = [];
  const contrast = checkContrast(design.foreground, design.background);
  if (contrast.level !== 'ok' || contrast.inverted) keys.push('suggest.contrast');
  if (hasLogo) keys.push('suggest.logo');
  else if (design.ecc !== 'H') keys.push('suggest.ecc');
  if (design.moduleShape !== 'square' || design.finderShape !== 'square') keys.push('suggest.shape');
  keys.push('suggest.content');
  return keys;
}
