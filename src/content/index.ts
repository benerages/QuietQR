import { emailContent } from './email.ts';
import { geoContent } from './geo.ts';
import { smsContent } from './sms.ts';
import { telContent } from './tel.ts';
import { textContent } from './text.ts';
import type { ContentType, ContentTypeId } from './types.ts';
import { urlContent } from './url.ts';
import { vcardContent } from './vcard.ts';
import { wifiContent } from './wifi.ts';

export const contentTypes: Readonly<Record<ContentTypeId, ContentType>> = {
  url: urlContent,
  text: textContent,
  wifi: wifiContent,
  vcard: vcardContent,
  email: emailContent,
  sms: smsContent,
  tel: telContent,
  geo: geoContent,
};

export * from './types.ts';
