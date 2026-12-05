import { createHash } from 'node:crypto';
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

export default defineConfig({
  base: '/',
  plugins: [subresourceIntegrity()],
  server: {
    // Entwicklungsserver nur lokal erreichbar.
    host: '127.0.0.1',
    strictPort: true,
  },
  preview: {
    host: '127.0.0.1',
    strictPort: true,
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
