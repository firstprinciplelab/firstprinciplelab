# RawNode Axios compatibility contract

RawNode Axios 2 is an internal rewrite behind a compatibility façade. Compatibility is verified by a captured manifest and behavioral tests rather than by relying on documentation alone.

## Preserved root behavior

CommonJS remains valid:

```js
const Axios = require('@rawnodejs/axios');
const instance = new Axios();
```

The root continues to expose:

- Default `Axios` constructor
- `Axios`
- `LegacyAxios`
- Independent eager `axios` and `app` instances
- `createLegacyAxios()`
- Direct `require('./src')` compatibility inside the package

ESM exports the same compatibility symbols and the modern enterprise runtime.

## Preserved class behavior

The legacy constructor still extends Node.js `Transform`. The captured V1 contract contains 88 prototype method names. The test suite verifies that every method remains reachable.

Preserved families include:

- `get`, `post`, `put`, `delete`
- `GET`, `POST`, `PUT`, `DELETE`
- `apiRequest`, `apiREQUEST`, `options`, `fns`
- Global and route middleware
- Error recovery and retry helpers
- Event history and late-listener replay
- Channel publish/subscribe history
- Stream transformation helpers
- Batch and pipeline transforms
- File readable/writable helpers
- Runtime method binding and methodization
- Compression and encryption helpers

## Compatibility routing

Legacy outbound HTTP calls now delegate to `HttpClient`, but the façade converts the modern `HttpResponse` back to the V1 data-only result. It also reproduces legacy callbacks and event names.

The modern API returns `HttpResponse` objects and typed `AxiosError` subclasses.

## Repaired V1 defects

The façade repairs behavior that was present but not safely usable in the original source:

- Protocol selection no longer depends on method casing
- HTTP and HTTPS use one dispatcher
- Empty and non-JSON bodies no longer fail unconditional JSON parsing
- Request-side DNS/socket/TLS failures settle promises
- Retry-aware middleware is no longer shadowed by duplicate class methods
- Iterable streams no longer apply a string decoder to object-mode values
- Compression uses asynchronous Node zlib APIs
- Encryption uses authenticated AES-256-GCM envelopes
- Cache helpers use their intended call shapes
- Stream teardown completes deterministically
- Event and timer resources are bounded and cleaned up

## Profiles

The legacy constructor defaults to compatibility behavior. The modern runtime supports `compat`, `enterprise`, `production`, and `strict` profiles.

No existing application is silently moved to strict network policy merely by upgrading the package root.

## Compatibility artifacts

- `contracts/v1-public-manifest.json` — captured public surface
- `src/compat/v1/LegacyAxiosBase.cjs` — isolated original implementation
- `src/compat/v1/LegacyAxios.cjs` — compatibility and repair façade
- `tests/contract/v1-surface.test.js` — method and behavior checks
- `tests/integration/legacy-http.test.js` — real transport compatibility checks
