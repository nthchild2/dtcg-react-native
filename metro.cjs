// CommonJS entry for metro.config.js files, which are usually CommonJS.
// The package itself is ESM; this loads it lazily and returns the same Promise.
'use strict';

exports.withDtcgReactNative = (metroConfig, options) =>
  import('./dist/metro.js').then((m) => m.withDtcgReactNative(metroConfig, options));
