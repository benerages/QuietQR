/**
 * Tests der Release-Skripte (scripts/*.sh) in echten, temporären Git-Repositories.
 * `gh` und Grype sind durch Attrappen ersetzt; es wird nichts veröffentlicht (DRY_RUN=1).
 */
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const root = fileURLToPath(new URL('..', import.meta.url));
// Im Docker-Build fehlen .github, git und jq – die Skripte laufen nur in GitHub Actions.
const inDockerBuild = !existsSync(join(root, '.github'));

let dir = '';
let repo = '';

function run(command: string, args: string[], options: { input?: string; env?: Record<string, string> } = {}) {
  const result = spawnSync(command, args, {
    cwd: repo,
    encoding: 'utf8',
    input: options.input ?? '',
    env: {
      PATH: `${join(dir, 'bin')}:${process.env['PATH'] ?? ''}`,
      HOME: dir,
      GIT_CONFIG_GLOBAL: '/dev/null',
      GIT_CONFIG_SYSTEM: '/dev/null',
      GIT_COMMITTER_NAME: 'test',
      GIT_COMMITTER_EMAIL: 'test@example.invalid',
      ...options.env,
    },
  });
  // EPIPE: Das Skript hat sich beendet, ohne stdin fertig zu lesen. Der Exit-Status ist trotzdem gültig.
  if (result.error && (result.error as NodeJS.ErrnoException).code !== 'EPIPE') throw result.error;
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

function script(name: string, args: string[] = [], options: { input?: string; env?: Record<string, string> } = {}) {
  return run('bash', [join(root, 'scripts', name), ...args], options);
}

function git(...args: string[]): void {
  const result = run('git', args);
  if (result.status !== 0) throw new Error(`git ${args.join(' ')}: ${result.stderr}`);
}

function commit(author: string, subject: string, files: Record<string, string>): void {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(join(repo, path, '..'), { recursive: true });
    writeFileSync(join(repo, path), content);
  }
  git('add', '-A');
  git('commit', '-q', '--allow-empty', `--author=${author} <${author}@example.invalid>`, '-m', subject);
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'quietqr-release-'));
  repo = join(dir, 'repo');
  mkdirSync(join(dir, 'bin'));
  mkdirSync(repo);
});

afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe.skipIf(inDockerBuild)('patch-release.sh: Einordnung der Commits', () => {
  const manyFiles = (extension: string): Record<string, string> =>
    Object.fromEntries(
      Array.from({ length: 3000 }, (_, i) => [`vendor/ein-langer-dateiname-fuer-die-pipe-${i}.${extension}`, 'x']),
    );

  function decide(): string {
    const result = script('patch-release.sh', [], {
      env: { REPO: 'o/r', IMAGE: 'example.invalid/image', GRYPE: join(dir, 'bin', 'grype'), DRY_RUN: '1' },
    });
    expect(result.status, result.stderr).toBe(0);
    return result.stdout;
  }

  beforeEach(() => {
    const stub = (name: string, body: string): void => {
      writeFileSync(join(dir, 'bin', name), `#!/bin/sh\n${body}\n`);
      chmodSync(join(dir, 'bin', name), 0o755);
    };
    stub('grype', `echo '{"matches":[]}'`);
    stub(
      'gh',
      `case "$*" in
        "release view"*) ;;
        *check-runs*) printf 'CI\\tcompleted\\tsuccess\\n' ;;
        *"/status "*) echo '0 pending' ;;
        *) echo "unerwarteter Aufruf: gh $*" >&2; exit 1 ;;
      esac`,
    );
    git('init', '-q');
    commit('person', 'Release 1.0.0', { 'package.json': '{"version":"1.0.0"}' });
    git('-c', 'tag.gpgsign=false', 'tag', 'v1.0.0');
    commit('renovate[bot]', 'Update dependency x', { 'package-lock.json': '{}' });
  });

  it('gibt Renovate-Updates und Doku-Commits frei', () => {
    commit('person', 'Update docs', { 'README.md': 'x' });
    commit('person', 'Harden release scripts', { 'scripts/release-channels.sh': 'x' });
    const output = decide();
    expect(output).toContain('Releasing 1.0.1');
    expect(output).toMatch(/### Documentation, tests, and CI\s+- Update docs\s+- Harden release scripts/);
  });

  it('zählt reine Test-Commits nicht als Änderung am Image', () => {
    commit('person', 'Fix a flaky test', { 'tests/a.test.ts': 'x', 'e2e/app.spec.ts': 'x' });
    expect(decide()).toContain('Releasing 1.0.1');
  });

  it('hält Commits zurück, die neben Tests auch die App ändern', () => {
    commit('person', 'Change app and tests', { 'tests/a.test.ts': 'x', 'src/tests/a.ts': 'x' });
    expect(decide()).toMatch(/release by hand:\s+Change app and tests/);
  });

  it('hält kleine Commits von Personen zurück', () => {
    commit('person', 'Change the app', { 'src/main.ts': 'x' });
    expect(decide()).toMatch(/release by hand:\s+Change the app/);
  });

  it('hält auch sehr grosse Commits von Personen zurück (Dateiliste grösser als der Pipe-Puffer)', () => {
    commit('person', 'Vendor many assets', manyFiles('ts'));
    const output = decide();
    expect(output).toMatch(/release by hand:\s+Vendor many assets/);
    expect(output).not.toContain('Releasing');
  });

  it('erkennt sehr grosse reine Doku-Commits weiterhin', () => {
    commit('person', 'Import handbook', manyFiles('md'));
    expect(decide()).toContain('Releasing 1.0.1');
  });
});

describe.skipIf(inDockerBuild)('release-channels.sh: «latest» und «x.y» nur vorwärts', () => {
  const channels = (tag: string) => script('release-channels.sh', [tag]);

  beforeEach(() => {
    git('init', '-q');
    commit('person', 'Start', { 'README.md': 'x' });
    for (const tag of ['v0.3.8', 'v0.3.9', 'v0.3.10', 'v0.4.0', 'v0.5.0-rc.1', 'verschiedenes']) git('tag', tag);
  });

  it.each([
    ['v0.4.0', 'latest=true\nminor=true\n'],
    ['v0.3.10', 'latest=false\nminor=true\n'],
    ['v0.3.9', 'latest=false\nminor=false\n'],
  ])('%s', (tag, expected) => {
    expect(channels(tag)).toMatchObject({ status: 0, stdout: expected });
  });

  it.each(['v0.5.0-rc.1', 'v1.2', 'v1.2.3.4', 'main', ''])('lehnt «%s» ab', (tag) => {
    const result = channels(tag);
    expect(result.status).not.toBe(0);
    expect(result.stdout).toBe('');
  });

  it('bricht ab, wenn der Tag im Checkout fehlt', () => {
    expect(channels('v9.9.9').status).not.toBe(0);
  });
});

describe.skipIf(inDockerBuild)('release-image-notes.sh: Image-Abschnitt der Release-Notes', () => {
  const a = `sha256:${'a'.repeat(64)}`;
  const b = `sha256:${'b'.repeat(64)}`;
  const notes = (body: string, digest: string): string => {
    const result = script('release-image-notes.sh', ['1.2.3', digest], { input: body });
    expect(result.status, result.stderr).toBe(0);
    return result.stdout;
  };

  it('hängt den Abschnitt an', () => {
    const output = notes("## What's Changed\n\n- Fix\n", a);
    expect(output.startsWith("## What's Changed\n\n- Fix\n\n### Container Image (GHCR)\n")).toBe(true);
    expect(output).toContain(`ghcr.io/benerages/quietqr:1.2.3@${a}`);
  });

  it('auch wenn die Notes das Image bereits erwähnen', () => {
    expect(notes('- Move the image to ghcr.io/benerages/quietqr\n', a)).toContain(`quietqr:1.2.3@${a}`);
  });

  it('ersetzt bei einem erneuten Lauf den alten Digest', () => {
    const output = notes(notes('- Fix\n', a), b);
    expect(output).not.toContain(a);
    expect(output).toBe(notes('- Fix\n', b));
  });

  it('behält von Hand ergänzten Text nach dem Abschnitt (auch mit CRLF aus der Web-Oberfläche)', () => {
    const edited = `${notes('- Fix\n', a)}\n### Known issues\n\n- None\n`.replace(/\n/g, '\r\n');
    const output = notes(edited, b);
    expect(output).not.toContain(a);
    expect(output).toContain('### Known issues\n\n- None\n');
    expect(output.match(/### Container Image/g)).toHaveLength(1);
  });

  it('lehnt einen ungültigen Digest ab', () => {
    // Grosse Eingabe: Das Skript endet sicher, bevor alles geschrieben ist (EPIPE).
    const input = 'x'.repeat(1_000_000);
    expect(script('release-image-notes.sh', ['1.2.3', ''], { input }).status).toBe(1);
    expect(script('release-image-notes.sh', ['1.2.3', 'sha256:abc'], { input }).status).toBe(1);
  });
});
