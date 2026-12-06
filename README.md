# dtcg-react-native

Turns [W3C design tokens (DTCG 2025.10)](https://www.designtokens.org/) into typed TypeScript theme modules that a React Native app imports directly.

It runs at build time only. You run it when tokens change and commit what it writes. Nothing from this package ships in your app.

```sh
npm install --save-dev dtcg-react-native
```

Requires Node 22 or later.

## Why

- **One standard format.** Themes written as DTCG can come from Figma plugins, Tokens Studio or another design system without custom glue.
- **Typed output.** With `typeImport`, every generated theme ends in `satisfies YourThemeType`, so a theme missing a token fails `tsc` and can't ship. Without it, themes end in `as const` and your editor still sees every exact value.
- **Nothing to do at runtime.** References are resolved and units converted at build time. On the device a theme is a plain object, and switching themes is just a re-render.
- **Standard tooling underneath.** [Style Dictionary](https://styledictionary.com) v5 merges the files and resolves `{references}`. This package adds the part that's specific to React Native: converting values and writing typed modules.

## The flow

```
tokens/<theme>/theme.json            which files make up each mode
tokens/<theme>/*.tokens.json         DTCG tokens
        │
        │  per mode: Style Dictionary merges the files and resolves references,
        │  then each value is converted to what React Native accepts
        ▼
<outDir>/<theme-id>.ts               export const theme = { id, name, defaultMode, modes: { light, dark } }
                                     satisfies YourThemeType   (committed, never edited by hand)
```

## Config

`dtcg-react-native.config.json`, usually at your project root:

```json
{
  "tokensDir": "tokens",
  "outDir": "src/theme/generated",
  "groups": ["color", "type", "font", "space", "radius", "elevation", "motion"],
  "typeImport": { "from": "../types", "name": "ThemeDefinition" }
}
```

| Field | Required | Meaning |
|---|---|---|
| `tokensDir` | yes | Folder with one sub-folder per theme. Relative to the config file. |
| `outDir` | yes | Folder the `<theme-id>.ts` modules are written to. Relative to the config file. |
| `groups` | no | Top-level token groups to emit, in this order: your semantic contract. Any other group (e.g. a `palette` of raw colours) is a private primitive: it can be referenced, but isn't emitted. Default: every group. |
| `typeImport` | no | The type each module is checked against with `satisfies`, imported from `from` as seen from the generated file. Without it, modules end in `as const`. |

Each generated module looks like:

```ts
export const theme = {
  id: 'my-theme', name: 'My theme', defaultMode: 'light',
  modes: { light: { mode: 'light', color: { … }, … }, dark: { … } },
} satisfies ThemeDefinition;
```

The shape of `ThemeDefinition` is yours to define; it just has to match that object.

## Commands

| Command | What it does | When to run it |
|---|---|---|
| `dtcg-react-native build` | Builds every theme in `tokensDir` into `outDir`, and deletes `.ts` files in `outDir` whose theme no longer exists. | After changing any token file. Commit the output with the token change. |
| `dtcg-react-native check` | Builds into a temp folder and compares with `outDir`. Exits 1 and lists the files that differ. | In CI and before committing. It catches token edits committed without a rebuild, and hand edits to generated files. |

Both take `--config <file>`. The default is `./dtcg-react-native.config.json`.

Typical `package.json` scripts:

```json
{
  "scripts": {
    "tokens:build": "dtcg-react-native build",
    "tokens:check": "dtcg-react-native check"
  }
}
```

`outDir` should hold only generated files: `build` deletes any other `.ts` file in it.

## Without running a command: Metro

Wrap your Metro config, and Metro builds the themes for you:

```js
// metro.config.js
const { getDefaultConfig } = require('expo/metro-config'); // or @react-native/metro-config
const { withDtcgReactNative } = require('dtcg-react-native/metro');

module.exports = withDtcgReactNative(getDefaultConfig(__dirname));
```

- **When Metro loads its config** (dev server, `expo export`, EAS Build, release builds), the themes are built before anything is bundled, so a bundle always matches the tokens. If the tokens are broken, Metro doesn't start and shows the build error.
- **While the dev server runs**, it watches `tokensDir` and rebuilds on every change. Metro sees the generated files change and hot-reloads them. A broken edit is logged and the last good output stays, so the app keeps running while you fix it.
- **The output is the same** typed files the CLI writes. Commit them as usual: TypeScript and your editor read them without Metro, and `check` in CI still catches stale output.
- The watcher never keeps a one-off bundle process alive.

Options, as the second argument: `config` (config file, relative to Metro's `projectRoot`), `watch` (default `true`), `log` (default `console.log`).

## A theme folder

```
tokens/my-theme/
  theme.json
  base.tokens.json     everything that doesn't change between light and dark
  light.tokens.json    light-mode colours and elevation
  dark.tokens.json     dark-mode colours and elevation
```

`theme.json` lists, for each mode, the files to merge in order:

```json
{
  "id": "my-theme",
  "name": "My theme",
  "defaultMode": "light",
  "modes": {
    "light": ["base.tokens.json", "light.tokens.json"],
    "dark": ["base.tokens.json", "dark.tokens.json"]
  }
}
```

- `id` becomes the file name: lowercase letters, digits and dashes.
- A theme can support only one mode. `defaultMode` must be one of its modes.
- Folders without a `theme.json` are ignored.

## How values are converted

| DTCG `$type` | Becomes |
|---|---|
| `color` (hex string, or an `srgb` colour object) | A lowercase hex string; `#rrggbbaa` when alpha is below 1 |
| `dimension` (`px`) | A number |
| `duration` (`ms` or `s`) | Milliseconds |
| `fontFamily` | The first family in the list. Use the name of a loaded font file (e.g. `Inter_600SemiBold`): on Android `fontWeight` doesn't pick a custom font's weight. |
| `typography` | `{ fontFamily, fontSize, lineHeight, letterSpacing }`. Line height is a DTCG multiplier, converted to points. `fontWeight` is dropped (see `fontFamily`). |
| `shadow` | `{ boxShadow: '3px 3px 0px 0px #000000' }`, ready to spread into a style (React Native 0.76+) |
| `transition` | `{ duration, easing }` (easing is a cubic-bezier array) |

Anything React Native can't express exactly fails the build instead of being guessed: `rem` or `em` units, colour strings that aren't hex, non-sRGB colour objects, and unknown token types.

## When the build fails

Every error names the theme, and the mode or token where it can:

- `Theme "x": defaultMode "dark" is not one of its modes (light)`: fix `theme.json`.
- `Theme "x": id "My Theme" must be lowercase letters, digits and dashes`.
- `Theme "x": the id is used by both a/ and b/`: two theme folders declare the same id.
- `Theme "x": token file "y.tokens.json" (mode "light") not found`: a path in `theme.json` is wrong.
- `Theme "x" (light): Reference Errors: … Tokens with a broken reference: "color.bg"`: a `{reference}` points at a token that doesn't exist in that mode's files. The last line names the token holding it, even inside a shadow or type style.
- `Theme "x" (dark), token "space.4": Unsupported unit "rem"`: the value can't be converted. Write it in `px`.

## Adding a theme

1. Create `<tokensDir>/<theme>/` with a `theme.json` and token files.
2. Run `dtcg-react-native build`, then `tsc`. With `typeImport`, the typecheck lists any missing tokens.
3. Register the generated theme wherever your app lists its themes.

## Programmatic use

```ts
import { buildThemes, checkThemes, loadConfig } from 'dtcg-react-native';

const config = await loadConfig('dtcg-react-native.config.json'); // paths resolved against the file
const written = await buildThemes({ ...config, prune: true });    // paths written
const stale = await checkThemes(config);                          // [] when up to date
```

`buildThemes` also takes `only: string[]` to build only some theme folders. The value converters (`convertToken`, `toColor`, `toTextStyle`, …) are exported too.

## License

MIT
