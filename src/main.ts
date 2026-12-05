import './styles.css';
import { contentTypes } from './content/index.ts';
import { clearLogoBitmapCache } from './export/raster.ts';
import { type Locale, setLocale, t } from './i18n/index.ts';
import type { Design } from './render/design.ts';
import { type DesignEncodeResult, encodeForDesign } from './render/encode-design.ts';
import { buildSvgModel, type LogoImage, type SvgModel } from './render/svg-model.ts';
import { ContentForm } from './ui/content-form.ts';
import { DesignForm } from './ui/design-form.ts';
import { replaceChildren } from './ui/dom.ts';
import { ExportPanel } from './ui/export-panel.ts';
import { LogoForm } from './ui/logo-form.ts';
import { Preview } from './ui/preview.ts';
import { buildShell, type ShellHandle } from './ui/shell.ts';
import { type AppState, Store } from './ui/state.ts';

/** true, solange alle Felder des aktuellen Typs noch ihre Standardwerte haben. */
function isPristine(state: Readonly<AppState>): boolean {
  const defaults = contentTypes[state.typeId].defaults;
  const values = state.values[state.typeId];
  return Object.keys(defaults).every((key) => values[key] === defaults[key]);
}

function start(): void {
  const root = document.getElementById('app');
  if (!root) throw new Error('Wurzelelement #app fehlt.');

  const store = new Store();

  let mountedLocale: Locale | null = null;
  let shell!: ShellHandle;
  let contentForm!: ContentForm;
  let designForm!: DesignForm;
  let logoForm!: LogoForm;
  let preview!: Preview;
  let exportPanel: ExportPanel | null = null;

  const mount = (locale: Locale, restoreFocus: boolean): void => {
    const previousOptions = exportPanel?.selectedOptions;
    exportPanel?.dispose();

    setLocale(locale);
    document.documentElement.lang = locale;
    document.title = t('app.title');

    contentForm = new ContentForm(store);
    designForm = new DesignForm(store);
    logoForm = new LogoForm(store);
    preview = new Preview();
    exportPanel = new ExportPanel(previousOptions);
    mountedLocale = locale;

    shell = buildShell({
      locale,
      theme: store.current.theme,
      onLocaleChange: (next) => store.setLocale(next),
      onThemeChange: (next) => store.setTheme(next),
      content: contentForm.element,
      design: designForm.element,
      logo: logoForm.element,
      preview: preview.element,
      export: exportPanel.element,
    });
    replaceChildren(root, [shell.element]);

    if (restoreFocus) document.getElementById(`lang-${locale}`)?.focus();
  };

  // Kodierung und SVG-Modell nur neu berechnen, wenn sich Inhalt, Gestaltung oder Logo ändern
  // (nicht bei reinen Fokus-/touch-Ereignissen – sonst würde der Export-Button beim Klick kurz gesperrt).
  let cached: {
    readonly payload: string;
    readonly design: Readonly<Design>;
    readonly logo: LogoImage | null;
    readonly encoded: DesignEncodeResult;
    readonly model: SvgModel | null;
  } | null = null;

  const render = (state: Readonly<AppState>): void => {
    document.documentElement.dataset['theme'] = state.theme;
    if (mountedLocale !== state.locale) mount(state.locale, mountedLocale !== null);
    shell.updateTheme(state.theme);

    const content = contentTypes[state.typeId].encode(state.values[state.typeId]);
    const { logo, design } = state;
    if (logo === null) clearLogoBitmapCache();
    let encoded: DesignEncodeResult | null = null;
    let model: SvgModel | null = null;
    if (content.ok) {
      if (cached === null || cached.payload !== content.payload || cached.design !== design || cached.logo !== logo) {
        const logoAspect = logo === null ? null : logo.width / logo.height;
        const nextEncoded = encodeForDesign(content.payload, design, logoAspect);
        const nextModel = nextEncoded.qr.ok ? buildSvgModel(nextEncoded.qr.matrix, design, logo) : null;
        cached = { payload: content.payload, design, logo, encoded: nextEncoded, model: nextModel };
      }
      encoded = cached.encoded;
      model = cached.model;
    } else {
      cached = null;
    }
    const qr = encoded?.qr ?? null;
    contentForm.update(state, content);
    designForm.update(design, logo !== null);
    logoForm.update(design, logo);
    preview.update({
      content,
      qr,
      model,
      logo,
      requestedEcc: encoded?.requestedEcc ?? design.ecc,
      enlargedForLogo: encoded?.enlargedForLogo ?? false,
      pristine: isPristine(state),
    });
    exportPanel?.update({
      model,
      payload: content.ok ? content.payload : '',
      design,
      logo,
      typeId: state.typeId,
      title: t('preview.svgTitle'),
    });
  };

  store.subscribe(render);
  render(store.current);
}

start();
