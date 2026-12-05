import { type Locale, localeIds, localeLabels, type MessageKey, t } from '../i18n/index.ts';
import { el } from './dom.ts';
import type { ThemeMode } from './state.ts';

export interface ShellParts {
  readonly locale: Locale;
  readonly theme: ThemeMode;
  readonly onLocaleChange: (locale: Locale) => void;
  readonly onThemeChange: (theme: ThemeMode) => void;
  readonly content: HTMLElement;
  readonly design: HTMLElement;
  readonly logo: HTMLElement;
  readonly preview: HTMLElement;
  readonly export: HTMLElement;
}

export interface ShellHandle {
  readonly element: HTMLElement;
  updateTheme(theme: ThemeMode): void;
}

const themes: readonly ThemeMode[] = ['light', 'dark'];
const SVG_NS = 'http://www.w3.org/2000/svg';
const GITHUB_URL = 'https://github.com/benerages/QuietQR';
const BMC_URL = 'https://buymeacoffee.com/benerages';

function svgPathIcon(viewBox: string, size: number, pathData: string): SVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', viewBox);
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('fill', 'currentColor');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', pathData);
  svg.append(path);
  return svg;
}

function githubIcon(): SVGElement {
  return svgPathIcon(
    '0 0 16 16',
    18,
    'M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z',
  );
}

function coffeeIcon(): SVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '16');
  svg.setAttribute('height', '16');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  for (const d of [
    'M5 8h11l-1.2 11a2 2 0 0 1-2 1.8H8.2a2 2 0 0 1-2-1.8L5 8z',
    'M16 10h2a2.5 2.5 0 0 1 0 5h-2.5',
    'M4 8h13',
    'M8.5 4.5c0-1 .8-1.5.8-2.5',
    'M12.5 4.5c0-1 .8-1.5.8-2.5',
  ]) {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}

/** Grundlayout im Bento-Stil (mit Logo, Sprach- und Hell/Dunkel-Umschalter). */
export function buildShell(parts: ShellParts): ShellHandle {
  const skipLink = el('a', {
    className: 'skip-link',
    text: t('app.skipToContent'),
    attrs: { href: '#main' },
  });

  const langSwitcher = el(
    'div',
    { className: 'pill-toggle', attrs: { role: 'group', 'aria-label': t('app.language') } },
    localeIds.map((locale) => {
      const active = locale === parts.locale;
      const btn = el('button', {
        className: active ? 'pill-toggle-btn active' : 'pill-toggle-btn',
        text: locale.toUpperCase(),
        attrs: {
          type: 'button',
          id: `lang-${locale}`,
          lang: locale,
          'aria-label': localeLabels[locale],
          'aria-pressed': String(active),
        },
      });
      btn.addEventListener('click', () => parts.onLocaleChange(locale));
      return btn;
    }),
  );

  const themeButtons = new Map<ThemeMode, HTMLButtonElement>();
  const themeSwitcher = el(
    'div',
    { className: 'pill-toggle', attrs: { role: 'group', 'aria-label': t('app.theme') } },
    themes.map((mode) => {
      const active = mode === parts.theme;
      const btn = el('button', {
        className: active ? 'pill-toggle-btn active' : 'pill-toggle-btn',
        text: t(`theme.${mode}`),
        attrs: {
          type: 'button',
          id: `theme-${mode}`,
          'aria-pressed': String(active),
        },
      });
      btn.addEventListener('click', () => parts.onThemeChange(mode));
      themeButtons.set(mode, btn);
      return btn;
    }),
  );

  const logoImg = el('img', {
    className: 'brand-logo',
    attrs: {
      src: '/favicon.svg',
      alt: '',
      width: '32',
      height: '32',
      'aria-hidden': 'true',
    },
  });

  const header = el('header', { className: 'app-header' }, [
    el('div', { className: 'header-brand' }, [
      logoImg,
      el('div', { className: 'brand-text' }, [
        el('h1', { text: t('app.title') }),
        el('p', { className: 'tagline', text: t('app.tagline') }),
      ]),
    ]),
    el('div', { className: 'header-actions' }, [langSwitcher, themeSwitcher]),
  ]);

  const main = el('main', { className: 'app-main', attrs: { id: 'main', tabindex: '-1' } }, [
    el('div', { className: 'column column-input' }, [
      section('content', 'section.content.heading', parts.content),
      section('design', 'section.design.heading', parts.design),
      section('logo', 'section.logo.heading', parts.logo),
    ]),
    el('div', { className: 'column column-output' }, [
      el('div', { className: 'output-sticky' }, [
        section('preview', 'section.preview.heading', parts.preview),
        section('export', 'section.export.heading', parts.export),
      ]),
    ]),
  ]);

  const footerMeta = el('div', { className: 'footer-meta' }, [
    el('span', { className: 'footer-version', text: t('app.version', { version: __APP_VERSION__ }) }),
    el(
      'a',
      {
        className: 'footer-icon-link',
        attrs: {
          href: GITHUB_URL,
          target: '_blank',
          rel: 'noopener noreferrer',
          'aria-label': 'GitHub',
          title: 'GitHub',
        },
      },
      [githubIcon()],
    ),
    el(
      'a',
      {
        className: 'bmc-button',
        attrs: {
          href: BMC_URL,
          target: '_blank',
          rel: 'noopener noreferrer',
        },
      },
      [coffeeIcon(), el('span', { text: 'Buy me a coffee' })],
    ),
  ]);

  const footer = el('footer', { className: 'app-footer' }, [el('p', { text: t('app.privacy') }), footerMeta]);

  const element = el('div', { className: 'app' }, [skipLink, header, main, footer]);

  return {
    element,
    updateTheme(theme: ThemeMode): void {
      for (const [mode, btn] of themeButtons) {
        const active = mode === theme;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-pressed', String(active));
      }
    },
  };
}

function section(id: string, headingKey: MessageKey, body: HTMLElement): HTMLElement {
  const headingId = `${id}-heading`;
  return el('section', { className: 'panel', attrs: { id, 'aria-labelledby': headingId } }, [
    el('h2', { text: t(headingKey), attrs: { id: headingId } }),
    body,
  ]);
}
