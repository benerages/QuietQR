/**
 * Regressionstests für die Sicherheitsvorgaben, die sich statisch prüfen lassen.
 * Sie schlagen fehl, sobald jemand (auch versehentlich) eine Vorgabe aufweicht.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (path: string): string => readFileSync(join(root, path), 'utf8');

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

function directives(csp: string): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const part of csp.split(';')) {
    const [name, ...values] = part.trim().split(/\s+/);
    if (name) map.set(name, values);
  }
  return map;
}

describe('Content-Security-Policy', () => {
  const headers = read('nginx/security-headers.conf');
  const cspLine = /add_header Content-Security-Policy "([^"]+)" always;/.exec(headers);
  const csp = directives(cspLine?.[1] ?? '');

  it('ist vorhanden', () => {
    expect(cspLine).not.toBeNull();
  });

  it('enthält weder unsafe-inline noch unsafe-eval', () => {
    expect(cspLine?.[1]).not.toMatch(/'unsafe-inline'|'unsafe-eval'|'unsafe-hashes'/);
  });

  it('setzt die verbindlichen Direktiven', () => {
    expect(csp.get('default-src')).toEqual(["'none'"]);
    expect(csp.get('script-src')?.[0]).toBe("'self'");
    expect(csp.get('frame-ancestors')).toEqual(["'none'"]);
    expect(csp.get('form-action')).toEqual(["'none'"]);
    expect(csp.get('base-uri')).toEqual(["'none'"]);
    expect(csp.get('object-src')).toEqual(["'none'"]);
    expect(csp.get('require-trusted-types-for')).toEqual(["'script'"]);
  });

  it('erlaubt Bilder nur von self und als data:-URL (Logo), nicht blob:', () => {
    expect(csp.get('img-src')).toEqual(["'self'", 'data:']);
    expect(cspLine?.[1]).not.toContain('blob:');
  });

  it('Skripte: nur self, WebAssembly nur über wasm-unsafe-eval', () => {
    expect(csp.get('script-src')).toEqual(["'self'", "'wasm-unsafe-eval'"]);
  });

  it('Verbindungen nur zum eigenen Server (fetch der .wasm)', () => {
    expect(csp.get('connect-src')).toEqual(["'self'"]);
  });

  it('keine Worker, Frames oder Objekte', () => {
    for (const name of ['worker-src', 'frame-src', 'child-src', 'object-src', 'font-src', 'media-src']) {
      expect(csp.get(name), name).toEqual(["'none'"]);
    }
  });

  it('data: ist nur für Bilder erlaubt', () => {
    for (const [name, values] of csp) {
      if (name !== 'img-src') expect(values, name).not.toContain('data:');
    }
  });

  it('erlaubt keine fremden Hosts oder Wildcards', () => {
    for (const [name, values] of csp) {
      for (const value of values) {
        expect(value, name).not.toMatch(/^(https?:|\*|\/\/)/);
      }
    }
  });
});

describe('weitere Security-Header', () => {
  const headers = read('nginx/security-headers.conf');

  it.each([
    ['X-Content-Type-Options', 'nosniff'],
    ['Referrer-Policy', 'no-referrer'],
    ['Cross-Origin-Opener-Policy', 'same-origin'],
    ['Cross-Origin-Resource-Policy', 'same-origin'],
  ])('%s: %s', (name, value) => {
    expect(headers).toContain(`add_header ${name} "${value}" always;`);
  });

  it('Permissions-Policy ist gesetzt und erlaubt nichts', () => {
    const line = /add_header Permissions-Policy "([^"]+)" always;/.exec(headers)?.[1] ?? '';
    expect(line).not.toBe('');
    for (const entry of line.split(',')) {
      expect(entry.trim()).toMatch(/^[a-z-]+=\(\)$/);
    }
  });

  it('HSTS wird nicht im Container gesetzt (gehört in den Reverse Proxy)', () => {
    expect(headers).not.toMatch(/^\s*add_header\s+Strict-Transport-Security/m);
  });
});

describe('nginx-Konfiguration', () => {
  const conf = read('nginx/nginx.conf');

  it('verrät keine Version', () => {
    expect(conf).toMatch(/^\s*server_tokens off;/m);
  });

  it('lauscht auf unprivilegiertem Port', () => {
    expect(conf).toMatch(/^\s*listen 8080 default_server;/m);
  });

  it('bindet die Security-Header in jedem location-Block mit eigenem add_header ein', () => {
    const blocks = conf.split(/\blocation\b/).slice(1);
    for (const block of blocks) {
      const body = block.slice(0, block.indexOf('}'));
      if (body.includes('add_header')) {
        expect(body).toContain('include /etc/nginx/snippets/security-headers.conf;');
      }
    }
  });

  it('protokolliert keine IP-Adressen, User-Agents oder Query-Strings', () => {
    const format = /log_format privacy '([^']+)';/.exec(conf)?.[1] ?? '';
    expect(format).not.toBe('');
    expect(format).not.toMatch(/\$remote_addr|\$http_user_agent|\$request_uri|\$args|\$query_string|\$request\b/);
  });

  it('komprimiert auch hinter Proxys mit HTTP/1.0 oder Via-Header', () => {
    expect(conf).toMatch(/^\s*gzip_http_version 1\.0;/m);
    expect(conf).toMatch(/^\s*gzip_proxied any;/m);
  });

  it('liefert die HTML-Shell mit Cache-Control: no-store aus', () => {
    const rootBlock = /location \/ \{([\s\S]*?)\}/.exec(conf)?.[1] ?? '';
    expect(rootBlock).toContain('add_header Cache-Control "no-store" always;');
  });
});

describe('Quellcode', () => {
  const sources = walk(join(root, 'src')).filter((f) => f.endsWith('.ts'));

  it.each([
    ['innerHTML', /\.innerHTML\b/],
    ['outerHTML', /\.outerHTML\b/],
    ['insertAdjacentHTML', /insertAdjacentHTML/],
    ['document.write', /document\.write/],
    ['eval', /\beval\s*\(/],
    ['new Function', /new\s+Function\s*\(/],
    ['setTimeout mit String', /setTimeout\s*\(\s*['"`]/],
    ['externe URL in import', /from\s+['"]https?:/],
    ['aktiviertes spellcheck', /spellcheck\s*[:=]\s*['"]true['"]/],
  ])('verwendet kein %s', (_name, pattern) => {
    for (const file of sources) {
      expect(readFileSync(file, 'utf8'), file).not.toMatch(pattern);
    }
  });
});

describe('index.html', () => {
  const html = read('index.html');

  it('hat keine Inline-Styles oder Event-Handler', () => {
    expect(html).not.toMatch(/<style\b|\sstyle="|\son[a-z]+="/i);
  });

  it('lädt keine externen Ressourcen', () => {
    expect(html).not.toMatch(/\s(?:src|href)="(?:https?:)?\/\//i);
  });

  it('enthält nur Skripte mit src (keine Inline-Skripte)', () => {
    for (const match of html.matchAll(/<script\b([^>]*)>/gi)) {
      expect(match[1]).toMatch(/\ssrc="/);
    }
  });
});

describe('Container', () => {
  const dockerfile = read('Dockerfile');
  const compose = read('compose.yaml');

  it('pinnt jedes Base-Image per Digest', () => {
    const froms = dockerfile.split('\n').filter((l) => /^FROM\s/i.test(l));
    expect(froms.length).toBeGreaterThan(0);
    for (const line of froms) {
      expect(line).toMatch(/@sha256:/);
    }
  });

  it('läuft zur Laufzeit nicht als root', () => {
    const lastUser = [...dockerfile.matchAll(/^USER\s+(\S+)/gm)].at(-1)?.[1];
    expect(lastUser).toBe('101:101');
  });

  it('installiert Abhängigkeiten ohne Install-Skripte', () => {
    expect(dockerfile).toContain('npm ci --ignore-scripts');
  });

  it('compose: gehärtete Optionen gesetzt', () => {
    expect(compose).toMatch(/^\s*read_only: true$/m);
    expect(compose).toMatch(/cap_drop:\s*\n\s*- ALL/);
    expect(compose).toContain('no-new-privileges:true');
    expect(compose).toMatch(/^\s*pids_limit: \d+$/m);
    expect(compose).toMatch(/^\s*mem_limit: \S+$/m);
    expect(compose).toMatch(/^\s*cpus: \S+$/m);
  });

  it('compose: kein aktives Port-Binding auf alle Interfaces', () => {
    const active = compose
      .split('\n')
      .filter((l) => !l.trim().startsWith('#'))
      .join('\n');
    expect(active).not.toMatch(/^\s*ports:/m);
    expect(active).not.toMatch(/0\.0\.0\.0/);
  });
});

// .github fehlt im Docker-Build-Kontext (.dockerignore) – dort werden diese Tests übersprungen.
const workflowDir = join(root, '.github', 'workflows');
describe.skipIf(!existsSync(workflowDir))('CI (GitHub Actions)', () => {
  const workflows = existsSync(workflowDir)
    ? readdirSync(workflowDir)
        .filter((name) => /\.ya?ml$/.test(name))
        .map((name) => ({ name, text: read(`.github/workflows/${name}`) }))
    : [];

  it('gibt es', () => {
    expect(workflows.length).toBeGreaterThan(0);
  });

  it('pinnt jede Action per vollständigem Commit-SHA', () => {
    for (const { name, text } of workflows) {
      for (const match of text.matchAll(/^\s*(?:-\s*)?uses:\s*(\S+)/gm)) {
        const ref = match[1] ?? '';
        if (ref.startsWith('./')) continue;
        expect(ref, `${name}: ${ref}`).toMatch(/^[\w.-]+\/[\w./-]+@[0-9a-f]{40}$/);
      }
    }
  });

  it('setzt die Standardrechte auf leer', () => {
    for (const { name, text } of workflows) {
      expect(text, name).toMatch(/^permissions: \{\}$/m);
      expect(text, name).not.toMatch(/write-all|read-all/);
    }
  });

  it('speichert beim Checkout keine Zugangsdaten', () => {
    for (const { name, text } of workflows) {
      const checkouts = text.match(/uses: actions\/checkout@/g)?.length ?? 0;
      const without = text.match(/persist-credentials: false/g)?.length ?? 0;
      expect(without, name).toBe(checkouts);
    }
  });

  it('verwendet pull_request_target nicht', () => {
    for (const { name, text } of workflows) expect(text, name).not.toContain('pull_request_target');
  });

  it('installiert Abhängigkeiten nur per npm ci --ignore-scripts', () => {
    for (const { name, text } of workflows) {
      for (const match of text.matchAll(/\bnpm (ci|install|i)\b[^\n]*/g)) {
        expect(match[0], name).toMatch(/^npm ci --ignore-scripts/);
      }
    }
  });
});

