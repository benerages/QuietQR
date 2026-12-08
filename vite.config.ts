import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/**
 * Ergänzt <script src> und <link href> im gebauten index.html um
 * Subresource-Integrity-Hashes (sha384). Bewusst ohne Zusatzpaket.
 *
 * Nutzen: Wird eine Asset-Datei auf dem Server oder unterwegs verändert,
 * verweigert der Browser die Ausführung. Gegen eine Manipulation des
 * index.html selbst hilft SRI nicht – dafür sorgen Image-Signatur und
 * der read-only Container.
 *
 * scripts/verify-dist.mjs prüft nach dem Build, dass jeder Hash zur
 * ausgelieferten Datei passt.
 */
function subresourceIntegrity(): Plugin {
  const tagPattern = /<(script|link)\b([^>]*?)\s(src|href)="\/([^"]+)"([^>]*)>/g;

  return {
    name: 'local:subresource-integrity',
    apply: 'build',
    enforce: 'post',
    transformIndexHtml: {
      order: 'post',
      handler(html, ctx) {
        const bundle = ctx.bundle;
        if (!bundle) return html;

        return html.replace(
          tagPattern,
          (match: string, tag: string, before: string, attr: string, path: string, after: string) => {
            if (match.includes(' integrity=')) return match;
            const output = bundle[path];
            if (!output) return match;

            const content = output.type === 'chunk' ? output.code : output.source;
            const hash = createHash('sha384').update(content).digest('base64');
            return `<${tag}${before} ${attr}="/${path}" integrity="sha384-${hash}"${after}>`;
          },
        );
      },
    },
  };
}

/**
 * zxing-wasm würde die .wasm-Datei standardmässig von jsDelivr laden.
 * Die Anwendung übergibt die Binärdaten zwar selbst (src/verify/), trotzdem
 * soll die CDN-Adresse gar nicht erst im Bundle stehen. Ändert sich der Code
 * der Bibliothek (Update), bricht der Build ab, damit das geprüft wird.
 */
function zxingWithoutCdn(): Plugin {
  const cdnTemplate = /`https:\/\/fastly\.jsdelivr\.net\/npm\/zxing-wasm@[^`]*`/g;
  return {
    name: 'local:zxing-without-cdn',
    enforce: 'pre',
    transform(code, id) {
      if (!/[\\/]zxing-wasm[\\/]dist[\\/]es[\\/]share\.js$/.test(id)) return null;
      let count = 0;
      const result = code.replace(cdnTemplate, () => {
        count++;
        return '(() => { throw new Error("Externes Laden ist deaktiviert."); })()';
      });
      if (count !== 1) this.error('zxing-wasm: CDN-Verweis nicht wie erwartet gefunden – Plugin prüfen.');
      return { code: result, map: null };
    },
  };
}

const require = createRequire(import.meta.url);

/** Liest die aktuelle Version aus package.json. */
function appVersion(): string {
  const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version?: string };
  return pkg.version ?? '0.0.0';
}

/** SHA-384 der zxing-wasm-Binärdatei für fetch(..., { integrity }). */
function zxingWasmIntegrity(): string {
  const file = readFileSync(require.resolve('zxing-wasm/reader/zxing_reader.wasm'));
  return `sha384-${createHash('sha384').update(file).digest('base64')}`;
}

/** Security-Header aus der nginx-Konfiguration, damit «vite preview» (E2E) unter echter CSP läuft. */
function productionHeaders(): Record<string, string> {
  const conf = readFileSync(new URL('./nginx/security-headers.conf', import.meta.url), 'utf8');
  return Object.fromEntries([...conf.matchAll(/^add_header (\S+) "([^"]+)" always;/gm)].map((m) => [m[1], m[2]]));
}

/**
 * Erzeugt beim Build vorkomprimierte .gz-Dateien neben statischen Assets
 * (insbesondere zxing_reader.wasm), damit nginx sie über «gzip_static on»
 * ohne Laufzeit-CPU-Last ausliefern kann.
 */
function precompress(): Plugin {
  const compressible = /\.(?:js|css|html|svg|wasm)$/;
  const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const full = join(dir, name);
      return statSync(full).isDirectory() ? walk(full) : [full];
    });
  return {
    name: 'local:precompress',
    apply: 'build',
    closeBundle() {
      for (const file of walk('dist')) {
        if (!compressible.test(file)) continue;
        const raw = readFileSync(file);
        if (raw.length < 512) continue;
        const gz = gzipSync(raw, { level: 9 });
        if (gz.length < raw.length) writeFileSync(`${file}.gz`, gz);
      }
    },
  };
}

export default defineConfig({
  base: '/',
  plugins: [zxingWithoutCdn(), subresourceIntegrity(), precompress()],
  define: {
    __ZXING_WASM_SRI__: JSON.stringify(zxingWasmIntegrity()),
    __APP_VERSION__: JSON.stringify(appVersion()),
  },
  server: {
    // Entwicklungsserver nur lokal erreichbar.
    host: '127.0.0.1',
    strictPort: true,
  },
  preview: {
    host: '127.0.0.1',
    strictPort: true,
    headers: productionHeaders(),
  },
  build: {
    target: 'es2022',
    outDir: 'dist',
    emptyOutDir: true,
    // Keine Source-Maps im Produktiv-Image (weniger ausgelieferte Dateien).
    sourcemap: false,
    // Nie Assets als data:-URI einbetten; hält die CSP (img-src/font-src) eng.
    assetsInlineLimit: 0,
    // Kein Modulepreload-Polyfill: unnötig für aktuelle Browser und
    // vermeidet zusätzlichen Laufzeitcode.
    modulePreload: { polyfill: false },
    reportCompressedSize: false,
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
