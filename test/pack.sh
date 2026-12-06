#!/bin/sh
# Packs the package, installs the tarball into a throwaway project and runs the
# installed bin there: proves the published files work from node_modules.
# Run from the package root after `npm run build`. Not part of `npm test`.
set -eu

root=$(pwd)
work=$(mktemp -d "${TMPDIR:-/tmp}/dtcg-pack-XXXXXX")
trap 'rm -rf "$work"' EXIT

tarball=$(npm pack --silent --pack-destination "$work" | tail -n 1)
echo "Packed $tarball:"
tar -tzf "$work/$tarball" | sed 's|^package/||' | sort | tee "$work/files.txt"

unexpected=$(grep -v -E '^(dist/.+|metro\.cjs|README\.md|LICENSE|package\.json)$' "$work/files.txt" || true)
if [ -n "$unexpected" ]; then
  echo "Unexpected files in the package:" >&2
  echo "$unexpected" >&2
  exit 1
fi

cd "$work"
mkdir app && cd app
npm init -y >/dev/null
npm install --silent --no-audit --no-fund "$work/$tarball"
mkdir tokens
cp -R "$root/test/fixtures/test-theme" tokens/test-theme
echo '{ "tokensDir": "tokens", "outDir": "out" }' > dtcg-react-native.config.json

npx --no-install dtcg-react-native build
test -f out/test-theme.ts
npx --no-install dtcg-react-native check
node --input-type=module -e "import { buildThemes } from 'dtcg-react-native'; if (typeof buildThemes !== 'function') process.exit(1);"
rm -rf out
cat > metro.config.cjs <<'JS'
const { withDtcgReactNative } = require('dtcg-react-native/metro');
module.exports = withDtcgReactNative({ projectRoot: __dirname }, { watch: false });
JS
node -e "require('./metro.config.cjs').then(() => require('fs').accessSync('out/test-theme.ts'))"
echo "Pack test passed."
