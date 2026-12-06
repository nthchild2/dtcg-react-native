/**
 * The config file: dtcg-react-native.config.json.
 * `tokensDir` and `outDir` are resolved against the config file's folder, so the
 * build gives the same result whichever folder it's run from.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { BuildOptions } from './build.ts';

export const DEFAULT_CONFIG_FILE = 'dtcg-react-native.config.json';

export type Config = Omit<BuildOptions, 'only' | 'prune'>;

/** Reads and validates a config file. Errors name the file. */
export async function loadConfig(file: string): Promise<Config> {
  let raw: string;
  try {
    raw = await readFile(file, 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') throw new Error(`No config file at ${file}`);
    throw err;
  }

  const fail = (problem: string): never => {
    throw new Error(`${file}: ${problem}`);
  };
  let json: Record<string, unknown>;
  try {
    json = JSON.parse(raw);
  } catch (err) {
    return fail(`not valid JSON (${(err as Error).message})`);
  }
  if (!json || typeof json !== 'object' || Array.isArray(json)) fail('expected a JSON object');

  const { tokensDir, outDir, groups, typeImport } = json;
  if (typeof tokensDir !== 'string' || !tokensDir) fail('needs "tokensDir" (a folder path)');
  if (typeof outDir !== 'string' || !outDir) fail('needs "outDir" (a folder path)');
  if (groups !== undefined && !(Array.isArray(groups) && groups.every((g) => typeof g === 'string'))) {
    fail('"groups" must be a list of group names');
  }
  if (typeImport !== undefined) {
    const t = typeImport as Record<string, unknown>;
    if (!t || typeof t !== 'object' || typeof t.from !== 'string' || typeof t.name !== 'string') {
      fail('"typeImport" must be { "from": string, "name": string }');
    }
  }

  const base = path.dirname(path.resolve(file));
  return {
    tokensDir: path.resolve(base, tokensDir as string),
    outDir: path.resolve(base, outDir as string),
    ...(groups ? { groups: groups as string[] } : {}),
    ...(typeImport ? { typeImport: typeImport as Config['typeImport'] } : {}),
  };
}
