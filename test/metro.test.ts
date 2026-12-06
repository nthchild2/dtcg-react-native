import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readFile, stat, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { buildThemes } from '../src/build.ts';
import { withDtcgReactNative } from '../src/metro.ts';

const here = path.dirname(fileURLToPath(import.meta.url));

async function project() {
  const dir = await mkdtemp(path.join(tmpdir(), 'dtcg-metro-'));
  await mkdir(path.join(dir, 'tokens'));
  await cp(path.join(here, 'fixtures/test-theme'), path.join(dir, 'tokens/test-theme'), { recursive: true });
  await writeFile(path.join(dir, 'dtcg-react-native.config.json'), JSON.stringify({ tokensDir: 'tokens', outDir: 'out' }));
  return dir;
}

const output = (dir: string) => readFile(path.join(dir, 'out/test-theme.ts'), 'utf8');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(condition: () => Promise<boolean>, timeout = 3000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (await condition()) return true;
    await sleep(50);
  }
  return false;
}

test('builds the themes before resolving, and returns the Metro config unchanged', async () => {
  const dir = await project();
  const metroConfig = { projectRoot: dir, resolver: {} };

  const result = await withDtcgReactNative(metroConfig, { watch: false, log: () => {} });

  assert.equal(result, metroConfig);
  assert.match(await output(dir), /"bg": "#ffffff"/);
});

test('takes the config file from options, relative to the project root', async () => {
  const dir = await project();
  await mkdir(path.join(dir, 'config'));
  await writeFile(path.join(dir, 'config/tokens.json'), JSON.stringify({ tokensDir: '../tokens', outDir: '../elsewhere' }));

  await withDtcgReactNative({ projectRoot: dir }, { config: 'config/tokens.json', watch: false, log: () => {} });

  await stat(path.join(dir, 'elsewhere/test-theme.ts'));
});

test('rejects with the theme error when the tokens are broken', async () => {
  const dir = await project();
  await writeFile(path.join(dir, 'tokens/test-theme/light.tokens.json'), JSON.stringify({ color: { bg: { $type: 'color', $value: '{nope}' } } }));

  await assert.rejects(
    withDtcgReactNative({ projectRoot: dir }, { watch: false, log: () => {} }),
    /Theme "test-theme" \(light\)/,
  );
});

test('watching: a token edit rebuilds, and a broken edit is logged and keeps the last output', async () => {
  const dir = await project();
  const lines: string[] = [];
  const stop = new AbortController();
  await withDtcgReactNative({ projectRoot: dir }, { log: (l) => lines.push(l), signal: stop.signal });

  try {
    const lightFile = path.join(dir, 'tokens/test-theme/light.tokens.json');
    const light = JSON.parse(await readFile(lightFile, 'utf8'));
    light.color.bg.$value = '#fafafa';
    await writeFile(lightFile, JSON.stringify(light));
    assert.ok(await until(async () => (await output(dir)).includes('"bg": "#fafafa"')), 'rebuilt after the edit');

    const before = await output(dir);
    light.color.bg.$value = '{nope}';
    await writeFile(lightFile, JSON.stringify(light));
    assert.ok(await until(async () => lines.some((l) => /Theme "test-theme" \(light\)/.test(l))), 'logged the error');
    assert.equal(await output(dir), before);
  } finally {
    stop.abort();
  }
});

test('buildThemes leaves an unchanged file untouched, so Metro sees no change', async () => {
  const dir = await project();
  const options = { tokensDir: path.join(dir, 'tokens'), outDir: path.join(dir, 'out') };
  await buildThemes(options);
  const first = (await stat(path.join(dir, 'out/test-theme.ts'))).mtimeMs;
  await sleep(30);
  await buildThemes(options);
  assert.equal((await stat(path.join(dir, 'out/test-theme.ts'))).mtimeMs, first);
});

test('metro.cjs exposes withDtcgReactNative to CommonJS', () => {
  const require = createRequire(import.meta.url);
  const shim = require('../metro.cjs');
  assert.equal(typeof shim.withDtcgReactNative, 'function');
});

test('watching still rebuilds when the tokens folder is inside outDir', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'dtcg-metro-'));
  await mkdir(path.join(dir, 'src/theme/tokens'), { recursive: true });
  await cp(path.join(here, 'fixtures/test-theme'), path.join(dir, 'src/theme/tokens/test-theme'), { recursive: true });
  await writeFile(path.join(dir, 'dtcg-react-native.config.json'), JSON.stringify({ tokensDir: 'src/theme/tokens', outDir: 'src/theme' }));
  const stop = new AbortController();
  await withDtcgReactNative({ projectRoot: dir }, { log: () => {}, signal: stop.signal });
  try {
    const lightFile = path.join(dir, 'src/theme/tokens/test-theme/light.tokens.json');
    const light = JSON.parse(await readFile(lightFile, 'utf8'));
    light.color.bg.$value = '#fafafa';
    await writeFile(lightFile, JSON.stringify(light));
    const out = () => readFile(path.join(dir, 'src/theme/test-theme.ts'), 'utf8');
    assert.ok(await until(async () => (await out()).includes('"bg": "#fafafa"')), 'rebuilt after the edit');
  } finally {
    stop.abort();
  }
});

test('accepts a Promise of a Metro config, so it composes with async wrappers', async () => {
  const dir = await project();
  const metroConfig = { projectRoot: dir };
  const result = await withDtcgReactNative(Promise.resolve(metroConfig), { watch: false, log: () => {} });
  assert.equal(result, metroConfig);
});

test('the watcher never keeps a one-off bundle process alive', async () => {
  const dir = await project();
  const script = `import { withDtcgReactNative } from ${JSON.stringify(path.join(here, '../src/metro.ts'))};
await withDtcgReactNative({ projectRoot: ${JSON.stringify(dir)} }, { log: () => {} });`;
  const started = Date.now();
  const code = await new Promise<number | null>((resolve) => {
    const child = execFile(process.execPath, ['--input-type=module', '-e', script], { timeout: 8000 }, (err) =>
      resolve(err ? ((err as { code?: number }).code ?? -1) : 0),
    );
    child.on('error', () => resolve(-1));
  });
  assert.equal(code, 0);
  assert.ok(Date.now() - started < 8000, 'exited on its own');
});
