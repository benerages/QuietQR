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

  const footer = el('footer', { className: 'app-footer' }, [el('p', { text: t('app.privacy') })]);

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
