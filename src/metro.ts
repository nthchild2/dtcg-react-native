/**
 * Runs the token build from Metro, so nobody has to run a command:
 *
 *   // metro.config.js
 *   const { getDefaultConfig } = require('expo/metro-config');
 *   const { withDtcgReactNative } = require('dtcg-react-native/metro');
 *   module.exports = withDtcgReactNative(getDefaultConfig(__dirname));
 *
 * Metro (and Expo) wait for a config that is a Promise, so the themes are built
 * before anything is bundled: on the dev server and for release bundles alike.
 * Then it watches the tokens folder and rebuilds on change; Metro sees the
 * generated files change and hot-reloads them. The output is the same typed,
 * committed files the CLI writes.
 */
import { watch } from 'node:fs';
import path from 'node:path';
import { buildThemes } from './build.ts';
import { DEFAULT_CONFIG_FILE, loadConfig, type Config } from './config.ts';

export type DtcgMetroOptions = {
  /** Config file, relative to Metro's projectRoot. Default: dtcg-react-native.config.json. */
  config?: string;
  /** Rebuild when a token file changes. Default: true. The watcher never keeps the process alive. */
  watch?: boolean;
  /** Where messages go. Default: console.log. */
  log?: (line: string) => void;
  /** Stops the watcher when aborted. */
  signal?: AbortSignal;
};

const PREFIX = 'dtcg-react-native:';

/**
 * Builds the themes, starts the watcher, and resolves to the Metro config unchanged.
 * Rejects if the first build fails, so Metro doesn't start on broken tokens.
 * It returns a Promise, so it must be the outermost wrapper; it accepts a Promise too.
 */
export async function withDtcgReactNative<T extends { projectRoot?: string }>(
  metroConfigOrPromise: T | Promise<T>,
  options: DtcgMetroOptions = {},
): Promise<T> {
  const metroConfig = await metroConfigOrPromise;
  const { watch: watching = true, log = (line: string) => console.log(line), signal } = options;
  const root = metroConfig.projectRoot ?? process.cwd();
  const config = await loadConfig(path.resolve(root, options.config ?? DEFAULT_CONFIG_FILE));

  await buildThemes({ ...config, prune: true });
  if (watching) watchTokens(config, log, signal);
  return metroConfig;
}

function watchTokens(config: Config, log: (line: string) => void, signal?: AbortSignal) {
  let watcher;
  try {
    // persistent: false, because on Linux Node's recursive watcher ignores unref().
    watcher = watch(config.tokensDir, { recursive: true, persistent: false, signal });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return; // no tokens folder, nothing to watch
    throw err;
  }
  watcher.unref();

  let timer: NodeJS.Timeout | undefined;
  let running: Promise<void> = Promise.resolve();

  watcher.on('change', (_event, filename) => {
    // Skip the build's own output (outDir may sit inside tokensDir), and only that.
    const changed = filename && path.resolve(config.tokensDir, filename.toString());
    if (changed && path.dirname(changed) === config.outDir && changed.endsWith('.ts')) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      running = running.then(() =>
        buildThemes({ ...config, prune: true }).then(
          () => log(`${PREFIX} themes rebuilt`),
          // Keep the last good output, so the app keeps running while tokens are mid-edit.
          (err: Error) => log(`${PREFIX} ${err.message}`),
        ),
      );
    }, 100);
    timer.unref();
  });
  watcher.on('error', (err) => log(`${PREFIX} stopped watching tokens: ${err.message}`));
}
