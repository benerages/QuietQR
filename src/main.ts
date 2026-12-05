import './styles.css';
import { contentTypes } from './content/index.ts';
import { defaultLocale, getLocale, setLocale, t } from './i18n/index.ts';
import { encodeQr } from './qr/encode.ts';
import { ContentForm } from './ui/content-form.ts';
import { DesignForm } from './ui/design-form.ts';
import { replaceChildren } from './ui/dom.ts';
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
  const preview = new Preview();

  const render = (state: Readonly<AppState>): void => {
    const content = contentTypes[state.typeId].encode(state.values[state.typeId]);
    const qr = content.ok ? encodeQr(content.payload, state.design.ecc) : null;
    contentForm.update(state, content);
    designForm.update(state.design);
    preview.update({ content, qr, design: state.design, pristine: isPristine(state) });
  };

  replaceChildren(root, [
    buildShell({ content: contentForm.element, design: designForm.element, preview: preview.element }),
  ]);
  store.subscribe(render);
  render(store.current);
}

start();
