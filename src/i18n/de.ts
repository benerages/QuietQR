/**
 * Deutsche Texte (Schweizer Schreibweise, «ss» statt «ß»).
 * Diese Datei ist die Referenz: Jede weitere Sprache muss exakt
 * dieselben Schlüssel liefern (wird per Typ und Test erzwungen).
 * Platzhalter: {name} – werden beim Anzeigen ersetzt (nur als Text, nie als HTML).
 */
export const de = {
  'app.title': 'QuietQR',
  'app.tagline': 'QR-Codes erstellen – sicher, lokal und ohne Tracking.',
  'app.skipToContent': 'Zum Inhalt springen',
  'app.privacy':
    'Alle Eingaben und Bilder werden ausschliesslich in deinem Browser verarbeitet. Es werden keine Daten an den Server übertragen oder gespeichert.',

  'section.content.heading': 'Inhalt',
  'section.design.heading': 'Gestaltung',
  'section.preview.heading': 'Vorschau',
  'section.export.heading': 'Export',

  'status.underConstruction': 'Dieser Bereich wird in einer der nächsten Ausbaustufen ergänzt.',

  // Inhaltstypen
  'content.type': 'Inhaltstyp',
  'type.url': 'Webadresse (URL)',
  'type.text': 'Freitext',
  'type.wifi': 'WLAN',
  'type.vcard': 'Kontakt (vCard)',
  'type.email': 'E-Mail',
  'type.sms': 'SMS',
  'type.tel': 'Telefon',
  'type.geo': 'Standort (Geo)',

  // Felder
  'field.optional': '(optional)',
  'field.url': 'Webadresse',
  'field.text': 'Text',
  'field.wifi.ssid': 'Netzwerkname (SSID)',
  'field.wifi.security': 'Verschlüsselung',
  'field.wifi.password': 'Passwort',
  'field.wifi.hidden': 'Verstecktes Netzwerk (SSID wird nicht ausgestrahlt)',
  'option.wifi.wpa2': 'WPA2-Personal',
  'option.wifi.wpa2wpa3': 'WPA2/WPA3 (Mischbetrieb)',
  'option.wifi.wpa3': 'Nur WPA3-Personal',
  'option.wifi.open': 'Offen (ohne Passwort)',
  'field.vcard.firstName': 'Vorname',
  'field.vcard.lastName': 'Nachname',
  'field.vcard.org': 'Organisation',
  'field.vcard.title': 'Funktion',
  'field.vcard.mobile': 'Mobiltelefon',
  'field.vcard.phone': 'Telefon geschäftlich',
  'field.vcard.email': 'E-Mail',
  'field.vcard.website': 'Website',
  'field.vcard.street': 'Strasse und Nummer',
  'field.vcard.postalCode': 'PLZ',
  'field.vcard.city': 'Ort',
  'field.vcard.country': 'Land',
  'field.email.to': 'Empfänger',
  'field.email.subject': 'Betreff',
  'field.email.body': 'Nachricht',
  'field.sms.number': 'Telefonnummer',
  'field.sms.message': 'Nachricht',
  'field.tel.number': 'Telefonnummer',
  'field.geo.lat': 'Breitengrad',
  'field.geo.lon': 'Längengrad',
  'password.show': 'Anzeigen',
  'password.hide': 'Verbergen',

  // Hilfetexte
  'help.url': 'Ohne «https://» wird es automatisch ergänzt. Erlaubt sind nur http und https.',
  'help.text': 'Wird so übernommen, wie du ihn eingibst.',
  'help.phone': 'Am besten international, z. B. +41 79 123 45 67.',
  'help.geo': 'Dezimalgrad (WGS 84), z. B. 47.4769 und 9.4914.',
  'help.quietZone': 'Freier Rand um den Code. Nach Spezifikation mindestens 4 Module.',

  // Fehler
  'error.required': 'Pflichtfeld.',
  'error.tooLong': 'Höchstens {max} Zeichen.',
  'error.controlChars': 'Enthält unzulässige Steuerzeichen.',
  'error.url.whitespace': 'Die Adresse darf keine Leer- oder Steuerzeichen enthalten.',
  'error.url.scheme': 'Das Schema «{scheme}» ist nicht erlaubt. Zulässig sind nur http und https.',
  'error.url.invalid': 'Keine gültige Webadresse.',
  'error.url.credentials': 'Zugangsdaten in der Adresse (Benutzer:Passwort@) sind nicht erlaubt.',
  'error.text.scheme': 'Der Text sieht wie ein Link mit dem nicht erlaubten Schema «{scheme}» aus.',
  'error.wifi.ssidLength': 'Die SSID darf höchstens 32 Byte lang sein (Umlaute zählen doppelt).',
  'error.wifi.passwordWpa2':
    'WPA2-Passwörter bestehen aus 8–63 druckbaren ASCII-Zeichen (keine Umlaute) oder genau 64 Hex-Zeichen.',
  'error.wifi.passwordWpa3': 'Das Passwort muss mindestens 8 Zeichen lang sein.',
  'error.vcard.name': 'Bitte mindestens Vorname, Nachname oder Organisation angeben.',
  'error.phone': 'Keine gültige Telefonnummer (3–20 Ziffern, optional mit + am Anfang).',
  'error.email': 'Keine gültige E-Mail-Adresse.',
  'error.geo.lat': 'Breitengrad zwischen -90 und 90, höchstens 7 Nachkommastellen.',
  'error.geo.lon': 'Längengrad zwischen -180 und 180, höchstens 7 Nachkommastellen.',
  'error.qr.tooLong':
    'Der Inhalt ist zu lang: {bytes} Byte. Möglich sind höchstens {max} Byte bei Fehlerkorrektur {ecc}.',
  'error.qr.invalidText': 'Der Inhalt enthält ungültige Zeichen.',

  // Warnungen
  'warning.url.http': 'Unverschlüsselte Verbindung (http). Wenn möglich https verwenden.',
  'warning.url.idn':
    'Die Adresse enthält internationale Zeichen und lautet technisch «{host}». Prüfe, ob das die erwartete Domain ist.',
  'warning.wifi.ssidSpaces': 'Die SSID beginnt oder endet mit einem Leerzeichen. Stimmt das?',
  'warning.wifi.open': 'Offenes WLAN: Der Datenverkehr ist nicht verschlüsselt.',
  'warning.wifi.wpa3':
    'Nicht alle Geräte erkennen reine WPA3-Codes. Bei Problemen «WPA2/WPA3 (Mischbetrieb)» wählen.',
  'warning.phone.international': 'Ohne Ländervorwahl (z. B. +41) funktioniert die Nummer nur im Inland.',

  // Gestaltung
  'design.foreground': 'Vordergrund (Module)',
  'design.background': 'Hintergrund',
  'design.moduleShape': 'Modulform',
  'design.finderShape': 'Positionsmarker',
  'design.ecc': 'Fehlerkorrektur',
  'design.quietZone': 'Ruhezone (Module)',
  'option.module.square': 'Eckig',
  'option.module.rounded': 'Abgerundet',
  'option.module.dots': 'Punkte',
  'option.finder.square': 'Eckig',
  'option.finder.rounded': 'Abgerundet',
  'option.finder.circle': 'Rund',
  'option.ecc.L': 'L – niedrig (ca. 7 %)',
  'option.ecc.M': 'M – mittel (ca. 15 %)',
  'option.ecc.Q': 'Q – hoch (ca. 25 %)',
  'option.ecc.H': 'H – sehr hoch (ca. 30 %)',
  'contrast.ok': 'Kontrast {ratio}:1 – gut.',
  'contrast.low': 'Kontrast {ratio}:1 – knapp. Manche Scanner haben Mühe; empfohlen sind mindestens 4.5:1.',
  'contrast.tooLow': 'Kontrast {ratio}:1 – zu gering. Der Code wird voraussichtlich nicht zuverlässig erkannt.',
  'contrast.inverted': 'Helle Module auf dunklem Grund (invertiert) werden von vielen Scannern nicht erkannt.',

  // Vorschau
  'preview.empty': 'Fülle die Angaben unter «Inhalt» aus, um den QR-Code zu erzeugen.',
  'preview.invalid': 'Bitte die markierten Eingaben unter «Inhalt» prüfen.',
  'preview.info': 'Version {version} · {size} × {size} Module · Fehlerkorrektur {ecc}',
  'preview.eccBoosted': 'Die Fehlerkorrektur wurde automatisch auf {ecc} erhöht, ohne dass der Code grösser wird.',
  'preview.payload': 'Kodierter Inhalt',
  'preview.svgTitle': 'QR-Code',
} as const;

export type MessageKey = keyof typeof de;
export type Messages = Readonly<Record<MessageKey, string>>;
