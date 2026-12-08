/**
 * Kleine, sichere DOM-Helfer.
 *
 * Regeln (projektweit verbindlich):
 * - Text wird nur über `textContent` gesetzt, nie über `innerHTML`.
 * - Event-Handler-Attribute (`on…`), `style` und `srcdoc` sind verboten;
 *   Ereignisse werden mit `addEventListener` gebunden, Gestaltung über CSS-Klassen.
 * - Zusätzlich erzwingt die CSP Trusted Types (`require-trusted-types-for 'script'`),
 *   sodass versehentliche HTML-Senken im Browser fehlschlagen.
 */

export type AttrValue = string | boolean | undefined;

export interface ElementOptions {
  readonly text?: string;
  readonly className?: string;
  readonly attrs?: Readonly<Record<string, AttrValue>>;
}

const forbiddenAttribute = /^(on|style$|srcdoc$)/i;

export function setAttributes(element: Element, attrs: Readonly<Record<string, AttrValue>>): void {
  for (const [name, value] of Object.entries(attrs)) {
    if (forbiddenAttribute.test(name)) {
      throw new Error(`Attribut «${name}» ist aus Sicherheitsgründen nicht erlaubt.`);
    }
    if (value === undefined || value === false) {
      element.removeAttribute(name);
    } else if (value === true) {
      element.setAttribute(name, '');
    } else {
      element.setAttribute(name, value);
    }
  }
}

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  options: ElementOptions = {},
  children: readonly Node[] = [],
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (options.className !== undefined) element.className = options.className;
  if (options.text !== undefined) element.textContent = options.text;
  if (options.attrs !== undefined) setAttributes(element, options.attrs);
  for (const child of children) element.append(child);
  return element;
}

/** Ersetzt den gesamten Inhalt eines Containers durch die übergebenen Knoten. */
export function replaceChildren(container: Element, children: readonly Node[]): void {
  container.replaceChildren(...children);
}

/** Synchronisiert den aktiven Zustand eines Umschaltknopfs (CSS-Klasse und aria-pressed). */
export function setPressed(button: HTMLButtonElement, active: boolean): void {
  button.classList.toggle('active', active);
  button.setAttribute('aria-pressed', String(active));
}
