#!/usr/bin/env node
/**
 *   dtcg-react-native build [--config <file>]   write the generated themes (and delete stale ones)
 *   dtcg-react-native check [--config <file>]   exit 1 if the generated themes are out of date
 */
import path from 'node:path';
import { buildThemes, checkThemes } from './build.ts';
import { DEFAULT_CONFIG_FILE, loadConfig } from './config.ts';

const USAGE = `Usage: dtcg-react-native <build|check> [--config <file>]

  build   Write one typed module per theme to outDir, and delete stale ones.
  check   Exit 1 if outDir differs from a fresh build (for CI).

  --config <file>   Default: ./${DEFAULT_CONFIG_FILE}`;

async function main(argv: string[]): Promise<number> {
  const [command, ...rest] = argv;
  if (command !== 'build' && command !== 'check') {
    console.error(command ? `Unknown command "${command}".\n\n${USAGE}` : USAGE);
    return 1;
  }

  const at = rest.indexOf('--config');
  if (at !== -1 && !rest[at + 1]) {
    console.error(`--config needs a file.\n\n${USAGE}`);
    return 1;
  }
  const file = path.resolve(at === -1 ? DEFAULT_CONFIG_FILE : rest[at + 1]);

  let config;
  try {
    config = await loadConfig(file);
  } catch (err) {
    console.error(`${(err as Error).message}\n\n${USAGE}`);
    return 1;
  }

  const shown = (p: string) => path.relative(process.cwd(), p) || '.';
  if (command === 'check') {
    const differing = await checkThemes(config);
    if (differing.length > 0) {
      console.error(
        `Generated themes are out of date. Run dtcg-react-native build.\n${differing.map((f) => `  ${shown(f)}`).join('\n')}`,
      );
      return 1;
    }
    console.log('Generated themes are up to date.');
    return 0;
  }

  const written = await buildThemes({ ...config, prune: true });
  console.log(written.length ? written.map((f) => `wrote ${shown(f)}`).join('\n') : `No themes in ${shown(config.tokensDir)}.`);
  return 0;
}

main(process.argv.slice(2)).then(
  (code) => process.exit(code),
  (err: Error) => {
    console.error(err.message);
    process.exit(1);
  },
);
