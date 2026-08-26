# RawNode Reactive Enterprise

RawNode Reactive is a zero-dependency, isomorphic, fine-grained frontend framework for RawNode. This enterprise upgrade preserves the historical callable-signal, directive, component, router, Blade, Live, SSR and compatibility APIs while adding a coherent application runtime and production lifecycle.

## Highlights

- Per-application and per-SSR-request `ReactiveRuntime` isolation.
- Universal scopes for effects, listeners, timers, observers, assets, fetches, components and Live subscriptions.
- Bounded cooperative scheduler with priority lanes, cancellation and backpressure.
- Transactional `AssetGraph` for application, layout, route, page, component and island assets.
- Enterprise router with radix matching, named routes, middleware, guards, abortable loaders, route assets and stale-navigation prevention.
- Fluent page and component definitions, async setup, props, emits, suspense, error boundaries, keep-alive and portals.
- Deterministic SSR state, hydration manifests, event replay and island hydration policies.
- Central URL, DOM, import, CSP and state security policies with trusted values.
- Unified HTTP, resources, caching, persistence, optimistic mutation and offline queue primitives.
- Versioned Live protocol with bounded queues, acknowledgements, generations, sequencing and stale-patch rejection.
- Metrics, health checks, traces, leak detection, diagnostics, first-party declarations and installed-package validation.

## Requirements

- Node.js 20 or newer.
- No runtime npm dependencies.
- Modern ESM.

## Basic runtime

```js
import { createReactiveRuntime, signal, computed } from 'rawnode-reactive';

const runtime = createReactiveRuntime({
  profile: 'production',
  buildId: '2026.07.17',
});

const count = signal(0);
const doubled = computed(() => count() * 2);

await runtime.boot();
count.set(2);
console.log(doubled()); // 4

await runtime.close();
```

## Transactional route assets

```js
import {
  AssetManifest,
  createReactiveRuntime,
  createEnterpriseRouter,
  route,
} from 'rawnode-reactive';

const manifest = new AssetManifest([
  { id: 'app', type: 'style', url: '/assets/app.css', scope: 'application' },
  {
    id: 'dashboard',
    type: 'module',
    url: '/assets/dashboard.js',
    dependencies: ['app'],
    scope: 'page',
  },
]);

const runtime = createReactiveRuntime({
  assets: { manifest },
});

const router = createEnterpriseRouter({
  runtime,
  routes: [
    route('/dashboard')
      .name('dashboard')
      .assets('dashboard')
      .load(async ({ signal }) => {
        const response = await fetch('/api/dashboard', { signal });
        return response.json();
      })
      .build(),
  ],
});
```

Each navigation owns an abortable asset transaction. Shared dependencies are reference-counted; incoming assets are acquired before commit; aborted or failed navigation rolls back provisional ownership; outgoing page assets are released only after the replacement commits.

## Fluent components

```js
import { defineComponent, mountEnterprise } from 'rawnode-reactive';

const Counter = defineComponent({
  name: 'Counter',
  props: {
    count: { type: Number, required: true },
  },
  emits: ['change'],
  assets: ['counter-style'],
  setup({ props, emit, onCleanup }) {
    const listener = () => emit('change', props.count);
    onCleanup(() => console.log('Counter disposed'));
    return { listener };
  },
  render({ props }) {
    return String(props.count);
  },
});

await mountEnterprise(Counter, document.querySelector('#app'), { count: 1 });
```

## Security profiles

The default `compat` profile retains historical behavior. `production`, `enterprise`, `safe` and `strict` profiles enable escaped Blade interpolation and stronger state/import/CSP contracts. Explicit raw markup uses a `TrustedHtml` value.

```js
import { ReactiveSecurityPolicy } from 'rawnode-reactive/security';

const security = new ReactiveSecurityPolicy({ profile: 'strict' });
const trusted = security.trustedHtml('<strong>approved</strong>');
```

## Compatibility

Existing APIs remain available, including:

```js
import {
  signal,
  effect,
  component,
  createRouter,
  applyDirectivesTree,
} from 'rawnode-reactive';
```

The modern fluent component builder is exported as `componentBuilder()` so the historical callable `component()` export is not shadowed.

See `COMPATIBILITY.md` and `UPGRADE.md` before enabling strict profiles in an existing application.

## Validation

```bash
npm run check
npm test
npm run check:types
npm run doctor
npm run check:consumer
npm run manifest
```

`MANIFEST.json` records every release file with its byte size, mode and SHA-256 digest.
