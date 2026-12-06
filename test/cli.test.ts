import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { access, cp, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const cli = path.join(here, '../src/cli.ts');

type Result = { code: number; stdout: string; stderr: string };
const run = (args: string[], cwd: string): Promise<Result> =>
  new Promise((resolve) => {
    execFile(process.execPath, [cli, ...args], { cwd }, (err, stdout, stderr) => {
      resolve({ code: err ? ((err as { code?: number }).code ?? 1) : 0, stdout, stderr });
    });
  });

/** A project folder with a config and the test-theme fixture under tokens/. */
async function project(config: Record<string, unknown> = { tokensDir: 'tokens', outDir: 'out' }) {
  const dir = await mkdtemp(path.join(tmpdir(), 'dtcg-cli-'));
  await mkdir(path.join(dir, 'tokens'));
  await cp(path.join(here, 'fixtures/test-theme'), path.join(dir, 'tokens/test-theme'), { recursive: true });
  const configFile = path.join(dir, 'dtcg-react-native.config.json');
  await writeFile(configFile, JSON.stringify(config));
  return { dir, configFile };
}

test('build resolves config paths against the config file, not the working directory', async () => {
  const { dir, configFile } = await project();
  const elsewhere = await mkdtemp(path.join(tmpdir(), 'dtcg-cwd-'));

  const result = await run(['build', '--config', configFile], elsewhere);

  assert.equal(result.code, 0, result.stderr);
  await access(path.join(dir, 'out/test-theme.ts'));
  assert.match(result.stdout, /wrote .*test-theme\.ts/);
});

test('build finds ./dtcg-react-native.config.json by default', async () => {
  const { dir } = await project();
  const result = await run(['build'], dir);
  assert.equal(result.code, 0, result.stderr);
  await access(path.join(dir, 'out/test-theme.ts'));
});

test('build passes groups and typeImport through', async () => {
  const { dir } = await project({
    tokensDir: 'tokens',
    outDir: 'out',
    groups: ['color'],
    typeImport: { from: '../types', name: 'ThemeDefinition' },
  });
  await run(['build'], dir);
  const source = await readFile(path.join(dir, 'out/test-theme.ts'), 'utf8');
  assert.match(source, /import type \{ ThemeDefinition \} from '\.\.\/types';/);
  assert.match(source, /satisfies ThemeDefinition;/);
  assert.doesNotMatch(source, /"space"/);
});

test('check passes after build and fails naming the file once it is edited', async () => {
  const { dir } = await project();
  await run(['build'], dir);

  const fresh = await run(['check'], dir);
  assert.equal(fresh.code, 0, fresh.stderr);
  assert.match(fresh.stdout, /Generated themes are up to date\./);

  await writeFile(path.join(dir, 'out/test-theme.ts'), '// edited\n');
  const stale = await run(['check'], dir);
  assert.equal(stale.code, 1);
  assert.match(stale.stderr, /test-theme\.ts/);
  assert.match(stale.stderr, /Run dtcg-react-native build\./);
});

test('check passes with no themes and no output folder', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'dtcg-cli-'));
  await writeFile(path.join(dir, 'dtcg-react-native.config.json'), JSON.stringify({ tokensDir: 'tokens', outDir: 'out' }));
  const result = await run(['check'], dir);
  assert.equal(result.code, 0, result.stderr);
});

test('build with no themes says so', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'dtcg-cli-'));
  await writeFile(path.join(dir, 'dtcg-react-native.config.json'), JSON.stringify({ tokensDir: 'tokens', outDir: 'out' }));
  const result = await run(['build'], dir);
  assert.equal(result.code, 0, result.stderr);
  assert.match(result.stdout, /No themes in .*tokens/);
});

test('a missing config file exits 1 and names it', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'dtcg-cli-'));
  const result = await run(['build'], dir);
  assert.equal(result.code, 1);
  assert.match(result.stderr, /dtcg-react-native\.config\.json/);
  assert.match(result.stderr, /Usage/);
});

test('a config without tokensDir exits 1 and names the field', async () => {
  const { dir } = await project({ outDir: 'out' });
  const result = await run(['build'], dir);
  assert.equal(result.code, 1);
  assert.match(result.stderr, /"tokensDir"/);
});

test('a theme error exits 1 with the message', async () => {
  const { dir } = await project();
  await writeFile(path.join(dir, 'tokens/test-theme/theme.json'), JSON.stringify({ id: 'Bad Id', name: 'x', defaultMode: 'light', modes: {} }));
  const result = await run(['build'], dir);
  assert.equal(result.code, 1);
  assert.match(result.stderr, /Theme "Bad Id"/);
});

test('an unknown command exits 1 with usage', async () => {
  const { dir } = await project();
  const result = await run(['deploy'], dir);
  assert.equal(result.code, 1);
  assert.match(result.stderr, /Usage/);
});
