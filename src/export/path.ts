/**
 * Wandelt die von svg-model.ts erzeugten Pfade in absolute Segmente um
 * (moveTo, lineTo, curveTo, close). Grundlage für den PDF-Export, denn PDF
 * kennt keine Bögen: Kreisbögen werden in kubische Bézierkurven zerlegt.
 *
 * Unterstützt genau die Befehle, die das Modell erzeugt (M, L, H, V, A, Z;
 * absolut und relativ). Alles andere wird mit einem Fehler abgelehnt.
 */

export type Segment =
  | { readonly op: 'M'; readonly x: number; readonly y: number }
  | { readonly op: 'L'; readonly x: number; readonly y: number }
  | {
      readonly op: 'C';
      readonly x1: number;
      readonly y1: number;
      readonly x2: number;
      readonly y2: number;
      readonly x: number;
      readonly y: number;
    }
  | { readonly op: 'Z' };

const tokenPattern = /[MmLlHhVvAaZz]|[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g;

function tokenize(d: string): string[] {
  const rest = d.replace(tokenPattern, '').replace(/[\s,]+/g, '');
  if (rest !== '') throw new Error('Pfad enthält unbekannte Zeichen.');
  return d.match(tokenPattern) ?? [];
}

/**
 * Kreis-/Ellipsenbogen nach SVG 1.1, Anhang F.6.5 (Endpunkt- → Mittelpunkt-
 * Parametrisierung), zerlegt in Teilbögen von höchstens 90°.
 */
export function arcToCubics(
  x0: number,
  y0: number,
  rxIn: number,
  ryIn: number,
  rotationDeg: number,
  largeArc: boolean,
  sweep: boolean,
  x: number,
  y: number,
): Segment[] {
  if (x0 === x && y0 === y) return [];
  let rx = Math.abs(rxIn);
  let ry = Math.abs(ryIn);
  if (rx === 0 || ry === 0) return [{ op: 'L', x, y }];

  const phi = (rotationDeg * Math.PI) / 180;
  const cos = Math.cos(phi);
  const sin = Math.sin(phi);
  const dx = (x0 - x) / 2;
  const dy = (y0 - y) / 2;
  const x1p = cos * dx + sin * dy;
  const y1p = -sin * dx + cos * dy;

  // Radien vergrössern, falls sie zu klein sind (F.6.6).
  const lambda = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (lambda > 1) {
    const s = Math.sqrt(lambda);
    rx *= s;
    ry *= s;
  }

  const num = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p;
  const den = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
  const factor = (largeArc === sweep ? -1 : 1) * Math.sqrt(Math.max(0, num / den));
  const cxp = (factor * rx * y1p) / ry;
  const cyp = (-factor * ry * x1p) / rx;
  const cx = cos * cxp - sin * cyp + (x0 + x) / 2;
  const cy = sin * cxp + cos * cyp + (y0 + y) / 2;

  const angle = (ux: number, uy: number, vx: number, vy: number): number => {
    const a = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
    return a;
  };
  const theta1 = angle(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
  let delta = angle((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
  if (!sweep && delta > 0) delta -= 2 * Math.PI;
  else if (sweep && delta < 0) delta += 2 * Math.PI;

  const parts = Math.max(1, Math.ceil(Math.abs(delta) / (Math.PI / 2) - 1e-9));
  const step = delta / parts;
  const k = (4 / 3) * Math.tan(step / 4);
  const point = (t: number): [number, number] => {
    const px = rx * Math.cos(t);
    const py = ry * Math.sin(t);
    return [cos * px - sin * py + cx, sin * px + cos * py + cy];
  };
  const tangent = (t: number): [number, number] => {
    const px = -rx * Math.sin(t);
    const py = ry * Math.cos(t);
    return [cos * px - sin * py, sin * px + cos * py];
  };

  const result: Segment[] = [];
  for (let i = 0; i < parts; i++) {
    const t1 = theta1 + i * step;
    const t2 = t1 + step;
    const [ax, ay] = point(t1);
    const [bx, by] = i === parts - 1 ? [x, y] : point(t2);
    const [dax, day] = tangent(t1);
    const [dbx, dby] = tangent(t2);
    result.push({ op: 'C', x1: ax + k * dax, y1: ay + k * day, x2: bx - k * dbx, y2: by - k * dby, x: bx, y: by });
  }
  return result;
}

export function parsePath(d: string): Segment[] {
  const tokens = tokenize(d);
  const segments: Segment[] = [];
  let i = 0;
  let cmd = '';
  let x = 0;
  let y = 0;
  let startX = 0;
  let startY = 0;

  const num = (): number => {
    const token = tokens[i++];
    const value = token === undefined ? Number.NaN : Number(token);
    if (!Number.isFinite(value)) throw new Error('Pfad: Zahl erwartet.');
    return value;
  };
  const flag = (): boolean => {
    const value = num();
    if (value !== 0 && value !== 1) throw new Error('Pfad: Flag erwartet.');
    return value === 1;
  };

  while (i < tokens.length) {
    const token = tokens[i] ?? '';
    if (/^[A-Za-z]$/.test(token)) {
      cmd = token;
      i++;
    } else if (cmd === '' || cmd === 'Z' || cmd === 'z') {
      throw new Error('Pfad: Befehl erwartet.');
    }
    const rel = cmd === cmd.toLowerCase();
    switch (cmd.toUpperCase()) {
      case 'M': {
        x = num() + (rel ? x : 0);
        y = num() + (rel ? y : 0);
        startX = x;
        startY = y;
        segments.push({ op: 'M', x, y });
        cmd = rel ? 'l' : 'L'; // weitere Koordinatenpaare sind lineTo
        break;
      }
      case 'L':
        x = num() + (rel ? x : 0);
        y = num() + (rel ? y : 0);
        segments.push({ op: 'L', x, y });
        break;
      case 'H':
        x = num() + (rel ? x : 0);
        segments.push({ op: 'L', x, y });
        break;
      case 'V':
        y = num() + (rel ? y : 0);
        segments.push({ op: 'L', x, y });
        break;
      case 'A': {
        const rx = num();
        const ry = num();
        const rotation = num();
        const large = flag();
        const sweep = flag();
        const ex = num() + (rel ? x : 0);
        const ey = num() + (rel ? y : 0);
        segments.push(...arcToCubics(x, y, rx, ry, rotation, large, sweep, ex, ey));
        x = ex;
        y = ey;
        break;
      }
      case 'Z':
        segments.push({ op: 'Z' });
        x = startX;
        y = startY;
        break;
      default:
        throw new Error('Pfad: nicht unterstützter Befehl.');
    }
  }
  return segments;
}
