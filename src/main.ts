import './styles.css';
import { contentTypes } from './content/index.ts';
import { defaultLocale, getLocale, setLocale, t } from './i18n/index.ts';
import { encodeForDesign } from './render/encode-design.ts';
import { buildSvgModel } from './render/svg-model.ts';
import { ContentForm } from './ui/content-form.ts';
import { DesignForm } from './ui/design-form.ts';
import { ExportPanel } from './ui/export-panel.ts';
import { replaceChildren } from './ui/dom.ts';
import { LogoForm } from './ui/logo-form.ts';
import { Preview } from './ui/preview.ts';
import { buildShell } from './ui/shell.ts';
import { Store, type AppState } from './ui/state.ts';

/** true, solange alle Felder des aktuellen Typs noch ihre Standardwerte haben. */
function isPristine(state: Readonly<AppState>): boolean {
  const defaults = contentTypes[state.typeId].defaults;
  const values = state.values[state.typeId];
  return Object.keys(defaults).every((key) => values[key] === defaults[key]);
}

function start(): void {
  setLocale(defaultLocale);
  document.documentElement.lang = getLocale();
  document.title = t('app.title');

  const root = document.getElementById('app');
  if (!root) throw new Error('Wurzelelement #app fehlt.');

  const store = new Store();
  const contentForm = new ContentForm(store);
  const designForm = new DesignForm(store);
  const logoForm = new LogoForm(store);
  const preview = new Preview();
  const exportPanel = new ExportPanel();

  const render = (state: Readonly<AppState>): void => {
    const content = contentTypes[state.typeId].encode(state.values[state.typeId]);
    const { logo, design } = state;
    const logoAspect = logo === null ? null : logo.width / logo.height;
    const encoded = content.ok ? encodeForDesign(content.payload, design, logoAspect) : null;
    const qr = encoded?.qr ?? null;
    const model = qr?.ok === true ? buildSvgModel(qr.matrix, design, logo) : null;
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
    exportPanel.update({
      model,
      payload: content.ok ? content.payload : '',
      design,
      logo,
      typeId: state.typeId,
      title: t('preview.svgTitle'),
    });
  };

  replaceChildren(root, [
    buildShell({
      content: contentForm.element,
      design: designForm.element,
      logo: logoForm.element,
      preview: preview.element,
      export: exportPanel.element,
    }),
  ]);
  store.subscribe(render);
  render(store.current);
}

start();
