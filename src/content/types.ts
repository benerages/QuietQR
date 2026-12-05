import type { MessageKey } from '../i18n/index.ts';

/** Meldung mit optionalen Parametern, wird erst in der Oberfläche übersetzt. */
export interface Message {
  readonly key: MessageKey;
  readonly params?: Readonly<Record<string, string | number>>;
}

/** Fehler zu einem bestimmten Feld (field) oder zum Inhalt allgemein (field = null). */
export interface FieldError extends Message {
  readonly field: string | null;
}

export type FieldValue = string | boolean;
export type FieldValues = Readonly<Record<string, FieldValue>>;

export type FieldKind = 'text' | 'textarea' | 'password' | 'select' | 'checkbox';

export interface SelectOption {
  readonly value: string;
  readonly labelKey: MessageKey;
}

export interface FieldSpec {
  readonly name: string;
  readonly labelKey: MessageKey;
  readonly kind: FieldKind;
  readonly required?: boolean;
  /** Harte Obergrenze für die Eingabe (Zeichen); die eigentliche Prüfung erfolgt im Encoder. */
  readonly maxLength?: number;
  readonly options?: readonly SelectOption[];
  readonly helpKey?: MessageKey;
  readonly autocomplete?: string;
  readonly inputMode?: 'text' | 'url' | 'email' | 'tel' | 'decimal';
  /** Feld nur anzeigen, wenn die Bedingung erfüllt ist (z. B. Passwort nicht bei offenem WLAN). */
  readonly visibleWhen?: (values: FieldValues) => boolean;
}

export type ContentResult =
  | {
      readonly ok: true;
      /** Exakt der Text, der in den QR-Code kodiert wird. */
      readonly payload: string;
      /** Anzeigeversion für die Oberfläche (z. B. mit maskiertem Passwort). */
      readonly display: string;
      readonly warnings: readonly Message[];
    }
  | { readonly ok: false; readonly errors: readonly FieldError[] };

export interface ContentType {
  readonly id: ContentTypeId;
  readonly labelKey: MessageKey;
  readonly fields: readonly FieldSpec[];
  readonly defaults: FieldValues;
  encode(values: FieldValues): ContentResult;
}

export const contentTypeIds = ['url', 'text', 'wifi', 'vcard', 'email', 'sms', 'tel', 'geo'] as const;
export type ContentTypeId = (typeof contentTypeIds)[number];
