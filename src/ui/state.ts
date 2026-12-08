import { type ContentTypeId, contentTypeIds, contentTypes, type FieldValue } from '../content/index.ts';
import { defaultLocale, type Locale } from '../i18n/index.ts';
import { type Design, defaultDesign } from '../render/design.ts';
import type { LogoImage } from '../render/svg-model.ts';

export type ThemeMode = 'light' | 'dark';

function detectTheme(): ThemeMode {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

/** Interner veränderbarer Zustand; nach aussen nur schreibgeschützt sichtbar. */
interface MutableAppState {
  locale: Locale;
  theme: ThemeMode;
  typeId: ContentTypeId;
  values: Record<ContentTypeId, Record<string, FieldValue>>;
  touched: Record<ContentTypeId, Set<string>>;
  design: Design;
  logo: LogoImage | null;
}

/**
 * Anwendungszustand – nur im Arbeitsspeicher. Es wird nichts in
 * localStorage, Cookies, URL oder sonstwo abgelegt.
 */
export interface AppState {
  readonly locale: Locale;
  readonly theme: ThemeMode;
  readonly typeId: ContentTypeId;
  readonly values: Readonly<Record<ContentTypeId, Readonly<Record<string, FieldValue>>>>;
  /** Felder, mit denen schon interagiert wurde (erst dann Fehler anzeigen). */
  readonly touched: Readonly<Record<ContentTypeId, ReadonlySet<string>>>;
  readonly design: Readonly<Design>;
  /** Normalisiertes Logo (neu gerendertes PNG) oder null. */
  readonly logo: LogoImage | null;
}

function initialValues(): Record<ContentTypeId, Record<string, FieldValue>> {
  const result = {} as Record<ContentTypeId, Record<string, FieldValue>>;
  for (const id of contentTypeIds) result[id] = { ...contentTypes[id].defaults };
  return result;
}

function initialTouched(): Record<ContentTypeId, Set<string>> {
  const result = {} as Record<ContentTypeId, Set<string>>;
  for (const id of contentTypeIds) result[id] = new Set<string>();
  return result;
}

type Listener = (state: AppState) => void;

export class Store {
  private readonly state: MutableAppState = {
    locale: defaultLocale,
    theme: detectTheme(),
    typeId: 'url',
    values: initialValues(),
    touched: initialTouched(),
    design: defaultDesign,
    logo: null,
  };

  private readonly listeners = new Set<Listener>();

  get current(): AppState {
    return this.state;
  }

  subscribe(listener: Listener): void {
    this.listeners.add(listener);
  }

  setLocale(locale: Locale): void {
    if (this.state.locale === locale) return;
    this.state.locale = locale;
    this.emit();
  }

  setTheme(theme: ThemeMode): void {
    if (this.state.theme === theme) return;
    this.state.theme = theme;
    this.emit();
  }

  setType(typeId: ContentTypeId): void {
    this.state.typeId = typeId;
    this.emit();
  }

  /**
   * Feldänderungen tragen den Typ ihres Formulars mit. Ein Ereignis, das erst nach einem
   * Typwechsel eintrifft (z. B. «blur» beim Entfernen eines fokussierten Felds), darf nicht
   * das gleichnamige Feld des neuen Typs markieren (SMS und Telefon teilen «number»).
   */
  setValue(typeId: ContentTypeId, name: string, value: FieldValue): void {
    this.state.values[typeId][name] = value;
    this.state.touched[typeId].add(name);
    this.emit();
  }

  touch(typeId: ContentTypeId, name: string): void {
    const touched = this.state.touched[typeId];
    if (touched.has(name)) return;
    touched.add(name);
    this.emit();
  }

  setDesign(patch: Partial<Design>): void {
    this.state.design = { ...this.state.design, ...patch };
    this.emit();
  }

  setLogo(logo: LogoImage | null): void {
    this.state.logo = logo;
    this.emit();
  }

  private emit(): void {
    for (const listener of this.listeners) listener(this.state);
  }
}
