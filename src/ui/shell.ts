import { t, type MessageKey } from '../i18n/index.ts';
import { el } from './dom.ts';

export interface ShellParts {
  readonly content: HTMLElement;
  readonly design: HTMLElement;
  readonly logo: HTMLElement;
  readonly preview: HTMLElement;
}

/** Grundlayout. Der Export-Bereich folgt in Phase 4. */
export function buildShell(parts: ShellParts): HTMLElement {
  const skipLink = el('a', {
    className: 'skip-link',
    text: t('app.skipToContent'),
    attrs: { href: '#main' },
  });

  const header = el('header', { className: 'app-header' }, [
    el('h1', { text: t('app.title') }),
    el('p', { className: 'tagline', text: t('app.tagline') }),
  ]);

  const main = el('main', { className: 'app-main', attrs: { id: 'main', tabindex: '-1' } }, [
    el('div', { className: 'column column-input' }, [
      section('content', 'section.content.heading', parts.content),
      section('design', 'section.design.heading', parts.design),
      section('logo', 'section.logo.heading', parts.logo),
    ]),
    el('div', { className: 'column column-output' }, [
      section('preview', 'section.preview.heading', parts.preview),
      section('export', 'section.export.heading', el('p', { className: 'muted', text: t('status.underConstruction') })),
    ]),
  ]);

  const footer = el('footer', { className: 'app-footer' }, [el('p', { text: t('app.privacy') })]);

  return el('div', { className: 'app' }, [skipLink, header, main, footer]);
}

function section(id: string, headingKey: MessageKey, body: HTMLElement): HTMLElement {
  const headingId = `${id}-heading`;
  return el('section', { className: 'panel', attrs: { id, 'aria-labelledby': headingId } }, [
    el('h2', { text: t(headingKey), attrs: { id: headingId } }),
    body,
  ]);
}
