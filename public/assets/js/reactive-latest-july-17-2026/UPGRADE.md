# Upgrade Guide

## Safe adoption sequence

1. Replace the existing Reactive directory with this package while keeping the runtime profile set to `compat`.
2. Run the existing application and current browser/SSR tests without changing imports.
3. Create one `ReactiveRuntime` per browser application and one per SSR request.
4. Move route, page and component assets into an `AssetManifest` incrementally.
5. Attach long-lived effects, observers, event listeners, timers, requests and sockets to a `RuntimeScope`.
6. Adopt the enterprise router route-by-route; the historical router remains exported.
7. Enable `production`, then `strict`, after explicitly marking trusted HTML and registering approved module imports.

## Compatibility profile

```js
const runtime = createReactiveRuntime({ profile: 'compat' });
```

This keeps historical signal equality and Blade interpolation behavior. New enterprise services remain available without changing legacy call sites.

## Strict profile

```js
const runtime = createReactiveRuntime({
  profile: 'strict',
  buildId: process.env.RAWNODE_BUILD_ID,
  security: {
    csp: { nonce: globalThis.__CSP_NONCE__ },
    imports: {
      manifest: {
        dashboard: '/assets/dashboard.js',
      },
    },
  },
});
```

Strict mode rejects prototype-polluting serialized state, dangerous URLs, unapproved imports and untrusted raw HTML. Blade interpolation is escaped by default.

## Page and component assets

Declare logical IDs instead of injecting arbitrary script tags:

```js
const manifest = new AssetManifest([
  { id: 'charts-css', type: 'style', url: '/assets/charts.css' },
  { id: 'charts', type: 'module', url: '/assets/charts.js', dependencies: ['charts-css'] },
]);

route('/reports').assets('charts');
```

Modules should export lifecycle functions when page-specific activation is required:

```js
export function activate(context) {
  const controller = new AbortController();
  bootReports({ ...context, signal: controller.signal });
  return () => controller.abort();
}
```

ES modules remain cached by URL, while `activate()` and its returned cleanup run for each owner scope.

## Live acknowledgement compatibility

Implicit/legacy `LiveConnection` instances resolve acknowledgement promises to the complete envelope. Explicit enterprise connections resolve to the payload:

```js
new LiveConnection({ url, enterprise: true });
```

The outgoing packet now contains its `ackId` before encoding, so servers can acknowledge it deterministically.

## SSR

Create a request-local runtime and always close it:

```js
const runtime = createReactiveRuntime({ server: true, profile: 'production' });
try {
  return await renderRequest(runtime, request);
} finally {
  await runtime.close();
}
```

Never share named signals, request resources or hydration collectors between requests.
