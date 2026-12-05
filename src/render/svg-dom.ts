import { isPngDataUrl, LOGO_PLATE_COLOR, n, type SvgLogo, type SvgModel } from './svg-model.ts';

const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * Erzeugt das SVG-Element ausschliesslich über DOM-APIs (createElementNS,
 * setAttribute, textContent) – kein Markup-String, kein innerHTML.
 */
export function createSvgElement(model: SvgModel, title: string): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('xmlns', SVG_NS);
  svg.setAttribute('viewBox', `0 0 ${model.size} ${model.size}`);
  svg.setAttribute('role', 'img');
  if (model.crisp) svg.setAttribute('shape-rendering', 'crispEdges');

  const titleElement = document.createElementNS(SVG_NS, 'title');
  titleElement.textContent = title;
  svg.append(titleElement);

  const background = document.createElementNS(SVG_NS, 'rect');
  background.setAttribute('width', String(model.size));
  background.setAttribute('height', String(model.size));
  background.setAttribute('fill', model.background);
  svg.append(background);

  if (model.modulesPath !== '') {
    const modules = document.createElementNS(SVG_NS, 'path');
    modules.setAttribute('d', model.modulesPath);
    modules.setAttribute('fill', model.foreground);
    svg.append(modules);
  }

  const finders = document.createElementNS(SVG_NS, 'path');
  finders.setAttribute('d', model.findersPath);
  finders.setAttribute('fill', model.foreground);
  finders.setAttribute('fill-rule', 'evenodd');
  svg.append(finders);

  if (model.logo !== null) svg.append(...createLogoElements(model.logo));

  return svg;
}

function createLogoElements(logo: SvgLogo): SVGElement[] {
  const elements: SVGElement[] = [];
  if (logo.plate !== null) {
    const plate = document.createElementNS(SVG_NS, 'rect');
    plate.setAttribute('x', n(logo.plate.x));
    plate.setAttribute('y', n(logo.plate.y));
    plate.setAttribute('width', n(logo.plate.width));
    plate.setAttribute('height', n(logo.plate.height));
    if (logo.plate.radius > 0) {
      plate.setAttribute('rx', n(logo.plate.radius));
      plate.setAttribute('shape-rendering', 'geometricPrecision');
    }
    plate.setAttribute('fill', LOGO_PLATE_COLOR);
    elements.push(plate);
  }

  // Nur eine selbst erzeugte PNG-Data-URL; nie Fremd-SVG oder externe Verweise.
  if (!isPngDataUrl(logo.image.href)) throw new Error('Ungültiges Logo.');
  const image = document.createElementNS(SVG_NS, 'image');
  image.setAttribute('x', n(logo.image.x));
  image.setAttribute('y', n(logo.image.y));
  image.setAttribute('width', n(logo.image.width));
  image.setAttribute('height', n(logo.image.height));
  image.setAttribute('preserveAspectRatio', 'xMidYMid meet');
  image.setAttribute('href', logo.image.href);
  elements.push(image);
  return elements;
}
