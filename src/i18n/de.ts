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
  'section.logo.heading': 'Logo',
  'section.preview.heading': 'Vorschau',
  'section.export.heading': 'Export',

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

  // Logo
  'logo.file': 'Bilddatei',
  'logo.help':
    'PNG, JPEG oder WebP, höchstens {maxMb} MB und {maxPx} × {maxPx} Pixel. SVG wird aus Sicherheitsgründen nicht unterstützt. Das Bild wird nur in deinem Browser verarbeitet und ohne Metadaten neu gespeichert.',
  'logo.loading': 'Bild wird geprüft …',
  'logo.loaded': 'Logo geladen ({width} × {height} Pixel, Metadaten entfernt).',
  'logo.remove': 'Logo entfernen',
  'logo.removed': 'Logo entfernt.',
  'logo.size': 'Grösse (Anteil an der Codefläche)',
  'logo.sizeValue': '{percent} %',
  'logo.sizeHelp':
    'Obergrenze. Das Logo wird automatisch verkleinert, falls sonst zu wenig Reserve für die Fehlerkorrektur bliebe.',
  'logo.plate': 'Hintergrund des Logos',
  'option.plate.none': 'Keiner (nur Module aussparen)',
  'option.plate.background': 'Weisse Fläche',
  'option.plate.border': 'Weisse Fläche mit Rand',
  'logo.eccNote': 'Mit Logo wird automatisch Fehlerkorrektur H verwendet.',
  'error.logo.empty': 'Die Datei ist leer.',
  'error.logo.tooLarge': 'Die Datei ist grösser als {maxMb} MB.',
  'error.logo.svg': 'SVG-Dateien werden aus Sicherheitsgründen nicht unterstützt. Bitte als PNG exportieren.',
  'error.logo.unsupported': 'Nicht unterstütztes Format. Erlaubt sind PNG, JPEG und WebP.',
  'error.logo.invalid': 'Die Datei ist beschädigt oder kein gültiges Bild.',
  'error.logo.dimensions': 'Das Bild ist zu gross (höchstens {maxPx} × {maxPx} Pixel).',
  'error.logo.decode': 'Das Bild konnte nicht gelesen werden.',

  // Vorschau
  'preview.empty': 'Fülle die Angaben unter «Inhalt» aus, um den QR-Code zu erzeugen.',
  'preview.invalid': 'Bitte die markierten Eingaben unter «Inhalt» prüfen.',
  'preview.info': 'Version {version} · {size} × {size} Module · Fehlerkorrektur {ecc}',
  'preview.eccBoosted': 'Die Fehlerkorrektur wurde automatisch auf {ecc} erhöht, ohne dass der Code grösser wird.',
  'preview.logo.reduced':
    'Das Logo wurde auf {percent} % der Codefläche verkleinert, damit genügend Reserve für die Fehlerkorrektur bleibt.',
  'preview.logo.noSpace':
    'Für ein Logo ist in diesem Code kein Platz, ohne die Lesbarkeit zu gefährden. Es wird nicht angezeigt.',
  'preview.logo.enlarged': 'Damit das Logo Platz hat, wurde der Code auf Version {version} vergrössert.',
  'preview.payload': 'Kodierter Inhalt',

  // Export
  'export.pngSize': 'PNG-Grösse',
  'export.pngOption': 'ca. {px} × {px} Pixel',
  'export.pngActual': 'Ergibt {px} × {px} Pixel ({ppm} Pixel pro Modul, für scharfe Kanten ganzzahlig).',
  'export.png': 'PNG herunterladen',
  'export.svg': 'SVG herunterladen',
  'export.pdf': 'PDF herunterladen',
  'export.printSize': 'Druckgrösse (SVG und PDF)',
  'export.printOption': '{mm} × {mm} mm',
  'export.printModule': 'Kantenlänge inkl. Ruhezone; ein Modul misst {module} mm.',
  'export.printSmall': 'Module unter {min} mm sind mit Smartphones schwer lesbar – grössere Druckgrösse wählen.',
  'export.vectorHelp': 'SVG und PDF sind Vektorgrafiken; die Druckgrösse legt die Masse in der Datei fest.',
  'export.blocked': 'Nicht exportiert: Der Rücklesetest ist nicht bestanden.',
  'export.unavailable': 'Der Export ist möglich, sobald ein gültiger QR-Code angezeigt wird.',
  'export.busy': 'Export wird vorbereitet …',
  'export.done': 'Datei «{file}» wurde erstellt.',
  'export.failed': 'Der Export ist fehlgeschlagen.',
  'verify.running': 'Rücklesetest läuft …',
  'verify.ok': 'Rücklesetest bestanden: Der Code wurde gelesen und stimmt exakt mit dem Inhalt überein.',
  'verify.notFound':
    'Achtung: Der Code konnte beim Rücklesetest nicht gelesen werden. So exportiert, funktioniert er voraussichtlich nicht.',
  'verify.mismatch': 'Achtung: Der zurückgelesene Inhalt weicht vom eingegebenen ab. Bitte nicht so verwenden.',
  'verify.unavailable':
    'Achtung: Rücklesetest nicht möglich (Prüfmodul konnte nicht geladen werden). Der Export ist ungeprüft – den Code vor Gebrauch unbedingt mit einem Smartphone testen.',
  'verify.blocked': 'Der Export ist gesperrt, bis der Rücklesetest besteht.',
  'verify.suggestions': 'Vorschläge:',
  'suggest.logo': 'Logo verkleinern oder entfernen.',
  'suggest.contrast': 'Kontrast erhöhen: dunkle Module auf hellem Hintergrund.',
  'suggest.ecc': 'Höhere Fehlerkorrektur wählen.',
  'suggest.shape': 'Modulform «Eckig» und eckige Positionsmarker wählen.',
  'suggest.content': 'Inhalt kürzen, damit der Code weniger Module braucht.',
  'preview.svgTitle': 'QR-Code',
} as const;

export type MessageKey = keyof typeof de;
export type Messages = Readonly<Record<MessageKey, string>>;