describe.skipIf(!existsSync(workflowDir))('Release-Job (ci.yml)', () => {
  const ci = existsSync(workflowDir) ? read('.github/workflows/ci.yml') : '';
  const publish = ci.slice(ci.indexOf('\n  publish:'));

  it('startet nur bei Tags der Form vX.Y.Z, nicht bei Vorabversionen', () => {
    expect(ci).toContain('tags: ["v[0-9]+.[0-9]+.[0-9]+"]');
  });

  it('prüft den Tag, bevor irgendetwas veröffentlicht wird', () => {
    const check = publish.indexOf('scripts/release-channels.sh');
    expect(check).toBeGreaterThan(0);
    expect(check).toBeLessThan(publish.indexOf('docker/login-action@'));
  });

  it('setzt «latest» und «x.y» nur, wenn der Tag die neueste Version ist', () => {
    expect(publish).toMatch(/flavor: \|\s+latest=false/);
    expect(publish).toMatch(/type=raw,value=latest,enable=\$\{\{ steps\.channels\.outputs\.latest \}\}/);
    expect(publish).toMatch(
      /type=semver,pattern=\{\{major\}\}\.\{\{minor\}\},enable=\$\{\{ steps\.channels\.outputs\.minor \}\}/,
    );
  });

  it('ersetzt den Image-Abschnitt der Release-Notes bei jedem Lauf', () => {
    expect(publish).toContain('scripts/release-image-notes.sh');
    expect(publish).not.toContain('if ! grep -q "ghcr.io/benerages/quietqr"');
  });
});

describe('Trojan-Source-Schutz', () => {
  // Unsichtbare oder richtungsändernde Unicode-Zeichen im Quelltext können Code
  // anders aussehen lassen, als er ausgeführt wird (CVE-2021-42574).
  const files = [
    ...walk(join(root, 'src')),
    ...walk(join(root, 'tests')),
    ...walk(join(root, 'scripts')),
    ...walk(join(root, 'nginx')),
    join(root, 'index.html'),
    join(root, 'vite.config.ts'),
    join(root, 'Dockerfile'),
    join(root, 'compose.yaml'),
    ...(existsSync(workflowDir) ? walk(workflowDir) : []),
  ];

  it('kein Quelltext enthält Bidi-, Zero-Width- oder C1-Steuerzeichen', () => {
    const suspicious = /[\u0080-\u009F\u200B-\u200F\u2028\u2029\u202A-\u202E\u2066-\u2069\uFEFF]/;
    for (const file of files) {
      expect(suspicious.test(readFileSync(file, 'utf8')), file).toBe(false);
    }
  });
});
