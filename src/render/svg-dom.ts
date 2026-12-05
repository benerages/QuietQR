import type { SvgModel } from './svg-model.ts';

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

  return svg;
}
