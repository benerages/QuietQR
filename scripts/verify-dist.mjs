// Prüft das Build-Ergebnis in dist/ auf Sicherheitsvorgaben.
// Läuft automatisch am Ende von «npm run build» und damit auch im Docker-Build.
//
// Geprüft wird:
//  1. index.html enthält keine Inline-Skripte, Inline-Styles oder on…-Handler.
//  2. Jedes eigene <script src> und <link rel=stylesheet|modulepreload>
//     trägt einen SRI-Hash, und dieser passt zur ausgelieferten Datei.
//  3. Keine externen Ressourcen (http://, https://, //) in index.html und CSS.
//  4. Keine Source-Maps im Ergebnis.
//  5. Keine bekannten CDN-Adressen in ausgelieferten Dateien (z. B. jsDelivr aus zxing-wasm).
//  6. Jede .wasm-Datei ist per SRI-Hash im Code verankert, und der Hash passt.
//  7. Jede vorkomprimierte .gz-Datei (nginx «gzip_static») entpackt exakt zu ihrem Original,
//     damit nginx nichts anderes ausliefert als die oben geprüften Dateien.

import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';

const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const errors = [];

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

const files = walk(dist);
const html = readFileSync(join(dist, 'index.html'), 'utf8');

// 1. Keine Inline-Skripte/-Styles/-Handler
for (const match of html.matchAll(/<script\b([^>]*)>/gi)) {
  if (!/\ssrc="/i.test(match[1] ?? '')) errors.push('Inline-<script> in index.html gefunden.');
}
if (/<style\b/i.test(html)) errors.push('Inline-<style> in index.html gefunden.');
if (/\sstyle="/i.test(html)) errors.push('style-Attribut in index.html gefunden.');
if (/\son[a-z]+="/i.test(html)) errors.push('Event-Handler-Attribut (on…) in index.html gefunden.');

// 2. SRI vorhanden und korrekt
const tags = [
  ...html.matchAll(/<script\b[^>]*\ssrc="([^"]+)"[^>]*>/gi),
  ...html.matchAll(/<link\b(?=[^>]*\srel="(?:stylesheet|modulepreload)")[^>]*\shref="([^"]+)"[^>]*>/gi),
];
for (const [tag, url] of tags) {
  if (!url) continue;
  const integrity = /\sintegrity="sha384-([^"]+)"/.exec(tag)?.[1];
  if (!integrity) {
    errors.push(`Kein SRI-Hash: ${url}`);
    continue;
  }
  const file = join(dist, url.replace(/^\//, ''));
  const actual = createHash('sha384').update(readFileSync(file)).digest('base64');
  if (actual !== integrity) errors.push(`SRI-Hash passt nicht zur Datei: ${url}`);
}
if (tags.length === 0) errors.push('Keine Skript-/Stylesheet-Verweise in index.html gefunden.');

// 3. Keine externen Ressourcen
const externalAttr = /\s(?:src|href|action|poster|data)="(?:https?:)?\/\//i;
if (externalAttr.test(html)) errors.push('Externe Ressource in index.html referenziert.');
for (const file of files.filter((f) => f.endsWith('.css'))) {
  if (/url\(\s*['"]?(?:https?:)?\/\//i.test(readFileSync(file, 'utf8'))) {
    errors.push(`Externe url() in ${relative(dist, file)}.`);
  }
  if (/@import\b/i.test(readFileSync(file, 'utf8'))) {
    errors.push(`@import in ${relative(dist, file)}.`);
  }
}

// 4. Keine Source-Maps
for (const file of files.filter((f) => f.endsWith('.map'))) {
  errors.push(`Source-Map im Build: ${relative(dist, file)}`);
}

// 5. Keine CDN-Adressen
const cdn = /jsdelivr|unpkg\.com|cdnjs|googleapis|gstatic|esm\.sh|skypack/i;
for (const file of files.filter((f) => /\.(?:js|css|html)$/.test(f))) {
  if (cdn.test(readFileSync(file, 'utf8'))) errors.push(`CDN-Adresse in ${relative(dist, file)}.`);
}

// 6. WebAssembly per SRI verankert
const scripts = files
  .filter((f) => f.endsWith('.js'))
  .map((f) => readFileSync(f, 'utf8'))
  .join('\n');
const wasmFiles = files.filter((f) => f.endsWith('.wasm'));
if (wasmFiles.length === 0) errors.push('Keine .wasm-Datei im Build gefunden.');
for (const file of wasmFiles) {
  const hash = createHash('sha384').update(readFileSync(file)).digest('base64');
  if (!scripts.includes(`sha384-${hash}`)) errors.push(`Kein passender SRI-Hash für ${relative(dist, file)} im Code.`);
}

// 7. Vorkomprimierte Dateien entsprechen ihrem Original
const gzFiles = files.filter((f) => f.endsWith('.gz'));
for (const file of gzFiles) {
  const original = file.slice(0, -'.gz'.length);
  if (!files.includes(original)) {
    errors.push(`.gz ohne Original: ${relative(dist, file)}`);
  } else if (!gunzipSync(readFileSync(file)).equals(readFileSync(original))) {
    errors.push(`.gz weicht vom Original ab: ${relative(dist, file)}`);
  }
}

if (errors.length > 0) {
  console.error('verify-dist: FEHLER');
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}
console.log(
  `verify-dist: OK (${files.length} Dateien, ${tags.length} SRI-geprüfte Verweise, ${wasmFiles.length} SRI-geprüfte .wasm, ${gzFiles.length} .gz geprüft)`,
);
