import type { ContentType, FieldError, FieldValues, Message } from './types.ts';
import { bool, byteLength, checkText, fieldError, hasControlChars, message, str } from './validate.ts';

/**
 * WLAN-Code im verbreiteten ZXing-Format:
 *   WIFI:T:<Typ>;S:<SSID>;P:<Passwort>;H:true;;
 * Sonderzeichen \ ; , : " werden mit Backslash maskiert.
 */
export type WifiSecurity = 'wpa2' | 'wpa2wpa3' | 'wpa3' | 'open';

const typeField: Readonly<Record<WifiSecurity, string>> = {
  wpa2: 'WPA',
  wpa2wpa3: 'WPA', // Geräte handeln im Mischbetrieb selbst aus; maximale Kompatibilität
  wpa3: 'SAE',
  open: 'nopass',
};

export function escapeWifi(value: string): string {
  return value.replace(/[\\;,:"]/g, (ch) => `\\${ch}`);
}

const isSecurity = (value: unknown): value is WifiSecurity =>
  value === 'wpa2' || value === 'wpa2wpa3' || value === 'wpa3' || value === 'open';

const MAX_SSID_BYTES = 32;
const MAX_WPA3_PASSWORD = 128;

const needsPassword = (values: FieldValues): boolean => values['security'] !== 'open';

export const wifiContent: ContentType = {
  id: 'wifi',
  labelKey: 'type.wifi',
  fields: [
    {
      name: 'ssid',
      labelKey: 'field.wifi.ssid',
      kind: 'text',
      required: true,
      maxLength: MAX_SSID_BYTES,
      autocomplete: 'off',
    },
    {
      name: 'security',
      labelKey: 'field.wifi.security',
      kind: 'select',
      options: [
        { value: 'wpa2', labelKey: 'option.wifi.wpa2' },
        { value: 'wpa2wpa3', labelKey: 'option.wifi.wpa2wpa3' },
        { value: 'wpa3', labelKey: 'option.wifi.wpa3' },
        { value: 'open', labelKey: 'option.wifi.open' },
      ],
    },
    {
      name: 'password',
      labelKey: 'field.wifi.password',
      kind: 'password',
      required: true,
      maxLength: MAX_WPA3_PASSWORD,
      autocomplete: 'off',
      visibleWhen: needsPassword,
    },
    { name: 'hidden', labelKey: 'field.wifi.hidden', kind: 'checkbox' },
  ],
  defaults: { ssid: '', security: 'wpa2', password: '', hidden: false },

  encode(values) {
    const errors: FieldError[] = [];
    const warnings: Message[] = [];

    // SSID und Passwort nicht trimmen: Leerzeichen sind dort gültige Zeichen.
    const ssid = str(values, 'ssid', false);
    const password = str(values, 'password', false);
    const security: WifiSecurity = isSecurity(values['security']) ? values['security'] : 'wpa2';

    if (ssid.length === 0) {
      errors.push(fieldError('ssid', 'error.required'));
    } else {
      if (byteLength(ssid) > MAX_SSID_BYTES) errors.push(fieldError('ssid', 'error.wifi.ssidLength'));
      if (hasControlChars(ssid)) errors.push(fieldError('ssid', 'error.controlChars'));
      if (ssid !== ssid.trim()) warnings.push(message('warning.wifi.ssidSpaces'));
    }

    if (security === 'open') {
      warnings.push(message('warning.wifi.open'));
    } else if (password.length === 0) {
      errors.push(fieldError('password', 'error.required'));
    } else if (security === 'wpa3') {
      checkText(errors, 'password', password, { required: true, maxLength: MAX_WPA3_PASSWORD });
      if ([...password].length < 8) errors.push(fieldError('password', 'error.wifi.passwordWpa3'));
      warnings.push(message('warning.wifi.wpa3'));
    } else {
      // WPA2-PSK: 8–63 druckbare ASCII-Zeichen oder genau 64 Hex-Zeichen (IEEE 802.11i).
      const passphrase = /^[\x20-\x7E]{8,63}$/.test(password);
      const psk = /^[0-9A-Fa-f]{64}$/.test(password);
      if (!passphrase && !psk) errors.push(fieldError('password', 'error.wifi.passwordWpa2'));
    }

    if (errors.length > 0) return { ok: false, errors };

    const hidden = bool(values, 'hidden');
    const build = (pw: string): string =>
      `WIFI:T:${typeField[security]};S:${escapeWifi(ssid)};` +
      (security === 'open' ? '' : `P:${pw};`) +
      (hidden ? 'H:true;' : '') +
      ';';

    return {
      ok: true,
      payload: build(escapeWifi(password)),
      display: build('••••••••'),
      warnings,
    };
  },
};
