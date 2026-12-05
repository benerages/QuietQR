# Fremdcode: Nayuki QR Code generator (TypeScript)

| | |
|---|---|
| Projekt | <https://github.com/nayuki/QR-Code-generator> |
| Datei | `typescript-javascript/qrcodegen.ts` |
| Commit | `9a217d443937f60cc56c1458c39a211d7f2d3af5` (2026-11-03) |
| SHA-256 Original | `239c01a99206650266402e8fe5dd34739e7d4e7190df215412fa0d3e2365afa2` |
| Lizenz | MIT (Copyright-Hinweis im Dateikopf bleibt erhalten) |

## Warum diese Bibliothek

- Referenzimplementierung mit Fokus auf Korrektheit, gut dokumentiert, seit Jahren gepflegt
- Keine Abhängigkeiten, rund 1000 Zeilen, vollständig lesbar und prüfbar
- Korrekte UTF-8-Kodierung (kein BOM, keine CESU-8-Fehler wie im Altprojekt)
- Kein offizielles npm-Paket, deshalb wird die Datei hier mitgeliefert statt aus der Registry bezogen

## Änderungen gegenüber dem Original

Genau zwei, beide nur ausserhalb des Originalinhalts:

1. Erste Zeile `// @ts-nocheck …`: Die strikten Projektoptionen (insbesondere
   `noUncheckedIndexedAccess`) sind für den Fremdcode abgeschaltet, damit er unverändert bleibt.
2. Am Ende `export { qrcodegen };`: macht die Datei zu einem ES-Modul.

Der Test `tests/vendor-integrity.test.ts` entfernt diese beiden Ergänzungen und prüft,
dass der Rest exakt die oben genannte SHA-256-Prüfsumme hat.

## Aktualisieren

```bash
git clone https://github.com/nayuki/QR-Code-generator.git /tmp/nayuki
git -C /tmp/nayuki log -1 --format='%H %cs' -- typescript-javascript/qrcodegen.ts
sha256sum /tmp/nayuki/typescript-javascript/qrcodegen.ts
# Diff zum bisherigen Stand lesen, dann Datei neu zusammensetzen und
# Commit sowie Prüfsumme hier und im Integritätstest nachführen.
```
