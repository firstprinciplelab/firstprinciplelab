# RawNode Frontend Architecture

```text
resources/assets/js/reactive/      Framework-owned runtime
resources/assets/js/app/           Application-owned frontend
  Application.js                   Idempotent boot/close owner
  routes/                           Route definitions
  router/                           Router composition
  controllers/                      Abort-aware MVC controllers
  models/                           ActiveRecord browser models
  stores/                           Persistent and transient state
  views/                            DOM-producing browser views
  pages/                            Page metadata and loaders
  components/reactive/              ReactiveComponent classes
  components/create/                createComponent definitions
  components/functional/            component() definitions
  components/web/                   Custom Element adapters
  components/realtime/              Browser-owned realtime components
  components/companions/            Distinct Live client companions
  features/                         Vertical feature slices
  resources/                        Async reactive resources
  services/                         Use-case services
  repositories/                     Model/data gateways
  middleware/                       Router middleware
  policies/                         Authorization policies
  transports/                       Live/WS/HTTP/worker adapters
  plugins/                          Runtime plugins
  islands/                          Selective hydration boundaries
  shared/                           Framework-independent utilities
  testing/                          First-party test harnesses
```

## Ownership

The application has one browser `Application`, one full-page navigation owner, and explicit scopes for pages, components, loaders, assets, transports and resources. Every long-lived subsystem exposes `boot()`/`close()` or an equivalent exact-once lifecycle.

## Performance

- Static import-map aliases and deterministic manifests.
- Radix route matching through RawNode Reactive MVC.
- Route- and feature-level dynamic imports.
- AbortSignals for navigation, controllers, resources and transports.
- Bounded registries and manifests.
- No virtual DOM requirement.
- No external npm dependencies.
