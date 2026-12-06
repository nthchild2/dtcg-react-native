# dtcg-react-native: design

Approved 2026-12-06.

## Intent

Turn W3C design-token files (DTCG 2025.10) into typed TypeScript theme modules that React Native apps import directly. It runs at build time only: a developer runs it when tokens change and commits the output. Nothing from it ships in the app.

It started as `scripts/tokens/` in PostsApp. It's extracted so PostsApp, and later other apps or design systems, use it as a dev dependency instead of carrying the code.

## Goals

- **Same behaviour as the PostsApp scripts:**
  - a theme folder (`theme.json` listing each mode's files, plus `*.tokens.json`)
  - Style Dictionary v5 to merge files and resolve references
  - the converters, the typed module output, `check` and `prune`
  - error messages that name the theme and the token
- **Generic.** It knows nothing about any app's contract. What PostsApp hard-coded becomes config:
  - `groups`: the top-level groups to emit. Everything else is a private primitive. Default: every group.
  - `typeImport`: `{ from, name }`. Output ends in `satisfies <name>` imported from `from`. Without it, the output ends in `as const`.
- **Usable from the command line and from code:** `dtcg-react-native build | check [--config <file>]` and `buildThemes()`.
- **No command in day-to-day work (added 2026-12-05, the user's choice):** a Metro config wrapper, `withDtcgReactNative(config)` from `dtcg-react-native/metro`. When Metro loads its config (dev server and release bundles), it builds the themes before bundling. On the dev server it then watches the tokens folder and rebuilds on change; Metro hot-reloads the generated files. The output stays the same typed, committed `.ts` files, so `tsc` and editor types are unchanged. CI keeps running `check`.

## Non-goals

- A Metro transformer that imports DTCG files directly. Rejected: Metro can't invalidate a theme when one of its token files changes, and TypeScript, Jest and reviewers would no longer see typed output.

- Runtime theming (providers, hooks, style helpers). Those stay in the app.
- Importing non-DTCG formats (e.g. Brutal-Glass's list format). That's a per-design-system import step.
- Web/CSS output.

## Constraints

- Ships compiled ESM JavaScript plus `.d.ts`. Node won't strip types inside `node_modules`.
- Node 22 or later (Style Dictionary v5's floor).
- Public GitHub repo `nthchild2/dtcg-react-native`, published to npm as `dtcg-react-native`.
- Publishing needs the user's `npm login`, and happens only on their go-ahead.

## Approaches

Decided earlier:

- **Build tool:** Style Dictionary (over a script of our own or hand-written TypeScript).
- **Home:** a standalone npm package, chosen over keeping it in PostsApp or moving it into `design-systems`.
- **Distribution:** publish to npm, chosen over installing from a git tag.

## Calls left to the builder (marked as such)

- **License:** MIT.
- **CI:** GitHub Actions running the tests on push and PR.
- **Config file:** `dtcg-react-native.config.json`. Its paths are resolved relative to the config file.
